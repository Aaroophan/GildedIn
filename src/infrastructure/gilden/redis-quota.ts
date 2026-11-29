/** Upstash-compatible REST EVAL adapter. Atomic multi-key consumption plus a renewable-free
 * short concurrency lease. Never send raw IP addresses, session cookies or visitor questions. */
import {GILDEN_QUOTAS} from '../../domain/gilden/quota.ts';
import type {GildenQuotaPort,QuotaAdmission} from '../../domain/gilden/quota.ts';

export interface RedisRestFetch { (input:string,init:RequestInit):Promise<Response>; }
const ADMIT_LUA=`local now=tonumber(ARGV[1]); local rid=ARGV[2]
redis.call('ZREMRANGEBYSCORE',KEYS[5],'-inf',now-30)
if redis.call('ZCARD',KEYS[5]) >= tonumber(ARGV[3]) then return {0,0} end
local limits={tonumber(ARGV[4]),tonumber(ARGV[5]),tonumber(ARGV[6]),tonumber(ARGV[7])}
for i=1,4 do if tonumber(redis.call('GET',KEYS[i]) or '0') >= limits[i] then return {0,i} end end
for i=1,4 do
 local n=redis.call('INCR',KEYS[i]); if n==1 then redis.call('EXPIRE',KEYS[i],tonumber(ARGV[7+i])) end
end
redis.call('ZADD',KEYS[5],now,rid); redis.call('EXPIRE',KEYS[5],35)
return {1,redis.call('GET',KEYS[2])}`;
const RELEASE_LUA=`redis.call('ZREM',KEYS[1],ARGV[1]); return 1`;
function ttlDay(now:Date){return Math.max(1,Math.floor((Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1)-now.getTime())/1000));}
function ttlMonth(now:Date){return Math.max(1,Math.floor((Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,1)-now.getTime())/1000));}
const month=(d:Date)=>`${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`;
const day=(d:Date)=>`${month(d)}-${String(d.getUTCDate()).padStart(2,'0')}`;
export class RedisGildenQuota implements GildenQuotaPort {
  private readonly endpoint:string;private readonly token:string;private readonly fetcher:RedisRestFetch;
  constructor(endpoint:string,token:string,fetcher:RedisRestFetch=fetch){
    this.endpoint=endpoint;this.token=token;this.fetcher=fetcher;
    const u=new URL(endpoint);if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||
      !/^[a-z0-9.-]{3,160}$/i.test(u.hostname)||!token)throw new Error('redis-not-approved');
  }
  private async command(command:(string|number)[]):Promise<unknown>{
    const response=await this.fetcher(this.endpoint,{method:'POST',headers:{Authorization:`Bearer ${this.token}`,
      'Content-Type':'application/json'},body:JSON.stringify(command),redirect:'error',signal:AbortSignal.timeout(2200)});
    if(!response.ok)throw new Error('quota-unavailable');
    const json=await response.json() as {result?:unknown;error?:unknown};
    if(json.error!==undefined||json.result===undefined)throw new Error('quota-unavailable');
    return json.result;
  }
  async admit({visitorKey,coarseIpKey,portfolioId,requestId,now,monthlyLimit,globalLimit}:Parameters<GildenQuotaPort['admit']>[0]):Promise<QuotaAdmission|null>{
    if(!/^[a-f0-9]{64}$/.test(visitorKey)||!/^[a-f0-9]{64}$/.test(coarseIpKey)||
      !/^[a-f0-9-]{36}$/.test(portfolioId)||!/^[a-f0-9-]{36}$/.test(requestId)||
      !Number.isSafeInteger(monthlyLimit)||monthlyLimit<1||!Number.isSafeInteger(globalLimit)||globalLimit<1)
      throw new Error('quota-invalid-input');
    const today=day(now),m=month(now);
    const keys=[`gi:ai:visitor:${today}:${visitorKey}`,`gi:ai:portfolio:${m}:${portfolioId}`,
      `gi:ai:global:${today}`,`gi:ai:abuse:${today}:${coarseIpKey}`,'gi:ai:concurrent'];
    const ttlD=ttlDay(now),ttlM=ttlMonth(now);
    const result=await this.command(['EVAL',ADMIT_LUA,keys.length,...keys,
      Math.floor(now.getTime()/1000),requestId,GILDEN_QUOTAS.maxSimultaneous,
      GILDEN_QUOTAS.visitorPerDay,monthlyLimit,globalLimit,GILDEN_QUOTAS.coarseIpPerDay,
      ttlD,ttlM,ttlD,ttlD]);
    if(!Array.isArray(result)||result.length<1)throw new Error('quota-invalid-reply');
    if(Number(result[0])!==1){if(Number(result[0])!==0)throw new Error('quota-invalid-reply');return null;}
    let released=false;
    return {release:async()=>{if(released)return;released=true;
      try{await this.command(['EVAL',RELEASE_LUA,1,keys[4],requestId]);}
      catch{/* lease expires in 35 seconds; no tokens are refunded */}}};
  }
  async summary(portfolioId:string,now:Date):Promise<{monthlyUsed:number;monthlyLimit:number}|null>{
    if(!/^[a-f0-9-]{36}$/.test(portfolioId))return null;
    try{const result=await this.command(['GET',`gi:ai:portfolio:${month(now)}:${portfolioId}`]);
      const monthlyUsed=result===null?0:Number(result);
      if(!Number.isSafeInteger(monthlyUsed)||monthlyUsed<0)return null;
      return {monthlyUsed,monthlyLimit:GILDEN_QUOTAS.portfolioPerMonth};
    }catch{return null;}
  }
}
