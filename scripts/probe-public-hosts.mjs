/** Operator-initiated, read-only DNS/TLS/GET probe. NEVER a self-approving launch gate.
 * No cookies, tokens, uploads, POSTs, private URLs, or production DB connections. */
import {promises as dns} from 'node:dns';
import tls from 'node:tls';
const ROOT='aaroophan.dev';
const reserved=new Set(['www','api','admin','dashboard','login','auth','app','help','settings']);
export function validatePublicTenantLabel(value){
 if(typeof value!=='string'||!/^[a-z][a-z0-9-]{1,28}[a-z0-9]$/.test(value)||value.includes('--')||reserved.has(value))
  throw Error('invalid-tenant-label');
 return value;
}
export function hostProbeTargets(known,alias){
 const name=validatePublicTenantLabel(known);
 const targets=[{host:ROOT,kind:'apex',expected:[200]},
  {host:'www.'+ROOT,kind:'www',expected:[301,302,307,308]},
  {host:name+'.'+ROOT,kind:'tenant',expected:[200]},
  {host:'gildedin-unknown-tenant-19.'+ROOT,kind:'unknown',expected:[404,421]}];
 if(alias)targets.push({host:validatePublicTenantLabel(alias)+'.'+ROOT,kind:'alias',expected:[301,302,307,308]});
 return targets;
}
async function cert(host){return new Promise((resolve,reject)=>{
 const socket=tls.connect({host,port:443,servername:host,rejectUnauthorized:true,timeout:6000},()=>{
  try{const c=socket.getPeerCertificate();resolve({authorized:socket.authorized,validTo:c.valid_to});}
  finally{socket.end();}
 });socket.on('error',reject);socket.on('timeout',()=>socket.destroy(Error('tls-timeout')));
 });}
async function get(host){const c=new AbortController(),timer=setTimeout(()=>c.abort(),6000);
 try{const response=await fetch('https://'+host+'/',{redirect:'manual',signal:c.signal,headers:{'Accept':'text/html'}});
  const result={status:response.status,cacheControl:response.headers.get('cache-control'),
    hsts:response.headers.get('strict-transport-security'),cspPresent:!!response.headers.get('content-security-policy'),
    locationHost:null};
  const location=response.headers.get('location');if(location){try{result.locationHost=new URL(location,'https://'+host).hostname;}catch{}}
  await response.body?.cancel();return result;
 }finally{clearTimeout(timer);}}
if(process.argv[1]&&import.meta.url===new URL(`file://${process.argv[1]}`).href){
 const args=process.argv.slice(2),index=args.indexOf('--known-tenant');
 if(!args.includes('--live-read-only')||index<0||!args[index+1]){
  console.error('BLOCKED: explicitly run --live-read-only --known-tenant <verified-synthetic-or-consenting-slug>.');process.exit(2);
 }
 try{
  const aliasIndex=args.indexOf('--alias');const targets=hostProbeTargets(args[index+1],aliasIndex<0?undefined:args[aliasIndex+1]);
  const zone={};for(const [type,method] of [['NS','resolveNs'],['MX','resolveMx'],['TXT','resolveTxt'],['CAA','resolveCaa']]){
   try{zone[type]=(await dns[method](ROOT)).length;}catch{zone[type]='unavailable';}
  }
  let blocked=false;const probes=[];
  for(const target of targets){
   try{const [tlsInfo,response]=await Promise.all([cert(target.host),get(target.host)]);
    const allowedStatus=target.expected.includes(response.status);
    const cacheSafe=!!response.cacheControl&&/no-store/i.test(response.cacheControl);
    const pass=allowedStatus&&cacheSafe&&response.cspPresent&&tlsInfo.authorized&&
      (target.kind!=='www'&&target.kind!=='alias'||response.locationHost===ROOT);
    probes.push({host:target.host,kind:target.kind,pass,status:response.status,cacheSafe,
      tlsValidTo:tlsInfo.validTo,cspPresent:response.cspPresent,hsts:response.hsts??'absent'});
    if(!pass)blocked=true;
   }catch(e){blocked=true;probes.push({host:target.host,kind:target.kind,pass:false,reason:e?.code??'probe-unavailable'});}
  }
  console.log(JSON.stringify({record:'READ_ONLY_NOT_BROWSER_PROOF',zoneRecordCounts:zone,probes},null,2));
  if(blocked)process.exitCode=2;
 }catch(e){console.error('BLOCKED: '+(e?.message??'invalid-operator-probe'));process.exitCode=2;}
}
