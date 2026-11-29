/** Issue 18: explicit public report & private admin HTTP. All writes no-store; no credentialed CORS. */
import {randomUUID} from 'node:crypto';
import {classifyRequestHost} from '../../shared/domain/host.ts';
import {parseCanonicalSlug} from '../../shared/domain/validation.ts';
import {parsePortfolioId} from '../../shared/domain/identifiers.ts';
import {loadServerEnvironment} from '../config/server.ts';
import {requireApexActor} from '../identity/http.ts';
import {readBoundedJson} from '../http/ingress.ts';
import {resolveServerPublicPage} from '../tenancy/public.ts';
import {requireEngagementAdmission} from '../../bootstrap/identity-runtime.ts';
import {trustedCoarseAddress} from '../engagement/address.ts';
import {requireModerationWorkspace} from '../../bootstrap/identity-runtime.ts';
import {parseAbuseReport,parseAppeal,parseModerationCommand,parseReportResolution,ModerationDenied} from '../../domain/moderation/contracts.ts';
import {EngagementDenied} from '../../domain/engagement/contracts.ts';
const D=ModerationDenied;
const h={'Cache-Control':'private, no-store, max-age=0','Content-Type':'application/json; charset=utf-8',
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow',
  'Vary':'Cookie, Host, Origin'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:h});
