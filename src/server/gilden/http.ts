/** Public Gilden Node request handler. Every request resolves its verified host and live
 * active release; neither a browser slug nor an old cached context authorizes inference. */
import {createHmac,randomUUID} from 'node:crypto';
import {isIP} from 'node:net';
import {classifyRequestHost} from '../../shared/domain/host.ts';
import {loadServerEnvironment} from '../config/server.ts';
import {resolveServerPublicPage} from '../tenancy/public.ts';
import {requireGildenRuntime,requireGildenWorkspace,readVerifiedGildenContext} from '../../bootstrap/identity-runtime.ts';
import {parseVisitorQuestion,GildenDenied} from '../../domain/gilden/knowledge.ts';
import type {GildenSettings} from '../../domain/gilden/knowledge.ts';
import type {PublicRouteResult} from '../../domain/tenancy/ports.ts';
import {readGildenSession,makeGildenSession,sessionCookie} from './session.ts';
import {GildenConversationService} from '../../domain/gilden/conversation.ts';
import type {LiveGildenView} from '../../domain/gilden/conversation.ts';
import {readBoundedJson} from '../http/ingress.ts';

const headers={'Cache-Control':'private, no-store, no-transform, max-age=0','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','Vary':'Origin, Cookie'};
const err=(status:number,code:string,id=randomUUID())=>new Response(JSON.stringify({code,requestId:id}),{
  status,headers:{...headers,'Content-Type':'application/problem+json','X-Request-Id':id}});
