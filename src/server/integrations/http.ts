/** Every integration command is an authenticated, same-origin, tenant-scoped server operation.
 * Remote errors never echo upstream URLs, response bodies, headers, credentials or DNS details. */
import {requireApexActor} from '../identity/http.ts';
import {requireFeedWorkspace} from '../../bootstrap/identity-runtime.ts';
import {parsePortfolioId} from '../../shared/domain/identifiers.ts';
import {readBoundedJson} from '../http/ingress.ts';
import {IntegrationDenied} from '../../domain/integrations/feed.ts';
import {requiredIfMatch,parseMutationToken} from '../content/http.ts';
import {newRequestId} from '../security/crypto.ts';
import {ContentDenied} from '../../domain/content/errors.ts';
const headers=(requestId:string)=>({'Content-Type':'application/json; charset=utf-8',
  'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow','X-Request-Id':requestId,'Vary':'Origin, Host, Cookie'});
const respond=(data:unknown,status=200,revision?:number)=>{
  const requestId=newRequestId();return new Response(JSON.stringify(data),{status,headers:{...headers(requestId),
    ...(revision===undefined?{}:{ETag:`"feed-${revision}"`})}});
};
function failed(e:unknown):Response{
  const requestId=newRequestId();let status=503,code='INTEGRATION_UNAVAILABLE';
  if(e instanceof IntegrationDenied){code=e.code;
    status=e.code==='INVALID_INPUT'?422:e.code==='CONFLICT'||e.code==='SYNC_BUSY'?409:
      e.code==='NOT_FOUND'?404:e.code==='SYNC_THROTTLED'?429:
      e.code==='REMOTE_UNAVAILABLE'?502:503;
  }else if(e instanceof ContentDenied){code='ACCESS_DENIED';status=e.code==='CONTENT_NOT_FOUND'?404:
    e.code==='CONTENT_NOT_AUTHORIZED'?403:e.code==='CONTENT_CONFLICT'?409:503;
  }else if(e&&typeof e==='object'&&'httpStatus' in e&&typeof e.httpStatus==='number'){
    code='REQUEST_DENIED';status=e.httpStatus;
  }else if(e&&typeof e==='object'&&'code' in e){const c=e.code;
    if(c==='NOT_AUTHENTICATED'){code='ACCESS_DENIED';status=401;}
    else if(c==='NOT_AUTHORIZED'){code='ACCESS_DENIED';status=403;}
  }
  return new Response(JSON.stringify({type:'https://aaroophan.dev/problems/external-metadata',
    title:status===429?'Please retry later':status===422?'Invalid external metadata':
      status===409?'The feed state changed':status===401?'Sign-in required':
      'External integration unavailable',status,code,requestId,
    detail:'The operation could not be completed. Existing published content was not changed.'}),
    {status,headers:{...headers(requestId),'Content-Type':'application/problem+json'}});
}
function id(v:string){try{return parsePortfolioId(v);}catch{throw new IntegrationDenied('NOT_FOUND');}}
function noQuery(req:Request){if(new URL(req.url).search)throw new IntegrationDenied();}
async function guard(req:Request,mutation:boolean,fn:(actor:Awaited<ReturnType<typeof requireApexActor>>)=>Promise<Response>){
  try{noQuery(req);return await fn(await requireApexActor(req,mutation));}catch(e){return failed(e);}
}
function feedIfMatch(req:Request):number{
  const token=req.headers.get('if-match');if(!token||!/^"feed-(?:0|[1-9]\d{0,9})"$/.test(token))
    throw new IntegrationDenied();return Number(token.slice(6,-1));
}
const bodyShape=(v:unknown,keys:string[])=>{
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))throw new IntegrationDenied();
  return v as Record<string,unknown>;
};
export async function getFeeds(req:Request,raw:string){return guard(req,false,async actor=>{
  const summary=await (await requireFeedWorkspace()).get(actor,id(raw));return respond(summary,200,summary.revision);
});}
export async function putFeeds(req:Request,raw:string){return guard(req,true,async actor=>{
  const revision=feedIfMatch(req),body=bodyShape(await readBoundedJson(req,4096),['source']);
  const summary=await (await requireFeedWorkspace()).configure(actor,id(raw),body.source,revision);
  return respond(summary,200,summary.revision);
});}
export async function postSync(req:Request,raw:string){return guard(req,true,async actor=>{
  const body=bodyShape(await readBoundedJson(req,128),['mode']);
  if(body.mode!=='refresh')throw new IntegrationDenied();
  const result=await (await requireFeedWorkspace()).sync(actor,id(raw));
  return respond(result);
});}
export async function putReviewedArticles(req:Request,raw:string){return guard(req,true,async actor=>{
  const revision=requiredIfMatch(req),clientMutationId=parseMutationToken(req);
  const body=bodyShape(await readBoundedJson(req,28_000),['articles']);
  const result=await (await requireFeedWorkspace()).review(actor,id(raw),body.articles,revision,clientMutationId);
  if(result.kind==='conflict')throw new IntegrationDenied('CONFLICT');
  return respond({status:result.kind,revision:result.draft.revision,articles:result.draft.externalArticles??[]});
});}
export async function putGithubSelections(req:Request,raw:string){return guard(req,true,async actor=>{
  const revision=requiredIfMatch(req),clientMutationId=parseMutationToken(req);
  const body=bodyShape(await readBoundedJson(req,2048),['repoKeys']);
  const saved=await (await requireFeedWorkspace()).selectGithub(actor,id(raw),body.repoKeys,revision,clientMutationId);
  if(saved.kind==='conflict')throw new IntegrationDenied('CONFLICT');
  return respond({status:saved.kind,revision:saved.draft.revision,
    selected:saved.draft.githubPublicPreviews??[]});
});}
export async function postGithubPreview(req:Request,raw:string){return guard(req,true,async actor=>{
  const body=bodyShape(await readBoundedJson(req,4096),['repoUrl']);
  return respond(await (await requireFeedWorkspace()).github(actor,id(raw),body.repoUrl));
});}
export const optionsDenied=()=>new Response(null,{status:403,headers:{'Cache-Control':'private, no-store','Vary':'Origin'}});
