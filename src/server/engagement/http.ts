/** Issue 17: public host/mode authorization, consent and anti-abuse, owner-only inbox,
 * and aggregate analytics. Never log visitor contact, cookies or raw client input. */
import {randomUUID} from 'node:crypto';
import {classifyRequestHost} from '../../shared/domain/host.ts';
import {parsePortfolioId} from '../../shared/domain/identifiers.ts';
import {parseCanonicalSlug} from '../../shared/domain/validation.ts';
import {parseContactSubmission,parseInteraction,EngagementDenied} from '../../domain/engagement/contracts.ts';
import {loadServerEnvironment} from '../config/server.ts';
import {requireApexActor} from '../identity/http.ts';
import {readBoundedJson} from '../http/ingress.ts';
import {resolveServerPublicPage} from '../tenancy/public.ts';
import {requireEngagementWorkspace,requireEngagementAdmission} from '../../bootstrap/identity-runtime.ts';
import {trustedCoarseAddress} from './address.ts';
import type {PublicRouteResult} from '../../domain/tenancy/ports.ts';

const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Vary':'Host, Origin',
  'Content-Type':'application/json; charset=utf-8'};
const reply=(body:unknown,status=200,more:Record<string,string>={})=>new Response(JSON.stringify(body),{
  status,headers:{...headers,...more}});