const externalDisabled=()=>err(503,'GILDEN_UNAVAILABLE');
type Mode={form:'path';slug:string}|{form:'subdomain'};
function validateHost(req:Request,mode:Mode){
  const env=loadServerEnvironment(),origin=new URL(env.APP_CANONICAL_ORIGIN);
  const classified=classifyRequestHost(req.headers.get('host'),req.headers.get('x-forwarded-host'),{
    apexHost:origin.host,allowLocalhost:env.APP_ENV==='local',
    wildcardTlsVerified:env.APP_ENV==='production'&&env.APP_WILDCARD_ENABLED==='true'&&
      env.APP_WILDCARD_TLS_VERIFIED==='true'});
  if(req.headers.has('x-forwarded-proto')&&req.headers.get('x-forwarded-proto')!==origin.protocol.slice(0,-1))return null;
  if(mode.form==='path'&&!['apex','localhost'].includes(classified.kind))return null;
  if(mode.form==='subdomain'&&classified.kind!=='tenant-host')return null;
  const slug=mode.form==='path'?mode.slug:classified.kind==='tenant-host'?classified.slug:null;
  if(!slug)return null;
  const canonicalHost=mode.form==='subdomain'?`${slug}.${origin.host}`:origin.host;
  const expectedOrigin=`${origin.protocol}//${canonicalHost}`;
  return {slug,expectedOrigin,env};
}
async function liveView(req:Request,mode:Mode):Promise<{view:LiveGildenView;settings:GildenSettings;portfolioId:string}|null>{
  const host=validateHost(req,mode);
  if(!host)return null;
  const result:PublicRouteResult=await resolveServerPublicPage({slug:host.slug,path:'/',form:mode.form,
    host:req.headers.get('host'),forwardedHost:req.headers.get('x-forwarded-host'),
    forwardedProto:req.headers.get('x-forwarded-proto')});
  if(result.kind!=='allowed')return null;
  const workspace=await requireGildenWorkspace();
  const aiContext=await readVerifiedGildenContext({
    portfolioId:result.portfolioId,hostResolutionVerified:true},result.release);
  if(!aiContext)return null;
  const control=await workspace.db.collection<import('../../domain/persistence/models.ts').PortfolioRecord>('portfolios')
    .findOne({portfolioId:result.portfolioId,activeReleaseId:result.release.releaseId,
      status:'active','aiAccess.enabled':true,'aiAccess.revocationVersion':aiContext.approvalPolicyVersion});
  if(!control)return null;
  const sources=aiContext.sources.filter(s=>!result.suppressedContentIds.includes(s.contentId??'')&&
    !result.suppressedRoutes.includes(s.citationTarget.split('#')[0]||'/'));
  if(!sources.some(s=>s.sourceId==='hero:introduction'))return null;
  return {view:{releaseId:aiContext.releaseId,policyVersion:aiContext.approvalPolicyVersion,
    slug:result.slug,sources,tone:control.aiAccess.settings?.tone??'friendly',
    suppressedContentIds:[...result.suppressedContentIds],suppressedRoutes:[...result.suppressedRoutes]},
    portfolioId:result.portfolioId,settings:control.aiAccess.settings??{name:'Gilden',greeting:'Hello! I can help you explore this published portfolio.',
      tone:'friendly',theme:'navy',placement:'bottom-right',suggestedQuestions:[]}};
}
function checkSameOrigin(req:Request,origin:string){
  const fetchSite=req.headers.get('sec-fetch-site');
  return req.headers.get('origin')===origin&&(!fetchSite||fetchSite==='same-origin'||fetchSite==='none')&&
    !req.headers.has('access-control-request-method')&&
    /^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')??'')&&
    new URL(req.url).search.length<300;
}
function safeRemoteAddress(req:Request,verified:boolean):string|null{
  if(!verified)return null;
  const address=req.headers.get('x-vercel-forwarded-for');
  // This is authoritative ONLY if the deployment edge strips client-supplied copies.
  if(!address||address.includes(',')||isIP(address)===0)return null;
  if(isIP(address)===4){const parts=address.split('.');return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;}
  return `${address.toLowerCase().split(':').slice(0,4).join(':')}:0/64`;
}
function sseEvent(type:string,value:unknown){return `event: ${type}\ndata: ${JSON.stringify(value)}\n\n`;}
function status(error:unknown):number{
  if(error instanceof GildenDenied){if(error.code==='LIMIT_REACHED')return 429;
    if(error.code==='INVALID_INPUT')return 422;
    if(error.code==='SESSION_REQUIRED')return 401;
    if(error.code==='REVOKED'||error.code==='DISABLED')return 403;}
  return 503;
}
function code(error:unknown){return error instanceof GildenDenied?`GILDEN_${error.code}`:'GILDEN_UNAVAILABLE';}
function operatorReady(){
  const env=loadServerEnvironment();
  if(env.APP_EMERGENCY_DISABLE_AI==='true'||env.FEATURE_AI_PLATFORM!=='on'||env.APP_ZERO_CHARGE_APPROVED!=='true'||
    env.APP_GROQ_ZERO_CHARGE_VERIFIED!=='true'||env.APP_GROQ_PRIVACY_VERIFIED!=='true'||
    env.APP_REDIS_QUOTA_VERIFIED!=='true'||env.APP_TRUSTED_IP_HEADER_VERIFIED!=='true')return null;
  return env;
}
/** GET session before POST. No owner account cookies, tracking profiles or visitor messages. */
export async function publicGildenSession(req:Request,mode:Mode){
  try{
    if(req.method!=='GET')return err(405,'METHOD_NOT_ALLOWED');
    const host=validateHost(req,mode),env=operatorReady();if(!host||!env)return externalDisabled();
    if(!env.AUTH_SECRET)return externalDisabled();
    if(!(await liveView(req,mode)))return externalDisabled();
    const existing=readGildenSession(req.headers.get('cookie'),env.AUTH_SECRET);
    const token=existing??makeGildenSession(env.AUTH_SECRET);
    return new Response(JSON.stringify({sessionReady:true}),{status:200,headers:{...headers,
      'Content-Type':'application/json; charset=utf-8',
      ...(!existing?{'Set-Cookie':sessionCookie(token,host.expectedOrigin.startsWith('https://'))}:{})}});
  }catch{return externalDisabled();}
}
/** SSE is delivered only after the provider response is validated and citations resolved;
 * no unsupported provisional model text is ever streamed publicly. */
