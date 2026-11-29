/** Media HTTP: only exact apex + session, session-bound CSRF and typed server-owned keys. */
import {requireApexActor} from '../identity/http.ts';
import {requireMediaWorkspace} from '../../bootstrap/identity-runtime.ts';
import {readBoundedBinary,readBoundedJson} from '../http/ingress.ts';
import {MediaDenied,safeMediaResponseHeaders} from '../../domain/media/contracts.ts';
import {parsePortfolioId,parseMediaId} from '../../shared/domain/identifiers.ts';
import {newRequestId} from '../security/crypto.ts';
import {resolveServerPublicPage} from '../tenancy/public.ts';
import {mediaIdsForSuppressedItems} from '../../domain/delivery/public-artifacts.ts';
import {loadServerEnvironment} from '../config/server.ts';
const headers=()=>({'Cache-Control':'private, no-store, max-age=0','Vary':'Host, Cookie, Origin',
  'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive',
  'X-Request-Id':newRequestId()});
const send=(data:unknown,status=200):Response=>new Response(JSON.stringify(data),{status,headers:{...headers(),
  'Content-Type':'application/json; charset=utf-8'}});
const id=(value:string)=>{try{return parsePortfolioId(value);}catch{throw new MediaDenied('MEDIA_NOT_FOUND');}};
const mid=(value:string)=>{try{return parseMediaId(value);}catch{throw new MediaDenied('MEDIA_NOT_FOUND');}};
const expectedNoQuery=(req:Request)=>{if(new URL(req.url).search)throw new MediaDenied('MEDIA_INVALID');};
export function mediaProblem(e:unknown):Response{
  let code='MEDIA_UNAVAILABLE',status=503;
  if(e instanceof MediaDenied){code=e.code;
    status=e.code==='MEDIA_INVALID'?422:e.code==='MEDIA_FILE_LIMIT'?413:
      e.code==='MEDIA_UNSAFE'?422:e.code==='MEDIA_NOT_FOUND'?404:e.code==='MEDIA_AUTH_REQUIRED'?401:
      e.code==='MEDIA_IN_USE'||e.code==='MEDIA_CONFLICT'||e.code==='MEDIA_QUOTA'?409:
      e.code==='MEDIA_GLOBAL_CAP'?507:503;
  }else if(e&&typeof e==='object'&&'httpStatus' in e&&typeof e.httpStatus==='number'){
    status=e.httpStatus;code='REQUEST_DENIED';
  }else if(e&&typeof e==='object'&&'code' in e&&
    (e.code==='REAUTHENTICATION_REQUIRED'||e.code==='NOT_AUTHENTICATED'||e.code==='NOT_AUTHORIZED')){
    status=e.code==='NOT_AUTHENTICATED'?401:403;code='ACCESS_DENIED';
  }
  return new Response(JSON.stringify({type:'https://aaroophan.dev/problems/media',
    title:status===507?'Capacity unavailable':status===404?'Media unavailable':
      status===409?'Media conflict':status===413?'File too large':status===422?'Invalid media':
      status===503?'Service unavailable':'Access denied',status,code,
    detail:'The media operation could not be completed.',requestId:newRequestId()}),
    {status,headers:{...headers(),'Content-Type':'application/problem+json'}});
}
export const optionsDenied=()=>new Response(null,{status:403,headers:{'Cache-Control':'no-store','Vary':'Origin'}});
export async function getMediaLibrary(req:Request,rawId:string):Promise<Response>{try{
  expectedNoQuery(req);const actor=await requireApexActor(req,false);
  return send(await (await requireMediaWorkspace()).list(actor,id(rawId)));
}catch(e){return mediaProblem(e);}}
export async function postMediaIntent(req:Request,rawId:string):Promise<Response>{try{
  expectedNoQuery(req);const actor=await requireApexActor(req,true);
  const key=req.headers.get('idempotency-key')??'';
  const proposed=await readBoundedJson(req,1024);
  const result=await (await requireMediaWorkspace()).intent(actor,id(rawId),proposed,key);
  return send(result,201);
}catch(e){return mediaProblem(e);}}
export async function putStagedBytes(req:Request,rawId:string,reservationId:string):Promise<Response>{try{
  expectedNoQuery(req);const actor=await requireApexActor(req,true,'binary');
  const bytes=await readBoundedBinary(req);
  return send(await (await requireMediaWorkspace()).upload(actor,id(rawId),reservationId,bytes));
}catch(e){return mediaProblem(e);}}
export async function deleteMediaIntent(req:Request,rawId:string,reservationId:string):Promise<Response>{try{
  expectedNoQuery(req);const actor=await requireApexActor(req,true);
  const body=await readBoundedJson(req,128);
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length)throw new MediaDenied('MEDIA_INVALID');
  return send(await (await requireMediaWorkspace()).cancelIntent(actor,id(rawId),reservationId));
}catch(e){return mediaProblem(e);}}
export async function postMediaFinalize(req:Request,rawId:string,reservationId:string):Promise<Response>{try{
  expectedNoQuery(req);const actor=await requireApexActor(req,true);
  const body=await readBoundedJson(req,128);
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length)throw new MediaDenied('MEDIA_INVALID');
  return send(await (await requireMediaWorkspace()).finalize(actor,id(rawId),reservationId));
}catch(e){return mediaProblem(e);}}
export async function postImageApproval(req:Request,rawId:string,rawMediaId:string):Promise<Response>{try{
  expectedNoQuery(req);const actor=await requireApexActor(req,true);
  return send(await (await requireMediaWorkspace()).approveImage(actor,id(rawId),mid(rawMediaId),
    await readBoundedJson(req,2048)));
}catch(e){return mediaProblem(e);}}
export async function deleteOwnedMedia(req:Request,rawId:string,rawMediaId:string,privacy=false):Promise<Response>{try{
  expectedNoQuery(req);const actor=await requireApexActor(req,true);
  if(privacy){const body=await readBoundedJson(req,128);
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length)throw new MediaDenied('MEDIA_INVALID');}
  return send(await (await requireMediaWorkspace()).delete(actor,id(rawId),mid(rawMediaId),privacy));
}catch(e){return mediaProblem(e);}}
export async function getPrivateMediaBytes(req:Request,rawId:string,rawMediaId:string):Promise<Response>{try{
  const actor=await requireApexActor(req,false),search=new URL(req.url).searchParams;
  if([...search.keys()].some(x=>!['variant','download'].includes(x))||
    [...search.keys()].some(x=>search.getAll(x).length!==1))throw new MediaDenied('MEDIA_INVALID');
  const variant=search.get('variant')??'display';
  const download=search.get('download');if(download!==null&&download!=='1')throw new MediaDenied('MEDIA_INVALID');
  const file=await (await requireMediaWorkspace()).ownerBytes(actor,id(rawId),mid(rawMediaId),variant);
  return new Response(Buffer.from(file.bytes),{status:200,headers:{...safeMediaResponseHeaders(file.mime,download?'attachment':'inline'),
    'X-Request-Id':newRequestId()}});
}catch(e){return mediaProblem(e);}}
/** Public names derive from fresh slug/current release/policy; the ID alone is never a capability. */
export async function getReleasedMediaBytes(req:Request,slug:string,rawMediaId:string):Promise<Response>{try{
  if(req.method!=='GET')throw new MediaDenied('MEDIA_INVALID');
  const query=new URL(req.url).searchParams;
  if([...query.keys()].some(x=>!['variant','download'].includes(x))||
    [...query.keys()].some(x=>query.getAll(x).length!==1))throw new MediaDenied('MEDIA_INVALID');
  const variant=query.get('variant')??'display',download=query.get('download');
  if(download!==null&&download!=='1')throw new MediaDenied('MEDIA_INVALID');
  const env=loadServerEnvironment();const apex=new URL(env.APP_CANONICAL_ORIGIN).host;
  const host=req.headers.get('host')?.toLowerCase()??'';
  const form=host.endsWith(`.${apex}`)?'subdomain':'path';
  const resolved=await resolveServerPublicPage({slug,path:'/',form,
    host:req.headers.get('host'),forwardedHost:req.headers.get('x-forwarded-host'),
    forwardedProto:req.headers.get('x-forwarded-proto')});
  if(resolved.kind!=='allowed')throw new MediaDenied('MEDIA_NOT_FOUND');
  if(resolved.suppressedMediaIds.includes(rawMediaId)||
    mediaIdsForSuppressedItems(resolved.release,resolved.suppressedContentIds).has(rawMediaId))
    throw new MediaDenied('MEDIA_NOT_FOUND');
  const file=await (await requireMediaWorkspace()).publicBytes(resolved.portfolioId,mid(rawMediaId),
    resolved.release,variant);
  return new Response(Buffer.from(file.bytes),{status:200,headers:{
    ...safeMediaResponseHeaders(file.mime,download?'attachment':'inline',true),'X-Request-Id':newRequestId()}});
}catch(e){return mediaProblem(e);}}
