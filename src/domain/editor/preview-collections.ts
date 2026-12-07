/** Public-candidate content for the private saved preview's generated section fallback.
 * Uses the same positive field/media projection as the composition compiler. */
import {projectEligibleContent} from '../content/model.ts';
import type {ContentDraftShape} from '../content/types.ts';
import type {SemanticRenderPlan} from '../composition/types.ts';
export interface PreviewCollectionSection {sectionId:string;title:string;items:{id:string;title:string;summary:string;
  image?:{mediaId:string;alt:string}}[];}
export function previewCollectionSections(doc:ContentDraftShape,plan:SemanticRenderPlan,approvedMediaIds:ReadonlySet<string>):PreviewCollectionSection[]{
  return plan.sections.filter(s=>s.nodes.length===0&&s.type!=='hero'&&s.type!=='blog').flatMap(s=>{
    const section=doc.sections.find(x=>x.sectionId===s.sectionId&&x.visible);if(!section)return [];
    const definitions=doc.collectionDefinitions.filter(d=>d.kind===section.type&&(!d.sectionId||d.sectionId===section.sectionId));
    const projected=projectEligibleContent(doc,definitions.map(d=>({sectionId:section.sectionId,
      binding:{source:'collection' as const,collectionId:d.collectionId}})),'public',approvedMediaIds).items;
    const items=projected.map(candidate=>{
      const f=candidate.fields;
      const image=Array.isArray(f.gallery)?f.gallery[0]:f.image;
      const eligible=image&&typeof image==='object'&&'mediaId' in image&&typeof image.mediaId==='string'&&approvedMediaIds.has(image.mediaId)
        ?{mediaId:image.mediaId,alt:'alt' in image&&typeof image.alt==='string'?image.alt:''}:undefined;
      return {id:candidate.sourceId,title:typeof f.title==='string'?f.title:typeof f.name==='string'?f.name:'Published entry',
        summary:typeof f.summary==='string'?f.summary.slice(0,600):typeof f.description==='string'?f.description.slice(0,600):'',
        ...(eligible?{image:eligible}:{})};
    });
    return [{sectionId:section.sectionId,title:section.title,items}];
  });
}
