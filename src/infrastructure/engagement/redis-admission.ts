/** Atomic, ephemeral anti-abuse keys. No raw address/key, request body, email, chat or
 * visitor identifier is stored in analyticsDaily or contactMessages. */
import {createHmac} from 'node:crypto';
import {EngagementDenied} from '../../domain/engagement/contracts.ts';
export type EngagementAction='contact'|'analytics'|'report';
const LUA=`local limits={tonumber(ARGV[1]),tonumber(ARGV[2]),tonumber(ARGV[3])}
for i=1,3 do if tonumber(redis.call('GET',KEYS[i]) or '0')>=limits[i] then return 0 end end
for i=1,3 do local n=redis.call('INCR',KEYS[i]); if n==1 then redis.call('EXPIRE',KEYS[i],tonumber(ARGV[i+3])) end end
return 1`;
function bucket(now:Date,minutes:number){return Math.floor(now.getTime()/(60000*minutes));}
export class RedisEngagementAdmission {
  private readonly endpoint:string;private readonly token:string;private readonly secret:string;
  private readonly fetcher:typeof fetch;
  constructor(endpoint:string,token:string,secret:string,fetcher:typeof fetch=fetch){
    this.endpoint=endpoint;this.token=token;this.secret=secret;this.fetcher=fetcher;
    const url=new URL(endpoint);
    if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||
      !/^[a-z0-9.-]{3,160}$/i.test(url.hostname)||!token||secret.length<24)
      throw new EngagementDenied('UNAVAILABLE');
  }
  async admit(action:EngagementAction,portfolioId:string,address:string,now:Date){
    if(!['contact','analytics','report'].includes(action)||!/^[a-f0-9-]{36}$/i.test(portfolioId)||
      !address||address.length>100)throw new EngagementDenied('INVALID_INPUT');
    const hash=createHmac('sha256',this.secret).update(address).digest('hex');
    const period=action==='analytics'?5:60,epoch=bucket(now,period);
    const date=now.toISOString().slice(0,10),keys=[
      `gi:${action}:coarse:${epoch}:${hash}`,`gi:${action}:portfolio:${date}:${portfolioId}`,
      `gi:${action}:platform:${date}`];
    const limits=action==='contact'?[3,40,400]:action==='report'?[2,25,250]:[30,500,2000],ttls=[period*60+60,90000,90000];
    let res:Response;try{res=await this.fetcher(this.endpoint,{method:'POST',redirect:'error',
      headers:{Authorization:`Bearer ${this.token}`,'Content-Type':'application/json'},
      body:JSON.stringify(['EVAL',LUA,3,...keys,...limits,...ttls]),signal:AbortSignal.timeout(2200)});
    }catch{throw new EngagementDenied('UNAVAILABLE');}
    if(!res.ok)throw new EngagementDenied('UNAVAILABLE');
    let data:unknown;try{data=await res.json();}catch{throw new EngagementDenied('UNAVAILABLE');}
    const result=data&&typeof data==='object'&&'result' in data?(data as {result:unknown}).result:null;
    if(result!==0&&result!==1&&result!=='0'&&result!=='1')throw new EngagementDenied('UNAVAILABLE');
    if(Number(result)!==1)throw new EngagementDenied('THROTTLED');
    return {admitted:true};
  }
}