function error(e:unknown){const code=e instanceof ModerationDenied?e.code:
 e instanceof EngagementDenied?e.code==='THROTTLED'?'THROTTLED':'UNAVAILABLE':'UNAVAILABLE';
 const status=code==='INVALID_INPUT'?422:code==='NOT_FOUND'?404:code==='FORBIDDEN'?403:
  code==='REAUTH_REQUIRED'?403:code==='CONFLICT'?409:code==='THROTTLED'?429:503;
 return new Response(JSON.stringify({code:`MODERATION_${code}`,
   message:code==='REAUTH_REQUIRED'?'Sign in again for this sensitive action.':
     status===503?'This operation is temporarily unavailable.':'The requested action was not accepted.'}),
   {status,headers:{...h,'Content-Type':'application/problem+json'}});
}
const noQuery=(req:Request)=>{if(new URL(req.url).search)throw new D('INVALID_INPUT');};
type Mode={form:'path';slug:string}|{form:'subdomain'};
function publicHost(req:Request,mode:Mode){
 const env=loadServerEnvironment(),origin=new URL(env.APP_CANONICAL_ORIGIN);
 const host=classifyRequestHost(req.headers.get('host'),req.headers.get('x-forwarded-host'),{
   apexHost:origin.host,allowLocalhost:env.APP_ENV==='local',
   wildcardTlsVerified:env.APP_ENV==='production'&&env.APP_WILDCARD_ENABLED==='true'&&
    env.APP_WILDCARD_TLS_VERIFIED==='true'});
 if(req.headers.get('x-forwarded-proto')&&req.headers.get('x-forwarded-proto')!==origin.protocol.slice(0,-1))throw new D('NOT_FOUND');
 if(mode.form==='path'&&host.kind!=='apex'&&host.kind!=='localhost'||
   mode.form==='subdomain'&&host.kind!=='tenant-host')throw new D('NOT_FOUND');
 let slug:string;try{slug=mode.form==='path'?parseCanonicalSlug(mode.slug):
   host.kind==='tenant-host'?host.slug:'';}catch{throw new D('NOT_FOUND');}
 if(!slug)throw new D('NOT_FOUND');
 return {slug,env,origin:origin.protocol+'//'+(mode.form==='subdomain'?slug+'.'+origin.host:origin.host)};
}
function sameOrigin(req:Request,origin:string){
 if(req.headers.get('origin')!==origin||req.headers.has('access-control-request-method')||
   req.headers.has('access-control-request-headers'))throw new D('FORBIDDEN');
 const site=req.headers.get('sec-fetch-site');if(site&&site!=='same-origin'&&site!=='none')throw new D('FORBIDDEN');
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')??''))throw new D('INVALID_INPUT');
 noQuery(req);
}
async function turnstile(token:unknown,expectedHost:string){
 const env=loadServerEnvironment();
 if(env.APP_TURNSTILE_HOST_VERIFIED!=='true'){if(token!==undefined)throw new D('INVALID_INPUT');return;}
 if(typeof token!=='string'||token.length<10||token.length>2048||!env.TURNSTILE_SECRET_KEY||!env.TURNSTILE_SITE_KEY)throw new D('UNAVAILABLE');
 let response:Response;try{response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
   method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token}).toString(),
   signal:AbortSignal.timeout(3500)});}catch{throw new D('UNAVAILABLE');}
 if(!response.ok)throw new D('UNAVAILABLE');
 const data=await response.json() as {success?:boolean;hostname?:string;action?:string;challenge_ts?:string};
 const age=Date.now()-Date.parse(data.challenge_ts??'');
 if(!data.success||data.hostname!==expectedHost||data.action!=='report'||
   !Number.isFinite(age)||age<0||age>300000)throw new D('FORBIDDEN');
}
export async function publicReport(req:Request,mode:Mode):Promise<Response>{
 try{
   if(req.method!=='POST')throw new D('INVALID_INPUT');
   const {slug,env,origin}=publicHost(req,mode);sameOrigin(req,origin);
   const raw=await readBoundedJson(req,3400);
   if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new D('INVALID_INPUT');
   const {turnstileToken,...body}=raw as Record<string,unknown>;
   const command=parseAbuseReport(body);
   const live=await resolveServerPublicPage({slug,path:command.publicRoute,form:mode.form,
     host:req.headers.get('host'),forwardedHost:req.headers.get('x-forwarded-host'),
     forwardedProto:req.headers.get('x-forwarded-proto')});
   if(live.kind!=='allowed')throw new D(live.kind==='unavailable'?'UNAVAILABLE':'NOT_FOUND');
   await turnstile(turnstileToken,new URL(origin).hostname);
   const address=trustedCoarseAddress(req,env.APP_TRUSTED_IP_HEADER_VERIFIED==='true');
   await (await requireEngagementAdmission()).admit('report',live.portfolioId,address,new Date());
   await (await requireModerationWorkspace()).submitReport(live,command.reasonCode,command.publicRoute,command.description);
   return json({accepted:true,message:'Report received for administrative review.'},202);
 }catch(e){return error(e);}
}
export async function ownerAppeal(req:Request,id:string):Promise<Response>{
 try{if(req.method!=='POST')throw new D('INVALID_INPUT');noQuery(req);
   const actor=await requireApexActor(req,true),command=parseAppeal(await readBoundedJson(req,800));
   return json(await (await requireModerationWorkspace()).submitOwnerAppeal(actor,id,command.description),202);
 }catch(e){return error(e);}
}
export async function adminReports(req:Request):Promise<Response>{
 try{if(req.method!=='GET')throw new D('INVALID_INPUT');
   const actor=await requireApexActor(req,false),u=new URL(req.url);
   if([...u.searchParams.keys()].some(k=>k!=='status'&&k!=='limit')||
     u.searchParams.getAll('limit').length>1||u.searchParams.getAll('status').length>1)throw new D('INVALID_INPUT');
   const status=u.searchParams.get('status')??'new',limit=Number(u.searchParams.get('limit')??20);
   if(!['new','under_review','resolved','dismissed'].includes(status))throw new D('INVALID_INPUT');
   return json(await (await requireModerationWorkspace()).listReports(actor,status as 'new',limit));
 }catch(e){return error(e);}
}
export async function adminReportDetail(req:Request,id:string):Promise<Response>{
 try{if(req.method!=='GET')throw new D('INVALID_INPUT');noQuery(req);
   return json(await (await requireModerationWorkspace()).getReport(await requireApexActor(req,false),id));
 }catch(e){return error(e);}
}
export async function adminResolve(req:Request,id:string):Promise<Response>{
 try{if(req.method!=='POST')throw new D('INVALID_INPUT');noQuery(req);
   const actor=await requireApexActor(req,true),body=parseReportResolution(await readBoundedJson(req,900));
   return json(await (await requireModerationWorkspace()).resolveReport(actor,id,body));
 }catch(e){return error(e);}
}
export async function adminModerate(req:Request,id:string,contentId?:string):Promise<Response>{
 try{if(req.method!=='POST')throw new D('INVALID_INPUT');noQuery(req);
   const actor=await requireApexActor(req,true),scope=contentId?'content_item':'portfolio';
   const command=parseModerationCommand(await readBoundedJson(req,1000),scope);
   return json(await (await requireModerationWorkspace()).moderate(actor,parsePortfolioId(id),contentId,command));
 }catch(e){return error(e);}
}
export async function adminModerationState(req:Request,id:string):Promise<Response>{
 try{if(req.method!=='GET')throw new D('INVALID_INPUT');noQuery(req);
   return json(await (await requireModerationWorkspace()).moderationState(await requireApexActor(req,false),id));
 }catch(e){return error(e);}
}
export async function adminStatus(req:Request):Promise<Response>{
 try{if(req.method!=='GET')throw new D('INVALID_INPUT');noQuery(req);
   return json(await (await requireModerationWorkspace()).status(await requireApexActor(req,false)));
 }catch(e){return error(e);}
}
export async function adminDeletions(req:Request):Promise<Response>{
 try{if(req.method!=='GET')throw new D('INVALID_INPUT');noQuery(req);
  return json(await (await requireModerationWorkspace()).pendingDeletions(await requireApexActor(req,false)));
 }catch(e){return error(e);}
}
export async function adminAudit(req:Request):Promise<Response>{
 try{if(req.method!=='GET')throw new D('INVALID_INPUT');
   const u=new URL(req.url);if([...u.searchParams.keys()].some(k=>k!=='limit')||u.searchParams.getAll('limit').length>1)throw new D('INVALID_INPUT');
   return json(await (await requireModerationWorkspace()).auditLog(await requireApexActor(req,false),Number(u.searchParams.get('limit')??30)));
 }catch(e){return error(e);}
}
export const optionsDenied=()=>new Response(null,{status:403,headers:{'Cache-Control':'private, no-store','Vary':'Origin'}});
