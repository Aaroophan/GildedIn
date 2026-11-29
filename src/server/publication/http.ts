/** Protected publication HTTP adapter. No public or tenant-subdomain draft access. */
import {requireApexActor} from '../identity/http.ts';
import {readBoundedJson} from '../http/ingress.ts';
import {requirePublicationWorkspace} from '../../bootstrap/identity-runtime.ts';
import {parsePortfolioId,parseReleaseId,parseOperationId} from '../../shared/domain/identifiers.ts';
import {PublicationDenied} from '../../domain/publishing/errors.ts';
import {newRequestId} from '../security/crypto.ts';

const privateHeaders=()=>({'Cache-Control':'private, no-store, max-age=0',
  'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow, noarchive','Vary':'Cookie, Host, Origin',
  'X-Request-Id':newRequestId()});
const respond=(value:unknown,status=200,revision?:number)=>new Response(JSON.stringify(value),{status,
  headers:{...privateHeaders(),...(revision===undefined?{}:{ETag:`"rev-${revision}"`})}});
const error=(e:unknown)=>{
  let status=503,code='PUBLISH_UNAVAILABLE',issues:unknown[]=[];
  if(e instanceof PublicationDenied){code=e.code;issues=[...e.issues];
    status=['PUBLISH_INVALID','PUBLISH_VALIDATION'].includes(code)?422:
      code==='PUBLISH_NOT_FOUND'?404:code==='PUBLISH_FORBIDDEN'?403:
      ['PUBLISH_REVISION_CONFLICT','PUBLISH_CONFLICT','IDEMPOTENCY_KEY_REUSED','PUBLISH_NO_CHANGE','PUBLISH_BUSY'].includes(code)?409:
      code==='PUBLISH_RATE_LIMIT'?429:code==='PUBLISH_MEDIA_UNAVAILABLE'?422:503;
  }else if(e&&typeof e==='object'&&'httpStatus' in e&&typeof e.httpStatus==='number'){
    status=e.httpStatus;code='REQUEST_DENIED';
  }else if(e&&typeof e==='object'&&'code' in e&&typeof e.code==='string'){
    if(e.code==='NOT_AUTHENTICATED'){status=401;code='ACCESS_DENIED';}
    else if(['NOT_AUTHORIZED','REAUTHENTICATION_REQUIRED'].includes(e.code)){status=403;code='ACCESS_DENIED';}
  }
  return new Response(JSON.stringify({type:'https://aaroophan.dev/problems/publication',
    title:status===422?'Publish validation failed':status===409?'Publication conflict':
      status===404?'Resource not found':status===403?'Access denied':'Publication unavailable',
    status,code,detail:'The requested publication operation could not be completed.',
    requestId:newRequestId(),issues}),{status,
    headers:{...privateHeaders(),'Content-Type':'application/problem+json'}});
};
function portfolioId(raw:string){try{return parsePortfolioId(raw);}catch{throw new PublicationDenied('PUBLISH_NOT_FOUND');}}
function operationId(raw:string){try{return parseOperationId(raw);}catch{throw new PublicationDenied('PUBLISH_NOT_FOUND');}}
function releaseId(raw:string){try{return parseReleaseId(raw);}catch{throw new PublicationDenied('PUBLISH_NOT_FOUND');}}
function expectedRevision(req:Request){const match=/^"rev-(0|[1-9][0-9]{0,9})"$/.exec(req.headers.get('if-match')??'');
  if(!match)throw new PublicationDenied('PUBLISH_INVALID');return Number(match[1]);}
async function body(req:Request,keys:string[]):Promise<Record<string,unknown>>{
  const b=await readBoundedJson(req,1024);
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.getPrototypeOf(b)!==Object.prototype||
    Object.keys(b).length!==keys.length||Object.keys(b).some(k=>!keys.includes(k)))
    throw new PublicationDenied('PUBLISH_INVALID');
  return b as Record<string,unknown>;
}
const noQuery=(req:Request)=>{if(new URL(req.url).search)throw new PublicationDenied('PUBLISH_INVALID');};
export const optionsDenied=()=>new Response(null,{status:403,headers:{'Cache-Control':'no-store','Vary':'Origin'}});
export async function preflight(req:Request,rawId:string){
  try{const actor=await requireApexActor(req,true);noQuery(req);
    await body(req,[]);
    const report=await (await requirePublicationWorkspace()).preflight(actor,portfolioId(rawId));
    return respond(report,report.valid?200:422,report.revision);
  }catch(e){return error(e);}
}
export async function publish(req:Request,rawId:string){
  try{const actor=await requireApexActor(req,true);noQuery(req);
    const b=await body(req,['draftRevision']),revision=expectedRevision(req);
    if(b.draftRevision!==revision)throw new PublicationDenied('PUBLISH_INVALID');
    const key=req.headers.get('idempotency-key')??'';
    const result=await (await requirePublicationWorkspace()).publish(actor,portfolioId(rawId),revision,key);
    return respond(result,result.publicationState==='completed'?200:202,revision);
  }catch(e){return error(e);}
}
export async function getStatus(req:Request,rawId:string,rawOp:string){
  try{const actor=await requireApexActor(req,false);noQuery(req);
    const result=await (await requirePublicationWorkspace()).status(actor,portfolioId(rawId),operationId(rawOp));
    return respond(result,200,result.draftRevision);
  }catch(e){return error(e);}
}
export async function recheck(req:Request,rawId:string,rawOp:string){
  try{const actor=await requireApexActor(req,true);noQuery(req);await body(req,[]);
    const result=await (await requirePublicationWorkspace()).reconcile(actor,portfolioId(rawId),operationId(rawOp));
    return respond(result,result.publicationState==='completed'?200:202,result.draftRevision);
  }catch(e){return error(e);}
}
export async function getReleases(req:Request,rawId:string){
  try{const actor=await requireApexActor(req,false);noQuery(req);
    const items=await (await requirePublicationWorkspace()).releases(actor,portfolioId(rawId));
    return respond({releases:items});
  }catch(e){return error(e);}
}
export async function getRelease(req:Request,rawId:string,rawRelease:string){
  try{const actor=await requireApexActor(req,false);noQuery(req);
    const release=await (await requirePublicationWorkspace()).release(actor,portfolioId(rawId),releaseId(rawRelease));
    const media=release.mediaRefs;
    return respond({releaseId:release.releaseId,sequence:release.sequence,createdAt:release.createdAt,
      createdFromDraftRevision:release.createdFromDraftRevision,manifest:release.manifest,
      canonicalPayloadBytes:release.canonicalPayloadBytes,mediaRefs:media,
      // Historic content is never served from a public route; this remains a protected owner projection.
      plan:release.payload.composition,profile:release.payload.profile});
  }catch(e){return error(e);}
}
export async function restore(req:Request,rawId:string,rawRelease:string){
  try{const actor=await requireApexActor(req,true);noQuery(req);
    const b=await body(req,['confirmation']),revision=expectedRevision(req);
    const token=req.headers.get('x-client-mutation-id')??'';
    const result=await (await requirePublicationWorkspace()).restore(actor,portfolioId(rawId),
      releaseId(rawRelease),revision,token,String(b.confirmation));
    return respond(result,result.status==='restored'?201:200,result.revision);
  }catch(e){return error(e);}
}
