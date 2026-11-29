/** Request-scoped address reduction. Only short-lived abuse admission may see this.
 * It must never enter contact records, analytics, logs or browser responses.
 * The edge must first attest that its own forwarded-IP header cannot be spoofed. */
import {isIP} from 'node:net';
import {EngagementDenied} from '../../domain/engagement/contracts.ts';

/** Canonicalize eight IPv6 16-bit words so expanded/compressed spellings share a /64 bucket. */
function ipv6Prefix(input:string):string{
  let value=input.toLowerCase();
  if(value.includes('.')){
    const idx=value.lastIndexOf(':');
    if(idx<0)throw new EngagementDenied('UNAVAILABLE');
    const parts=value.slice(idx+1).split('.').map(Number);
    if(parts.length!==4||parts.some(x=>!Number.isInteger(x)||x<0||x>255))
      throw new EngagementDenied('UNAVAILABLE');
    const first=(parts[0]<<8)|parts[1],second=(parts[2]<<8)|parts[3];
    value=`${value.slice(0,idx+1)}${first.toString(16)}:${second.toString(16)}`;
  }
  const halves=value.split('::');
  if(halves.length>2)throw new EngagementDenied('UNAVAILABLE');
  const left=halves[0]?halves[0].split(':'):[];
  const right=halves.length===2&&halves[1]?halves[1].split(':'):[];
  const missing=8-left.length-right.length;
  if(missing<0||halves.length===1&&missing!==0||halves.length===2&&missing<1)
    throw new EngagementDenied('UNAVAILABLE');
  const words=[...left,...Array.from({length:missing},()=> '0'),...right];
  if(words.length!==8||words.some(w=>!/^[0-9a-f]{1,4}$/.test(w)))
    throw new EngagementDenied('UNAVAILABLE');
  return `${words.slice(0,4).map(w=>Number.parseInt(w,16).toString(16)).join(':')}:0:0:0:0/64`;
}
export function trustedCoarseAddress(req:Request,verified:boolean):string{
  if(!verified)throw new EngagementDenied('UNAVAILABLE');
  const raw=req.headers.get('x-vercel-forwarded-for');
  if(!raw||raw.includes(',')||raw.length>60||isIP(raw)===0)
    throw new EngagementDenied('UNAVAILABLE');
  if(isIP(raw)===4){const parts=raw.split('.');return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;}
  return ipv6Prefix(raw);
}