const error=(e:unknown)=>{
  const code=e instanceof EngagementDenied?e.code:'UNAVAILABLE';
  const status=code==='INVALID_INPUT'||code==='CONSENT_REQUIRED'?422:code==='NOT_FOUND'?404:
    code==='NOT_AUTHORIZED'?403:code==='CONFLICT'?409:code==='THROTTLED'||code==='CAPACITY'?429:503;
  return reply({code:status===503?'ENGAGEMENT_UNAVAILABLE':`ENGAGEMENT_${code}`,
    message:status===503?'This feature is temporarily unavailable.':
      status===429?'The current submission limit has been reached.':
      status===422?'Review the information and consent acknowledgement.':'The requested operation was not accepted.'},
    status,{'Content-Type':'application/problem+json','Retry-After':status===429?'300':'0'});
};
type Mode={form:'path';slug:string}|{form:'subdomain'};
function host(req:Request,mode:Mode){
  const env=loadServerEnvironment(),origin=new URL(env.APP_CANONICAL_ORIGIN);
  const decision=classifyRequestHost(req.headers.get('host'),req.headers.get('x-forwarded-host'),{
    apexHost:origin.host,allowLocalhost:env.APP_ENV==='local',
    wildcardTlsVerified:env.APP_ENV==='production'&&env.APP_WILDCARD_ENABLED==='true'&&
      env.APP_WILDCARD_TLS_VERIFIED==='true'});
  if(req.headers.has('x-forwarded-proto')&&req.headers.get('x-forwarded-proto')!==origin.protocol.slice(0,-1))
    throw new EngagementDenied('NOT_FOUND');
  if(mode.form==='path'&&!['apex','localhost'].includes(decision.kind))throw new EngagementDenied('NOT_FOUND');
  if(mode.form==='subdomain'&&decision.kind!=='tenant-host')throw new EngagementDenied('NOT_FOUND');
  const slug=mode.form==='path'?parseCanonicalSlug(mode.slug):decision.kind==='tenant-host'?decision.slug:null;
  if(!slug)throw new EngagementDenied('NOT_FOUND');
  const expectedOrigin=`${origin.protocol}//${mode.form==='subdomain'?`${slug}.${origin.host}`:origin.host}`;
  return {slug,expectedOrigin,env};
}
function sameOrigin(req:Request,origin:string){
  if(req.headers.get('origin')!==origin||req.headers.has('access-control-request-method')||
    req.headers.has('access-control-request-headers'))throw new EngagementDenied('NOT_AUTHORIZED');
  const fetchSite=req.headers.get('sec-fetch-site');
  if(fetchSite&&fetchSite!=='same-origin'&&fetchSite!=='none')throw new EngagementDenied('NOT_AUTHORIZED');
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')??'')||
    new URL(req.url).search)throw new EngagementDenied('INVALID_INPUT');
}
async function live(req:Request,mode:Mode):Promise<{result:Extract<PublicRouteResult,{kind:'allowed'}>;
  env:ReturnType<typeof loadServerEnvironment>;expectedOrigin:string}>{
  const checked=host(req,mode);
  const result=await resolveServerPublicPage({slug:checked.slug,path:'/',form:mode.form,
    host:req.headers.get('host'),forwardedHost:req.headers.get('x-forwarded-host'),
    forwardedProto:req.headers.get('x-forwarded-proto')});
  if(result.kind!=='allowed')throw new EngagementDenied(result.kind==='unavailable'?'UNAVAILABLE':'NOT_FOUND');
  return {...checked,result};
}
async function validateTurnstile(req:Request,token:unknown,expectedHostname:string){
  const env=loadServerEnvironment();
  if(env.APP_TURNSTILE_HOST_VERIFIED!=='true'){
    if(token!==undefined)throw new EngagementDenied('INVALID_INPUT');return;
  }
  if(!env.TURNSTILE_SECRET_KEY||!env.TURNSTILE_SITE_KEY||
    typeof token!=='string'||token.length<10||token.length>2048)throw new EngagementDenied('UNAVAILABLE');
  // Challenge verification is not required for viewing the public portfolio.
  let res:Response;try{res=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
    method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token}).toString(),
    signal:AbortSignal.timeout(3500)});}catch{throw new EngagementDenied('UNAVAILABLE');}
  if(!res.ok)throw new EngagementDenied('UNAVAILABLE');
  const v=await res.json() as {success?:boolean;hostname?:string;action?:string;challenge_ts?:string};
  const age=Date.now()-Date.parse(v.challenge_ts??'');
  if(!v.success||v.hostname!==expectedHostname||v.action!=='contact'||
    !Number.isFinite(age)||age<0||age>300000)throw new EngagementDenied('NOT_AUTHORIZED');
}
export async function postContact(req:Request,mode:Mode):Promise<Response>{
  try{
    if(req.method!=='POST')throw new EngagementDenied('INVALID_INPUT');
    const {result,env,expectedOrigin}=await live(req,mode);
    sameOrigin(req,expectedOrigin);
    if(!result.contactEnabled)throw new EngagementDenied('NOT_FOUND');
    const raw=await readBoundedJson(req,5400);
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new EngagementDenied('INVALID_INPUT');
    const {turnstileToken,...form} = raw as Record<string,unknown>;
    const fields=parseContactSubmission(form);
    const key=req.headers.get('idempotency-key')??'';
    if(!/^[0-9a-f-]{36}$/i.test(key))throw new EngagementDenied('INVALID_INPUT');
    await validateTurnstile(req,turnstileToken,new URL(expectedOrigin).hostname);
    const address=trustedCoarseAddress(req,env.APP_TRUSTED_IP_HEADER_VERIFIED==='true');
    await (await requireEngagementAdmission()).admit('contact',result.portfolioId,address,new Date());
    const saved=await (await requireEngagementWorkspace()).submit(result,fields,key,env.AUTH_SECRET??'');
    if(!saved.accepted)throw new EngagementDenied('UNAVAILABLE');
    return reply({accepted:true,message:'Your message was received in the owner\'s GildedIn inbox.',
      requestId:randomUUID()},202);
  }catch(e){return error(e);}
}
export async function postInteraction(req:Request,mode:Mode):Promise<Response>{
  try{
    if(req.method!=='POST')throw new EngagementDenied('INVALID_INPUT');
    const {result,env,expectedOrigin}=await live(req,mode);
    sameOrigin(req,expectedOrigin);
    if(env.FEATURE_ANALYTICS_PLATFORM!=='on'||env.APP_ANALYTICS_PRIVACY_VERIFIED!=='true')
      throw new EngagementDenied('UNAVAILABLE');
    const parsed=parseInteraction(await readBoundedJson(req,2400));
    const ua=req.headers.get('user-agent')??'';
    if(!ua||ua.length>256||/(bot|crawler|spider|headless)/i.test(ua))throw new EngagementDenied('THROTTLED');
    const address=trustedCoarseAddress(req,env.APP_TRUSTED_IP_HEADER_VERIFIED==='true');
    await (await requireEngagementAdmission()).admit('analytics',result.portfolioId,address,new Date());
    await (await requireEngagementWorkspace()).recordInteraction(result,parsed);
    return reply({accepted:true},202);
  }catch(e){return error(e);}
}
export async function publicStats(req:Request,mode:Mode):Promise<Response>{
  try{
    if(req.method!=='GET'||new URL(req.url).search)throw new EngagementDenied('INVALID_INPUT');
    const {result}=await live(req,mode);
    const stats=await (await requireEngagementWorkspace()).publicStatistics(result,30);
    return reply(stats);
  }catch(e){return error(e);}
}
function ownerId(raw:string){try{return parsePortfolioId(raw);}catch{throw new EngagementDenied('NOT_FOUND');}}
function cursor(req:Request):{limit:number;cursor:string|null}{
  const u=new URL(req.url);for(const k of u.searchParams.keys())
    if(!['limit','cursor'].includes(k)||u.searchParams.getAll(k).length!==1)throw new EngagementDenied('INVALID_INPUT');
  const limit=u.searchParams.get('limit')??'20';
  if(!/^(?:[1-9]|1[0-9]|20)$/.test(limit))throw new EngagementDenied('INVALID_INPUT');
  return {limit:Number(limit),cursor:u.searchParams.get('cursor')};
}
export async function ownerEngagementSettings(req:Request,rawId:string):Promise<Response>{
  try{
    const actor=await requireApexActor(req,req.method!=='GET');const id=ownerId(rawId),db=await requireEngagementWorkspace();
    if(req.method==='GET'){
      if(new URL(req.url).search)throw new EngagementDenied('INVALID_INPUT');
      return reply(await db.settings(actor,id));
    }
    if(req.method!=='PUT')throw new EngagementDenied('INVALID_INPUT');
    const ifMatch=req.headers.get('if-match')??'';
    if(!/^"[0-9]{1,12}"$/.test(ifMatch))throw new EngagementDenied('INVALID_INPUT');
    const expected=Number(ifMatch.slice(1,-1)),body=await readBoundedJson(req,300);
    if(!body||typeof body!=='object'||Array.isArray(body)||
      Object.keys(body).sort().join(',')!=='contactEnabled,directoryEnabled,publicStatisticsEnabled')
      throw new EngagementDenied('INVALID_INPUT');
    const v=body as Record<string,unknown>;
    if(Object.values(v).some(x=>typeof x!=='boolean'))throw new EngagementDenied('INVALID_INPUT');
    return reply(await db.configure(actor,id,expected,v as {contactEnabled:boolean;directoryEnabled:boolean;publicStatisticsEnabled:boolean}));
  }catch(e){return error(e);}
}
export async function ownerInbox(req:Request,rawId:string):Promise<Response>{
  try{if(req.method!=='GET')throw new EngagementDenied('INVALID_INPUT');
    const actor=await requireApexActor(req,false),{limit,cursor:page}=cursor(req);
    return reply(await (await requireEngagementWorkspace()).inbox(actor,ownerId(rawId),limit,page));
  }catch(e){return error(e);}
}
export async function ownerInboxDetail(req:Request,rawId:string,messageId:string):Promise<Response>{
  try{if(req.method!=='GET'&&req.method!=='PATCH'&&req.method!=='DELETE')throw new EngagementDenied('INVALID_INPUT');
    const actor=await requireApexActor(req,req.method!=='GET'),db=await requireEngagementWorkspace();
    if(new URL(req.url).search)throw new EngagementDenied('INVALID_INPUT');
    if(req.method==='GET')return reply(await db.inboxDetail(actor,ownerId(rawId),messageId));
    if(req.method==='PATCH'){
      const v=await readBoundedJson(req,40);
      if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==1||
        (v as Record<string,unknown>).status!=='read')throw new EngagementDenied('INVALID_INPUT');
      return reply(await db.inboxRead(actor,ownerId(rawId),messageId));
    }
    // Must not allow DELETE to carry arbitrary mutation data.
    if(req.headers.get('content-length')&&req.headers.get('content-length')!=='2'){
      const v=await readBoundedJson(req,32);
      if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length)throw new EngagementDenied('INVALID_INPUT');
    }
    return reply(await db.inboxDelete(actor,ownerId(rawId),messageId));
  }catch(e){return error(e);}
}
export async function ownerInboxExport(req:Request,rawId:string,messageId:string):Promise<Response>{
  try{
    if(req.method!=='GET'||new URL(req.url).search)throw new EngagementDenied('INVALID_INPUT');
    const actor=await requireApexActor(req,false);
    const value=await (await requireEngagementWorkspace()).inboxDetail(actor,ownerId(rawId),messageId);
    // Only this one selected unexpired message can be exported; no bulk/persistent link.
    return new Response(JSON.stringify({exportedAt:new Date().toISOString(),retentionNotice:'30-day in-platform expiration',message:value},null,2),{
      status:200,headers:{...headers,'Content-Type':'application/json; charset=utf-8',
        'Content-Disposition':'attachment; filename="gildedin-contact.json"'}});
  }catch(e){return error(e);}
}
export async function ownerAnalytics(req:Request,rawId:string):Promise<Response>{
  try{
    if(req.method!=='GET')throw new EngagementDenied('INVALID_INPUT');
    const actor=await requireApexActor(req,false),url=new URL(req.url);
    let invalid=false;url.searchParams.forEach((_v,k)=>{if(k!=='days')invalid=true;});
    if(invalid||url.searchParams.getAll('days').length>1)
      throw new EngagementDenied('INVALID_INPUT');
    const days=url.searchParams.get('days')??'30';
    if(!/^(?:[1-9]|[1-8][0-9]|90)$/.test(days))throw new EngagementDenied('INVALID_INPUT');
    return reply(await (await requireEngagementWorkspace()).ownerAnalytics(actor,ownerId(rawId),Number(days)));
  }catch(e){return error(e);}
}
export const optionsDenied=()=>new Response(null,{status:403,headers:{'Cache-Control':'no-store','Vary':'Origin'}});
