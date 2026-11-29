/** Issue 16: deterministic, release-only Gilden projection. No provider, network, DB or Next dependencies. */
import type {DraftRecord,ReleaseRecord,AIContextRecord} from '../persistence/models.ts';
import type {ContentDraftShape} from '../content/types.ts';
import {parseContentDraft,projectEligibleContent} from '../content/model.ts';

import type {GildenSettings,GildenTone,GildenPlacement,GildenTheme} from './settings.ts';
export type {GildenSettings,GildenTone,GildenPlacement,GildenTheme} from './settings.ts';
export interface GildenFaq {id:string;question:string;answer:string;approved:true;}
export interface GildenDocumentExcerpt {mediaId:string;text:string;approved:true;redactionReviewed:true;}
export interface GildenDraftApprovals {faqs:GildenFaq[];documents:GildenDocumentExcerpt[];articleIds:string[];}
export type KnowledgeSource=AIContextRecord['sources'][number];
export class GildenDenied extends Error {readonly code:'INVALID_INPUT'|'CONFLICT'|'FORBIDDEN'|'NOT_FOUND'|
  'NOT_READY'|'DISABLED'|'REVOKED'|'LIMIT_REACHED'|'UNAVAILABLE'|'PROVIDER_UNAVAILABLE'|'SESSION_REQUIRED';
  constructor(code:'INVALID_INPUT'|'CONFLICT'|'FORBIDDEN'|'NOT_FOUND'|
  'NOT_READY'|'DISABLED'|'REVOKED'|'LIMIT_REACHED'|'UNAVAILABLE'|'PROVIDER_UNAVAILABLE'|'SESSION_REQUIRED'){
  super(code);this.code=code;this.name='GildenDenied';}}