export async function publicGildenChat(req:Request,mode:Mode){
  const id=randomUUID();
  try{
    if(req.method!=='POST')return err(405,'METHOD_NOT_ALLOWED',id);
    const host=validateHost(req,mode),env=operatorReady();if(!host||!env)return externalDisabled();
    if(!checkSameOrigin(req,host.expectedOrigin))return err(403,'GILDEN_ORIGIN_DENIED',id);
    if(!env.AUTH_SECRET)return externalDisabled();
    const token=readGildenSession(req.headers.get('cookie'),env.AUTH_SECRET);
    if(!token)return err(401,'GILDEN_SESSION_REQUIRED',id);
    const address=safeRemoteAddress(req,env.APP_TRUSTED_IP_HEADER_VERIFIED==='true');
    if(!address)return externalDisabled();
    const payload=parseVisitorQuestion(await readBoundedJson(req,2300));
    const first=await liveView(req,mode);if(!first)return externalDisabled();
    const {quota,model}=await requireGildenRuntime();
    const secret=env.AUTH_SECRET;
    const digest=(x:string)=>createHmac('sha256',secret).update(x).digest('hex');
    const service=new GildenConversationService(async()=> (await liveView(req,mode))?.view??null,quota,model);
    const {reply,lease,stillAllowed}=await service.start({message:payload.message,conversation:payload.conversation,
      visitorKey:digest(token),coarseIpKey:digest(address),portfolioId:first.portfolioId,
      requestId:id,signal:req.signal,now:new Date(),monthlyLimit:env.AI_PORTFOLIO_MONTHLY_LIMIT,
      globalLimit:env.AI_GLOBAL_MESSAGE_LIMIT});
    const wantsSse=(req.headers.get('accept')??'').includes('text/event-stream');
    if(!wantsSse){try{if(!(await stillAllowed()))return err(403,'GILDEN_REVOKED',id);return new Response(JSON.stringify({answer:reply.answer,citations:reply.citations,
      finishReason:reply.finishReason,requestId:id}),{status:200,headers:{...headers,'Content-Type':'application/json'}});}
      finally{await lease.release();}}
    const encoder=new TextEncoder();
    const stream=new ReadableStream<Uint8Array>({
      async start(controller){try{
        controller.enqueue(encoder.encode(sseEvent('meta',{requestId:id,assistant:first.settings.name,releaseId:reply.releaseId})));
        const letters=Array.from(reply.answer),segments:string[]=[];
        for(let i=0;i<letters.length;i+=60)segments.push(letters.slice(i,i+60).join(''));
        for(const segment of segments){if(!(await stillAllowed())){
          controller.enqueue(encoder.encode(sseEvent('error',{code:'GILDEN_REVOKED',requestId:id})));return;}
          controller.enqueue(encoder.encode(sseEvent('delta',{text:segment})));}
        if(!(await stillAllowed())){controller.enqueue(encoder.encode(sseEvent('error',{code:'GILDEN_REVOKED',requestId:id})));return;}
        controller.enqueue(encoder.encode(sseEvent('citations',{sources:reply.citations})));
        controller.enqueue(encoder.encode(sseEvent('done',{finishReason:reply.finishReason,quotaCounted:true})));
      }catch{controller.enqueue(encoder.encode(sseEvent('error',{code:'GILDEN_UNAVAILABLE',requestId:id})));}
      finally{await lease.release();controller.close();}},
      cancel(){void lease.release();}});
    return new Response(stream,{status:200,headers:{...headers,'Content-Type':'text/event-stream; charset=utf-8',
      'X-Accel-Buffering':'no'}});
  }catch(e){return err(status(e),code(e),id);}
}
