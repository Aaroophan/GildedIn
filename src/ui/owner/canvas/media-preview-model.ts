/** Owner-only display paths. The existing file route still verifies session, ownership,
 * ready state, normalized bytes, and erasure on every request. Never use raw URLs. */
import {parseMediaId,parsePortfolioId} from '../../../shared/domain/identifiers.ts';
import type {ContentDraftShape} from '../../../domain/content/types.ts';
export interface CanvasMediaInfo {
  mediaId:string;name:string;kind:'image'|'resume_pdf';state:string;altText:string;privacyErased:boolean;
}
export function ownerCanvasImagePath(portfolioId:string,mediaId:unknown,refs:readonly string[]):string|null{
  try{
    const p=parsePortfolioId(portfolioId),m=parseMediaId(mediaId);
    return refs.includes(m)?`/api/v1/portfolios/${p}/media/${m}/file?variant=display`:null;
  }catch{return null;}
}
export function sectionCollections(doc:ContentDraftShape,sectionId:string){
  return doc.collectionDefinitions.filter(def=>def.sectionId===sectionId||
    (!def.sectionId&&def.kind!=='custom'&&doc.sections.find(s=>s.type===def.kind)?.sectionId===sectionId))
    .map(def=>({definition:def,items:doc.contentCollections.find(c=>c.collectionId===def.collectionId)?.items??[]}));
}
export function itemTitle(fields:Record<string,unknown>,fallback:string):string{
  return typeof fields.title==='string'&&fields.title.trim()?fields.title:
    typeof fields.name==='string'&&fields.name.trim()?fields.name:fallback;
}
export function imageValue(value:unknown):{mediaId:string;alt:string;caption?:string}|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const v=value as Record<string,unknown>;
  try{const mediaId=parseMediaId(v.mediaId);
    return {mediaId,alt:typeof v.alt==='string'?v.alt:'',...(typeof v.caption==='string'?{caption:v.caption}:{})};
  }catch{return null;}
}
