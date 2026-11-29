/** Owner-only Gilden configuration and immutable-knowledge preview. No visitor transcript data. */
import {requireApexActor} from '../identity/http.ts';
import {requireGildenWorkspace,requireGildenRuntime} from '../../bootstrap/identity-runtime.ts';
import {parsePortfolioId} from '../../shared/domain/identifiers.ts';
import {GildenDenied} from '../../domain/gilden/knowledge.ts';
import {ContentDenied} from '../../domain/content/errors.ts';
import {readBoundedJson} from '../http/ingress.ts';
import {requiredIfMatch,parseMutationToken} from '../content/http.ts';
import {randomUUID} from 'node:crypto';
import {loadServerEnvironment} from '../config/server.ts';
const headers={'Cache-Control':'private, no-store, max-age=0','Content-Type':'application/json; charset=utf-8',
  'X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff','Vary':'Cookie, Host, Origin'};
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers});
function failed(e:unknown){let status=503,code='GILDEN_UNAVAILABLE';
  if(e instanceof GildenDenied){code=`GILDEN_${e.code}`;status=e.code==='INVALID_INPUT'?422:
    e.code==='CONFLICT'?409:e.code==='NOT_FOUND'?404:e.code==='FORBIDDEN'?403:
    e.code==='NOT_READY'?422:503;}
  else if(e instanceof ContentDenied){code=e.code;status=e.code==='CONTENT_CONFLICT'?409:
    e.code==='CONTENT_INVALID'?422:e.code==='CONTENT_NOT_FOUND'?404:
    e.code==='CONTENT_NOT_AUTHORIZED'?403:503;}
  else if(e&&typeof e==='object'&&'httpStatus' in e&&typeof e.httpStatus==='number')
    {code='REQUEST_DENIED';status=e.httpStatus;}
  else if(e&&typeof e==='object'&&'code' in e){
    if(e.code==='NOT_AUTHENTICATED'){code='ACCESS_DENIED';status=401;}
    if(e.code==='NOT_AUTHORIZED'){code='ACCESS_DENIED';status=403;}}
  return json({type:'https://aaroophan.dev/problems/gilden',title:status===409?'Revision conflict':
    status===422?'Knowledge or settings cannot be approved':'Gilden unavailable',status,code,
    requestId:randomUUID(),detail:'The operation was not accepted. Published portfolio content was not changed.'},status);
}
function id(raw:string){try{return parsePortfolioId(raw);}catch{throw new GildenDenied('NOT_FOUND');}}
const noQuery=(req:Request)=>{if(new URL(req.url).search)throw new GildenDenied('INVALID_INPUT');};
const object=(raw:unknown,allowed:string[])=>{
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!allowed.includes(k)))
    throw new GildenDenied('INVALID_INPUT');return raw as Record<string,unknown>;
};
function policyVersion(req:Request):number{
  const m=/^"policy-(0|[1-9]\d{0,9})"$/.exec(req.headers.get('if-match')??'');
  if(!m)throw new GildenDenied('INVALID_INPUT');return Number(m[1]);
}
async function guard(req:Request,mutation:boolean,
  fn:(actor:Awaited<ReturnType<typeof requireApexActor>>)=>Promise<Response>){
  try{noQuery(req);const actor=await requireApexActor(req,mutation);return await fn(actor);}
  catch(e){return failed(e);}
}
export async function getGilden(req:Request,raw:string){return guard(req,false,async actor=>{
  const summary=await (await requireGildenWorkspace()).ownerStatus(actor,id(raw));
  let usage:null|{monthlyUsed:number;monthlyLimit:number}=null;
  try{const live=await requireGildenRuntime();const counts=await live.quota.summary(raw,new Date());
    if(counts)usage={...counts,monthlyLimit:loadServerEnvironment().AI_PORTFOLIO_MONTHLY_LIMIT};}catch{}
  return json({...summary,usage});
});}
export async function putGilden(req:Request,raw:string){return guard(req,true,async actor=>{
  const expected=policyVersion(req),data=object(await readBoundedJson(req,3072),
    ['enabled','agreement','settings','denySourceId']);
  const saved=await (await requireGildenWorkspace()).configure(actor,id(raw),data,expected);
  return json(saved);
});}
export async function putGildenDraft(req:Request,raw:string){return guard(req,true,async actor=>{
  const revision=requiredIfMatch(req),mutationId=parseMutationToken(req);
  const data=object(await readBoundedJson(req,16000),
    ['sectionIds','items','faqs','documents','articleIds']);
  const saved=await (await requireGildenWorkspace()).draftApproval(actor,id(raw),data,revision,mutationId);
  return json(saved);
});}
export async function postGildenRebuild(req:Request,raw:string){return guard(req,true,async actor=>{
  const payload=object(await readBoundedJson(req,128),[]);void payload;
  const result=await (await requireGildenWorkspace()).rebuild(actor,id(raw));
  return json(result);
});}
export const optionsDenied=()=>new Response(null,{status:403,headers:{'Cache-Control':'private, no-store','Vary':'Origin'}});