const plain=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
  (Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const keys=(v:Record<string,unknown>,allowed:string[])=>Object.keys(v).every(k=>allowed.includes(k));
const clean=(v:unknown,max:number,min=1):string=>{
  if(typeof v!=='string'||v.trim().length<min||v.length>max||/[\u0000-\u001f\u007f]/.test(v))throw new GildenDenied('INVALID_INPUT');
  return v.trim();
};
const token=(v:unknown):string=>{if(typeof v!=='string'||! /^[a-zA-Z0-9_-]{3,100}$/.test(v))
  throw new GildenDenied('INVALID_INPUT');return v;};
export const defaultGildenSettings:Readonly<GildenSettings>=Object.freeze({name:'Gilden',
  greeting:'Hello! I can help you explore this published portfolio.',tone:'friendly',
  placement:'bottom-right',theme:'navy',suggestedQuestions:[]});
export function parseGildenSettings(raw:unknown):GildenSettings{
  if(!plain(raw)||!keys(raw,['name','greeting','tone','placement','theme','suggestedQuestions']))
    throw new GildenDenied('INVALID_INPUT');
  const name=clean(raw.name,48),greeting=clean(raw.greeting,220);
  if(!['professional','friendly','concise'].includes(String(raw.tone))||
     !['bottom-right','bottom-left'].includes(String(raw.placement))||
     !['navy','light'].includes(String(raw.theme)))throw new GildenDenied('INVALID_INPUT');
  if(!Array.isArray(raw.suggestedQuestions)||raw.suggestedQuestions.length>4)throw new GildenDenied('INVALID_INPUT');
  const suggestedQuestions=raw.suggestedQuestions.map(q=>clean(q,120));
  if(new Set(suggestedQuestions).size!==suggestedQuestions.length)throw new GildenDenied('INVALID_INPUT');
  return {name,greeting,tone:raw.tone as GildenTone,placement:raw.placement as GildenPlacement,
    theme:raw.theme as GildenTheme,suggestedQuestions};
}
function noSensitiveText(text:string):boolean{
  return !/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(text)&&!/(?:\+?\d[\d ().-]{8,}\d)/.test(text);
}
export function parseGildenDraftApprovals(raw:unknown):GildenDraftApprovals{
  if(raw===undefined)return {faqs:[],documents:[],articleIds:[]};
  // Older drafts stored opaque, nonpublic AI placeholders. They are NEVER treated as
  // approval. Ignore them safely for backwards compatibility and preserve old publishing.
  if(plain(raw)&&!Object.keys(raw).some(k=>['faqs','documents','articleIds'].includes(k)))
    return {faqs:[],documents:[],articleIds:[]};
  if(!plain(raw)||!keys(raw,['faqs','documents','articleIds']))throw new GildenDenied('INVALID_INPUT');
  if(!Array.isArray(raw.faqs??[])||(raw.faqs as unknown[]).length>6||
     !Array.isArray(raw.documents??[])||(raw.documents as unknown[]).length>2||
     !Array.isArray(raw.articleIds??[])||(raw.articleIds as unknown[]).length>12)
    throw new GildenDenied('INVALID_INPUT');
  const faqs=((raw.faqs??[]) as unknown[]).map((x:unknown)=>{
    if(!plain(x)||!keys(x,['id','question','answer','approved'])||x.approved!==true)
      throw new GildenDenied('INVALID_INPUT');
    const id=token(x.id),question=clean(x.question,180),answer=clean(x.answer,700);
    if(!noSensitiveText(answer))throw new GildenDenied('INVALID_INPUT');
    return {id,question,answer,approved:true as const};
  });
  const documents=((raw.documents??[]) as unknown[]).map((x:unknown)=>{
    if(!plain(x)||!keys(x,['mediaId','text','approved','redactionReviewed'])||x.approved!==true||
      x.redactionReviewed!==true)throw new GildenDenied('INVALID_INPUT');
    const mediaId=token(x.mediaId),text=clean(x.text,1000);
    if(!noSensitiveText(text))throw new GildenDenied('INVALID_INPUT');
    return {mediaId,text,approved:true as const,redactionReviewed:true as const};
  });
  const articleIds=((raw.articleIds??[]) as unknown[]).map(token);
  for(const a of [faqs.map(f=>f.id),documents.map(d=>d.mediaId),articleIds])
    if(new Set(a).size!==a.length)throw new GildenDenied('INVALID_INPUT');
  return {faqs,documents,articleIds};
}
function knowledgeText(raw:unknown):string{
  if(typeof raw!=='string'||!raw.trim()||raw.length>1000||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(raw))
    throw new GildenDenied('INVALID_INPUT');
  return raw.trim();
}
function fragment(v:unknown,max=460):string|null{
  if(typeof v==='string'&&v.trim()&&v.length<=max&&!/[\u0000-\u0008\u000b\u000e-\u001f\u007f]/.test(v))
    return v.trim();
  if(typeof v==='number'&&Number.isFinite(v))return String(v);
  if(typeof v==='boolean')return String(v);
  return null;
}
/** Sections and each individual field require affirmative AI approval in the DRAFT.
 * The candidate text must also agree with the release's already-public sanitized projection.
 * Unapproved fields (including newly added nested fields) are never considered. */
export function compileGildenSources(source:ContentDraftShape,visible:ContentDraftShape,
  approval:GildenDraftApprovals,selectedArticles:readonly {contentId:string;title:string;excerpt:string;visible:boolean}[],
  publishedMediaIds:ReadonlySet<string>,routes:readonly string[]):KnowledgeSource[]{
  const approvedMedia=new Set(publishedMediaIds),result:KnowledgeSource[]=[];
  const push=(s:KnowledgeSource)=>{if(result.length<32&&s.approvedText.length<=1000)result.push(s);};
  const publicHero=visible.sections.find(s=>s.type==='hero');
  const draftHero=source.sections.find(s=>s.type==='hero'&&s.visible&&s.aiSectionApproved);
  if(publicHero&&draftHero){
    const profile=projectEligibleContent(source,[{sectionId:draftHero.sectionId,binding:{source:'profile'}}],'ai',approvedMedia)
      .items.find(i=>i.source==='profile');
    const introduction=fragment(profile?.fields.introduction,800);
    if(introduction&&introduction===visible.profile.introduction&&introduction.length>=20)
      push({sourceId:'hero:introduction',kind:'profile',approvedText:introduction,citationTarget:'/',sourceVersion:1});
  }
  for(const def of source.collectionDefinitions){
    const section=source.sections.find(s=>s.sectionId===def.sectionId)||
      source.sections.find(s=>s.type===def.kind);
    const publicSection=visible.sections.find(s=>s.sectionId===section?.sectionId);
    if(!section||!publicSection||!section.visible||!section.aiSectionApproved)continue;
    const selected=projectEligibleContent(source,[{sectionId:section.sectionId,
      binding:{source:'collection',collectionId:def.collectionId}}],'ai',approvedMedia);
    const visibleItems=visible.contentCollections.find(c=>c.collectionId===def.collectionId)?.items??[];
    for(const candidate of selected.items){
      if(candidate.source!=='collectionItem')continue;
      const item=visibleItems.find(i=>i.contentId===candidate.sourceId);
      if(!item)continue;
      const route=def.kind==='projects'&&item.slug&&routes.includes(`/projects/${item.slug}`)?
        `/projects/${item.slug}`:`/#${publicSection.publicAnchor}`;
      for(const [fieldId,value] of Object.entries(candidate.fields)){
        const published=fragment(item.fields[fieldId],500),approved=fragment(value,500);
        // No recursive object flattening: nested data is denied unless it gains its own
        // recursively verified explicit field path in a future compiler version.
        if(!published||!approved||published!==approved)continue;
        push({sourceId:`item:${item.contentId}:${fieldId}`,kind:'content_item',contentId:item.contentId,
          approvedText:published,citationTarget:route,sourceVersion:1});
      }
    }
  }
  if(source.sections.some(s=>s.type==='blog'&&s.visible&&s.aiSectionApproved)&&
     visible.sections.some(s=>s.type==='blog')){
    for(const article of selectedArticles)if(article.visible&&approval.articleIds.includes(article.contentId)){
      const text=fragment(`${article.title}. ${article.excerpt}`,700);
      if(text)push({sourceId:`article:${article.contentId}`,kind:'section',contentId:article.contentId,
        approvedText:text,citationTarget:'/#gi-blog-title',sourceVersion:1});
    }
  }
  for(const faq of approval.faqs){
    push({sourceId:`faq:${faq.id}`,kind:'faq',approvedText:`${faq.question}\n${faq.answer}`,
      citationTarget:'/#gilden-faq',sourceVersion:1});
  }
  // A verified public PDF scanning and redaction pipeline has not yet been approved.
  // No PDF excerpt is promoted from a raw owner annotation or staged media.
  return result;
}
export function parseReleaseGildenSources(release:ReleaseRecord):KnowledgeSource[]{
  const raw=release.payload.gildenSources;
  if(!Array.isArray(raw)||raw.length>32)return [];
  const valid:KnowledgeSource[]=[];
  for(const row of raw){
    if(!plain(row)||!keys(row,['sourceId','kind','approvedText','citationTarget','sourceVersion','contentId']))return [];
    try{
      const sourceId=clean(row.sourceId,160),approvedText=knowledgeText(row.approvedText),
        citationTarget=clean(row.citationTarget,300);
      if(!/^\/(?:|projects\/[a-z0-9-]{3,30}|#[a-zA-Z0-9_-]{2,80})$/.test(citationTarget)||
        (citationTarget.startsWith('/projects/')&&!release.manifest.enabledRoutes.includes(citationTarget))||
        !['profile','section','content_item','approved_document','faq'].includes(String(row.kind))||row.sourceVersion!==1)
        return [];
      valid.push({sourceId,kind:row.kind as KnowledgeSource['kind'],approvedText,citationTarget,
        sourceVersion:1,...(typeof row.contentId==='string'?{contentId:clean(row.contentId,160)}:{})});
    }catch{return [];}
  }
  if(new Set(valid.map(s=>s.sourceId)).size!==valid.length)return [];
  // The stored release checksum covers every byte of the candidate list.
  return valid;
}
export function validCitationSources(sourceIds:unknown,sources:readonly KnowledgeSource[],slug:string,
  suppressedIds:readonly string[]=[],suppressedRoutes:readonly string[]=[]){
  if(!Array.isArray(sourceIds)||sourceIds.length>6)return [];
  const byId=new Map(sources.filter(s=>!s.contentId||!suppressedIds.includes(s.contentId))
    .filter(s=>!suppressedRoutes.includes(s.citationTarget.split('#')[0]||'/')).map(s=>[s.sourceId,s]));
  const found=new Set<string>();return sourceIds.flatMap(value=>{
    if(typeof value!=='string'||found.has(value))return [];
    const source=byId.get(value);if(!source)return [];
    found.add(value);return [{sourceId:source.sourceId,label:source.kind==='content_item'?'Project / published content':
      source.kind==='faq'?'Published FAQ':source.kind==='profile'?'Portfolio introduction':'Published section',
      url:`/${slug}${source.citationTarget==='/'?'':source.citationTarget}`}];
  });
}
export function parseVisitorQuestion(raw:unknown):{message:string;conversation:{role:'user'|'assistant';content:string}[]}{
  if(!plain(raw)||!keys(raw,['message','conversation']))throw new GildenDenied('INVALID_INPUT');
  const message=clean(raw.message,500);
  if(!Array.isArray(raw.conversation??[])||(raw.conversation as unknown[]).length>4)throw new GildenDenied('INVALID_INPUT');
  let total=message.length;
  const conversation=((raw.conversation??[]) as unknown[]).map((x:unknown)=>{
    if(!plain(x)||!keys(x,['role','content'])||!['user','assistant'].includes(String(x.role)))
      throw new GildenDenied('INVALID_INPUT');
    const content=clean(x.content,300);total+=content.length;
    return {role:x.role as 'user'|'assistant',content};
  });
  if(total>1400)throw new GildenDenied('INVALID_INPUT');return {message,conversation};
}
