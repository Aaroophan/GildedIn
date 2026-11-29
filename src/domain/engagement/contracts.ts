/** Issue 17: framework-free public-contact, telemetry and directory input contracts.
 * No visitor identity, chat payload, IP address or arbitrary Mongo query is accepted. */
import {parseCanonicalSlug} from '../../shared/domain/validation.ts';

export const CONTACT_CONSENT_VERSION='gildedin-contact-v1';
export const CONTACT_RETENTION_MS=30*24*60*60*1000;
export const CONTACT_MAX_ACTIVE=100;
export const PUBLIC_STATS_THRESHOLD=20;
export type PublicStatistic='page_view'|'project_click'|'outbound_click';
export const PUBLIC_STATISTIC_KEYS:readonly PublicStatistic[]=['page_view','project_click','outbound_click'];
export class EngagementDenied extends Error {
  readonly code:'INVALID_INPUT'|'NOT_FOUND'|'NOT_AUTHORIZED'|'CONFLICT'|
    'THROTTLED'|'CAPACITY'|'UNAVAILABLE'|'CONSENT_REQUIRED';
  constructor(code:EngagementDenied['code']){
    super(code);this.name='EngagementDenied';this.code=code;
  }
}
const fail=():never=>{throw new EngagementDenied('INVALID_INPUT');};
function object(value:unknown,allowed:readonly string[]):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype) return fail();
  const o=value as Record<string,unknown>;
  if(Object.keys(o).some(k=>!allowed.includes(k)))return fail();
  return o;
}
function plain(value:unknown,max:number,min=0,multiline=false):string{
  if(typeof value!=='string'||value.length>max)return fail();
  const text=value.trim();
  if(text.length<min||(multiline?/[\u0000-\u0009\u000b-\u001f\u007f<>]/u:/[\u0000-\u001f\u007f<>]/u).test(text))return fail();
  return text;
}
export interface ContactSubmission {name:string;email:string;message:string;subject?:string;
  organization?:string;consentAcknowledged:true;}
export function parseContactSubmission(raw:unknown):ContactSubmission{
  const v=object(raw,['name','email','message','subject','organization','consentAcknowledged']);
  if(v.consentAcknowledged!==true)throw new EngagementDenied('CONSENT_REQUIRED');
  const name=plain(v.name,120,2),email=plain(v.email,254,5).toLowerCase(),message=plain(v.message,4000,5,true);
  if(email.includes('..')||!(/^[^\s@,;]+@[^\s@,;]+\.[a-zA-Z]{2,}$/u.test(email))||
    /[\r\n\\]/u.test(email))return fail();
  const subject=v.subject===undefined?undefined:plain(v.subject,160),
    organization=v.organization===undefined?undefined:plain(v.organization,120);
  return {name,email,message,consentAcknowledged:true,
    ...(subject?{subject}:{}),...(organization?{organization}:{})};
}
export type InteractionEvent={event:'page_view';releaseId?:string}|
  {event:'project_open';target:{kind:'project';contentId:string};releaseId?:string}|
  {event:'outbound_link_click';target:{kind:'link';url:string};releaseId?:string};
export function parseInteraction(raw:unknown):InteractionEvent{
  const obj=object(raw,['event','target','releaseId']);
  const releaseId=obj.releaseId===undefined?undefined:plain(obj.releaseId,80,1);
  if(releaseId!==undefined&&!/^[0-9a-f-]{36}$/i.test(releaseId))return fail();
  if(obj.event==='page_view'){
    if(obj.target!==undefined)return fail();return {event:'page_view',...(releaseId?{releaseId}:{})};
  }
  if(obj.event==='project_open'){
    const target=object(obj.target,['kind','contentId']);
    if(target.kind!=='project'||typeof target.contentId!=='string'||
      !/^[0-9a-f-]{36}$/i.test(target.contentId))return fail();
    return {event:'project_open',target:{kind:'project',contentId:target.contentId},
      ...(releaseId?{releaseId}:{})};
  }
  if(obj.event==='outbound_link_click'){
    const target=object(obj.target,['kind','url']);
    if(target.kind!=='link'||typeof target.url!=='string'||target.url.length>2048)return fail();
    let url:URL;try{url=new URL(target.url);}catch{return fail();}
    if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||
      /(^localhost$|\.(?:local|internal|test|localhost)$|^\d+\.\d+\.\d+\.\d+$|:)/i.test(url.hostname))return fail();
    return {event:'outbound_link_click',target:{kind:'link',url:url.href},
      ...(releaseId?{releaseId}:{})};
  }
  return fail();
}
export interface DirectoryQuery {query:string;tag:string;cursor:string|null;limit:number;}
export function parseDirectoryQuery(url:URL):DirectoryQuery{
  if(url.search.length>300)return fail();
  let invalidKey=false;url.searchParams.forEach((_value,key)=>{
    if(!['query','tag','cursor','limit'].includes(key)||url.searchParams.getAll(key).length!==1)invalidKey=true;
  });if(invalidKey)return fail();
  const query=plain(url.searchParams.get('query')??'',60).toLowerCase();
  const tag=plain(url.searchParams.get('tag')??'',40).toLowerCase();
  if(!/^[\p{L}\p{N}\s.'-]*$/u.test(query)||!(/^[a-z0-9 -]*$/u.test(tag)))return fail();
  const cursorRaw=url.searchParams.get('cursor');let cursor:string|null=null;
  if(cursorRaw!==null){try{cursor=parseCanonicalSlug(cursorRaw);}catch{return fail();}}
  const limitRaw=url.searchParams.get('limit')??'12';
  if(!/^(?:[1-9]|1[0-2])$/.test(limitRaw))return fail();
  return {query,tag,cursor,limit:Number(limitRaw)};
}
export function parsePublicMetrics(raw:unknown):PublicStatistic[]{
  if(!Array.isArray(raw)||raw.length>PUBLIC_STATISTIC_KEYS.length||
    raw.some(k=>!PUBLIC_STATISTIC_KEYS.includes(k as PublicStatistic))||new Set(raw).size!==raw.length)return fail();
  return [...raw].sort() as PublicStatistic[];
}
/** Protect tiny-traffic owners from public inference: no public count below threshold. */
export function publicMetricProjection(approved:readonly PublicStatistic[],totals:Record<string,number>):Record<string,number>{
  const result:Record<string,number>={};
  for(const metric of approved)if(PUBLIC_STATISTIC_KEYS.includes(metric)&&
    Number.isSafeInteger(totals[metric])&&totals[metric]>=PUBLIC_STATS_THRESHOLD)result[metric]=totals[metric];
  return result;
}