/** Canonical source-06 /ai-settings API; older /gilden routes remain compatibility
 * aliases for the current owner UI and draft-approval editor. */
export async function getAiSettings(req:Request,raw:string){return guard(req,false,async actor=>{
  const state=await (await requireGildenWorkspace()).ownerStatus(actor,id(raw));
  return json({...state,displayName:state.settings.name,greeting:state.settings.greeting,
    tonePreset:state.settings.tone,positionPreset:state.settings.placement,
    suggestedQuestions:state.settings.suggestedQuestions,
    context:{status:state.knowledgeStatus,releaseId:state.activeReleaseId,
      approvalPolicyVersion:state.approvalPolicyVersion}});
});}
export async function putAiSettings(req:Request,raw:string){return guard(req,true,async actor=>{
  const expected=policyVersion(req),data=object(await readBoundedJson(req,3072),
    ['enabled','agreement','settings']);
  const saved=await (await requireGildenWorkspace()).configureByPolicyVersion(actor,id(raw),data,expected);
  return json({...saved,approvalPolicyVersion:expected+1});
});}
export async function postAiRevoke(req:Request,raw:string){return guard(req,true,async actor=>{
  const body=object(await readBoundedJson(req,4096),
    ['expectedPolicyVersion','disableAssistant','denyFieldIds','denySourceIds']);
  const result=await (await requireGildenWorkspace()).revoke(actor,id(raw),body);
  return json(result);
});}
export async function getAiKnowledgePreview(req:Request,raw:string){return guard(req,false,async actor=>{
  const state=await (await requireGildenWorkspace()).ownerStatus(actor,id(raw));
  return json({portfolioId:state.portfolioId,releaseId:state.activeReleaseId,
    approvalPolicyVersion:state.approvalPolicyVersion,status:state.knowledgeStatus,
    sources:state.releasedSources.map(s=>({sourceId:s.sourceId,kind:s.kind,
      approvedText:s.approvedText,citationTarget:s.citationTarget})),
    estimatedUtf8Bytes:Buffer.byteLength(JSON.stringify(state.releasedSources)),
    excludedCategories:['private_draft','hidden_section','unapproved_field','unverified_pdf',
      'account_data','contact_inbox','visitor_chat']});
});}
export async function getAiUsage(req:Request,raw:string){return guard(req,false,async actor=>{
  const state=await (await requireGildenWorkspace()).ownerStatus(actor,id(raw));
  let usage:null|{monthlyUsed:number;monthlyLimit:number}=null;
  try{const live=await requireGildenRuntime();const counts=await live.quota.summary(raw,new Date());
    if(counts)usage={...counts,monthlyLimit:loadServerEnvironment().AI_PORTFOLIO_MONTHLY_LIMIT};}catch{}
  return json({portfolioId:state.portfolioId,enabled:state.enabled,
    knowledgeStatus:state.knowledgeStatus,available:state.enabled&&state.knowledgeStatus==='ready'&&!!usage,
    monthlyMessagesServed:usage?.monthlyUsed??null,monthlyLimit:usage?.monthlyLimit??null,
    errorsUnavailable:true}); // No unverified failure-count storage is fabricated.
});}
