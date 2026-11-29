/** Short-lived opaque anonymous rate session. No browser fingerprint or transcript storage. */
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
const name='__Host-gi-gilden';
const ttlSeconds=86400;
const hmac=(secret:string,text:string)=>createHmac('sha256',secret).update(text).digest('base64url');
export function makeGildenSession(secret:string,now:Date=new Date()){
  if(secret.length<43)throw new Error('anon-session-config');
  const value=`v1.${randomBytes(24).toString('base64url')}.${Math.floor(now.getTime()/1000)}`;
  return `${value}.${hmac(secret,value)}`;
}
export function readGildenSession(cookieHeader:string|null,secret:string,now:Date=new Date()):string|null{
  if(secret.length<43)return null;
  const cookies=(cookieHeader??'').split(';').map(x=>x.trim());
  const values=cookies.filter(x=>x.startsWith(`${name}=`));
  if(values.length!==1)return null;
  const token=values[0].slice(name.length+1);
  const match=/^(v1\.[A-Za-z0-9_-]{32}\.[0-9]{10})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if(!match)return null;
  const issued=Number(match[1].split('.').at(-1)),t=Math.floor(now.getTime()/1000);
  if(!Number.isSafeInteger(issued)||issued>t+30||t-issued>ttlSeconds)return null;
  const a=Buffer.from(match[2]),b=Buffer.from(hmac(secret,match[1]));
  return a.length===b.length&&timingSafeEqual(a,b)?token:null;
}
export function sessionCookie(token:string,secure=true){
  return `${name}=${token}; HttpOnly; ${secure?'Secure; ':''}SameSite=Lax; Path=/; Max-Age=${ttlSeconds}`;
}
