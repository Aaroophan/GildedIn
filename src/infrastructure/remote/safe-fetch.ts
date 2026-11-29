/** Owner-controlled URL fetching: DNS preflight, pinned connect address and verified socket.
 * No global fetch() or automatic redirects. Safe even when resolver answers change after preflight.
 * This adapter must be disabled if the actual production runtime cannot honor pinned lookup. */
import {lookup as dnsLookup} from 'node:dns/promises';
import {request as httpsRequest} from 'node:https';
import {isIP} from 'node:net';
import {IntegrationDenied,safeExternalUrl} from '../../domain/integrations/feed.ts';
export interface ResolvedAddress {address:string;family:4|6;}
export interface RemoteResponse {status:number;contentType:string;location?:string;body:Uint8Array;}
export interface RemoteTransport {resolve(host:string):Promise<ResolvedAddress[]>;
  send(url:URL,address:ResolvedAddress,signal:AbortSignal,maxBytes:number):Promise<RemoteResponse>;}
export const MAX_REMOTE_BYTES=128*1024;
function publicV4(ip:string):boolean{
  const p=ip.split('.').map(Number);
  if(p.length!==4||p.some(x=>!Number.isInteger(x)||x<0||x>255))return false;
  const [a,b,c]=p;
  if(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||
    a===192&&b===168||a===100&&b>=64&&b<=127||a===198&&b>=18&&b<=19||
    a===192&&b===0||a===192&&b===0&&c===0||a===192&&b===0&&c===2||
    a===198&&b===51&&c===100||a===203&&b===0&&c===113||a===192&&b===88&&c===99||
    a===192&&b===0&&c===0||a===192&&b===0&&c===2||
    a===198&&b===19&&c===255||a===169&&b===254)return false;
  return true;
}
function expandedV6(address:string):number[]|null{
  let ip=address.toLowerCase().split('%')[0];
  if(ip.includes('.')){
    const index=ip.lastIndexOf(':');const tail=ip.slice(index+1);
    const bytes=tail.split('.').map(Number);
    if(bytes.length!==4||bytes.some(v=>!Number.isInteger(v)||v<0||v>255))return null;
    ip=ip.slice(0,index+1)+((bytes[0]<<8)|bytes[1]).toString(16)+':'+((bytes[2]<<8)|bytes[3]).toString(16);
  }
  const pair=ip.split('::');if(pair.length>2)return null;
  const left=pair[0]?pair[0].split(':'):[],right=pair[1]?pair[1].split(':'):[];
  const count=left.length+right.length;
  if(count>8||(pair.length===1&&count!==8)||(pair.length===2&&count>=8))return null;
  const parts=pair.length===2?[...left,...Array(8-count).fill('0'),...right]:left;
  if(parts.some(x=>!/^[0-9a-f]{1,4}$/.test(x)))return null;
  return parts.map(x=>parseInt(x,16));
}
/** Conservative global-unicast allowlist, not a list of merely non-RFC1918 addresses. */
export function isPublicAddress(raw:string):boolean{
  if(isIP(raw)===4)return publicV4(raw);
  if(isIP(raw)!==6)return false;
  const parts=expandedV6(raw);if(!parts)return false;
  // IPv4 mapped: re-evaluate the underlying IPv4 (e.g. ::ffff:127.0.0.1).
  if(parts.slice(0,5).every(x=>x===0)&&parts[5]===0xffff)return publicV4(
    `${parts[6]>>8}.${parts[6]&255}.${parts[7]>>8}.${parts[7]&255}`);
  if(parts[0]<0x2000||parts[0]>0x3fff)return false;
  if(parts[0]===0x2001&&(parts[1]===0x0db8||parts[1]===0||parts[1]===0x0010||
    parts[1]===0x0002||parts[1]===0x0020))return false;
  return true;
}
export function approvedDns(addresses:readonly ResolvedAddress[]):ResolvedAddress{
  if(!addresses.length||addresses.length>20||addresses.some(a=>a.family!==(isIP(a.address))||
    !isPublicAddress(a.address)))throw new IntegrationDenied('SYNC_DISABLED');
  // Bind a fixed address. Transport MUST NOT repeat a DNS lookup after this point.
  return addresses.find(a=>a.family===4)??addresses[0];
}
const productionTransport:RemoteTransport={
  async resolve(host){return (await dnsLookup(host,{all:true,verbatim:true})).map(r=>({address:r.address,family:r.family as 4|6}));},
  async send(url,address,signal,maxBytes){return new Promise((resolve,reject)=>{
    const req=httpsRequest(url,{method:'GET',agent:false,signal,timeout:4500,
      // Host and TLS SNI remain original hostname; only the TCP destination is pinned.
      lookup:(_host,_options,callback)=>callback(null,address.address,address.family),
      servername:url.hostname,rejectUnauthorized:true,maxHeaderSize:8192,
      headers:{'Accept':'application/rss+xml, application/atom+xml, application/xml, text/xml, application/json',
        'Accept-Encoding':'identity','User-Agent':'GildedIn-public-metadata/1.0',Connection:'close'}},res=>{
      const status=res.statusCode??502,type=String(res.headers['content-type']??'').slice(0,200);
      const encoding=res.headers['content-encoding'];
      const declared=Number(res.headers['content-length']);
      if((encoding&&encoding!=='identity')||(Number.isFinite(declared)&&declared>maxBytes)){
        res.destroy();reject(new IntegrationDenied('REMOTE_UNAVAILABLE'));return;
      }
      let size=0;const buffers:Buffer[]=[];
      res.on('data',(b:Buffer)=>{size+=b.byteLength;if(size>maxBytes){res.destroy();reject(new IntegrationDenied('REMOTE_UNAVAILABLE'));}
        else buffers.push(b);});
      res.on('error',()=>reject(new IntegrationDenied('REMOTE_UNAVAILABLE')));
      res.on('end',()=>resolve({status,contentType:type,location:typeof res.headers.location==='string'?res.headers.location:undefined,
        body:Buffer.concat(buffers)}));
    });
    req.on('socket',socket=>socket.once('secureConnect',()=>{
      const actual=socket.remoteAddress??'';
      if(!isPublicAddress(actual)||actual!==address.address){req.destroy(new Error('PINNED_EGRESS_MISMATCH'));}
    }));
    req.on('timeout',()=>req.destroy(new Error('BOUNDED_TIMEOUT')));
    req.on('error',()=>reject(new IntegrationDenied('REMOTE_UNAVAILABLE')));
    req.end();
  });}
};
export async function boundedRemoteGet(raw:string,kind:'xml'|'json',options:{transport?:RemoteTransport;maxRedirects?:number}={}):Promise<Uint8Array>{
  const transport=options.transport??productionTransport,maxRedirects=Math.min(options.maxRedirects??2,2);
  const abort=AbortSignal.timeout(8500);let url=new URL(safeExternalUrl(raw));
  for(let hop=0;hop<=maxRedirects;hop++){
    try{
      const address=approvedDns(await transport.resolve(url.hostname));
      const response=await transport.send(url,address,abort,MAX_REMOTE_BYTES);
      if([301,302,303,307,308].includes(response.status)){
        if(hop===maxRedirects||!response.location)throw new IntegrationDenied('REMOTE_UNAVAILABLE');
        url=new URL(safeExternalUrl(new URL(response.location,url).href));continue;
      }
      if(response.status!==200)throw new IntegrationDenied('REMOTE_UNAVAILABLE');
      const ct=response.contentType.toLowerCase().split(';')[0].trim();
      if(kind==='xml'?!['application/rss+xml','application/atom+xml','application/xml','text/xml'].includes(ct):
        !['application/json','application/vnd.github+json'].includes(ct))throw new IntegrationDenied('REMOTE_UNAVAILABLE');
      if(response.body.byteLength>MAX_REMOTE_BYTES)throw new IntegrationDenied('REMOTE_UNAVAILABLE');
      return response.body;
    }catch(e){if(e instanceof IntegrationDenied)throw e;throw new IntegrationDenied('REMOTE_UNAVAILABLE');}
  }
  throw new IntegrationDenied('REMOTE_UNAVAILABLE');
}
