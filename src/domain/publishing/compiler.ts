/** Issue 13: one deterministic, security-filtered publication compiler. No Mongo/Next imports.
 * The authoring draft is NEVER embedded in the released payload or derived metadata. */
import type {DraftRecord,MediaRecord,ReleaseRecord} from '../persistence/models.ts';
import type {MediaId} from '../../shared/domain/identifiers.ts';
import {parseContentDraft,projectEligibleContent} from '../content/model.ts';
import {ContentDenied} from '../content/errors.ts';
import type {ContentDraftShape,FieldDefinition,ContentItem,CollectionDefinition} from '../content/types.ts';
import {compileComposition} from '../composition/compiler.ts';
import {parseCompositionNodes} from '../composition/validation.ts';
import {COMPONENT_REGISTRY_VERSION,COMPOSITION_SERIALIZER_VERSION,COMPOSITION_COMPILER_VERSION} from '../composition/types.ts';
import type {CompilationIssue} from '../composition/types.ts';
import {readOwnerTheme} from '../design/theme.ts';
import {canonicalJson,PRODUCT_LIMITS,utf8ByteCount} from '../../shared/domain/limits.ts';
import {compilePublicSearch} from '../delivery/public-artifacts.ts';
import {composeOgSvg} from '../delivery/og.ts';
import {readOwnerSeo} from '../delivery/seo-settings.ts';
import {parseSelectedArticles,parseGithubSnapshots,parseGithubRepo} from '../integrations/feed.ts';
import {parseGildenDraftApprovals,compileGildenSources} from '../gilden/knowledge.ts';

export interface PublishValidationReport {valid:boolean;revision:number;canonicalPayloadBytes:number;
  limitBytes:number;blockers:CompilationIssue[];warnings:CompilationIssue[];mediaRefs:string[];routes:string[];}
export interface PreparedPublication {report:PublishValidationReport;payload:Record<string,unknown>;
  canonicalPayloadBytes:number;mediaRefs:MediaId[];
  searchArtifact:Record<string,unknown>;seoArtifact:Record<string,unknown>;
  manifest:ReleaseRecord['manifest'];}
export type PublishCompilation={ok:true;prepared:PreparedPublication}|{ok:false;report:PublishValidationReport};
const issue=(code:string,path:string,message:string,repair:string):CompilationIssue=>
  ({severity:'blocker',code,path,message,repair});
const safeText=(v:unknown,max=500):string=>typeof v==='string'?v.slice(0,max):'';
/** Only explicit public field paths may survive, including at each nested object/list level. */
function publicField(field:FieldDefinition,paths:ReadonlySet<string>,path=field.fieldId):FieldDefinition|null{
  if(field.publicVisibility!=='owner_choice'||!paths.has(path))return null;
  const next:FieldDefinition={...field,required:false,defaultValue:undefined,aiVisibility:'denied',searchable:field.searchable};
  delete next.defaultValue;
  if(field.type==='object'){
    const children=(field.fields??[]).map(c=>publicField(c,paths,`${path}.${c.fieldId}`)).filter((v):v is FieldDefinition=>!!v);
    next.fields=children;
  }
  if(field.type==='list'&&field.item){
    const child=publicField(field.item,paths,`${path}.${field.item.fieldId}`);
    if(!child)return null;
    next.item=child;
  }
  return next;
}
function publicSource(source:ContentDraftShape,approved:ReadonlySet<string>):ContentDraftShape{
  const sections=source.sections.filter(s=>s.visible).map((s,i)=>({
    ...s,order:i,aiSectionApproved:false,searchEligible:s.searchEligible,
    // Private custom section values are not independently field-approved; never guess approval.
    customValues:undefined
  }));
  const filteredSectionIds=new Set(sections.map(s=>s.sectionId));
  const nodes=parseCompositionNodes(source.nodes,source.sections,{allowLegacy:true}).nodes;
  const allowed=new Set(nodes.filter(n=>filteredSectionIds.has(n.sectionId)&&
    !(['mobile','tablet','desktop'] as const).every(bp=>n.visibilityByBreakpoint?.[bp]===false))
    .map(n=>n.nodeId));
  // Dropping hidden parents must also drop their descendants.
  let changed=true;while(changed){changed=false;for(const n of nodes)if(allowed.has(n.nodeId)&&n.parentNodeId&&!allowed.has(n.parentNodeId)){
    allowed.delete(n.nodeId);changed=true;
  }}
  const safeNodes=nodes.filter(n=>allowed.has(n.nodeId));
  const definitions:CollectionDefinition[]=[],collections:ContentDraftShape['contentCollections']=[];
  for(const def of source.collectionDefinitions){
    const section=sections.find(s=>s.sectionId===def.sectionId)||
      sections.find(s=>s.type===def.kind);
    const originals=source.contentCollections.find(c=>c.collectionId===def.collectionId)?.items??[];
    if(!section){
      // Keep only a minimal empty definition required by an active custom section schema.
      if(sections.some(s=>s.schemaDefinitionId===def.schemaId)){
        definitions.push({...def,fields:[],categories:[]});collections.push({collectionId:def.collectionId,items:[]});
      }
      continue;
    }
    const entries=projectEligibleContent(source,[{sectionId:section.sectionId,
      binding:{source:'collection',collectionId:def.collectionId}}],'public',approved).items;
    const byId=new Map(entries.filter(x=>x.source==='collectionItem').map(x=>[x.sourceId,x.fields]));
    const items=originals.filter(i=>i.ownerVisibility==='public_candidate'&&byId.has(i.contentId));
    const approvedPaths=new Set(items.flatMap(i=>i.publicFieldIds));
    const fields=def.fields.map(f=>publicField(f,approvedPaths)).filter((v):v is FieldDefinition=>!!v);
    const filteredKeys=new Set(fields.map(f=>f.fieldId));
    const published=items.map((item:ContentItem,index)=>{
      const candidate=byId.get(item.contentId)??{};
      const values:Object=Object.fromEntries(Object.entries(candidate).filter(([key])=>filteredKeys.has(key)));
      return {...item,fields:values as Record<string,unknown>,sortOrder:index,
        aiApprovedFieldIds:[],publicFieldIds:item.publicFieldIds.filter(x=>approvedPaths.has(x)&&filteredKeys.has(x.split('.')[0]))};
    });
    definitions.push({...def,fields});collections.push({collectionId:def.collectionId,items:published});
  }
  // A newly released draft is not allowed to re-enable AI approvals by restoring it later.
  const normalized={profile:{...source.profile},sections:sections.map(s=>{
    const {customValues,...rest}=s;void customValues;return rest;
  }),collectionDefinitions:definitions,contentCollections:collections,nodes:safeNodes,mediaRefs:[] as MediaId[]};
  return normalized;
}
function mediaIn(value:unknown,found:Set<string>,depth=0):void{
  if(depth>14||!value||typeof value!=='object')return;
  if(Array.isArray(value)){for(const child of value)mediaIn(child,found,depth+1);return;}
  const o=value as Record<string,unknown>;
  if(typeof o.mediaId==='string')found.add(o.mediaId);
  for(const [key,child] of Object.entries(o))if(key!=='mediaId')mediaIn(child,found,depth+1);
}
/** Restore from the sanitized, release-bound source, never from current mutable draft or live records. */
export function restorableContent(payload:Record<string,unknown>):ContentDraftShape{
  const normalized=payload.restoreSource;
  if(!normalized||typeof normalized!=='object'||Array.isArray(normalized))
    throw new ContentDenied('CONTENT_INVALID');
  const safe=parseContentDraft(normalized as ContentDraftShape);
  // Restore must never inherit a past AI approval as a new consent decision.
  return {...safe,sections:safe.sections.map(s=>({...s,aiSectionApproved:false})),
    contentCollections:safe.contentCollections.map(c=>({...c,items:c.items.map(i=>({...i,aiApprovedFieldIds:[]}))}))};
}
/** Compiler accepts one frozen, already-authorized draft plus a verified, immutable media manifest. */
export function compilePublishRelease(draft:DraftRecord,media:readonly MediaRecord[],slug:string):PublishCompilation{
  let source:ContentDraftShape;
  try{source=parseContentDraft(draft);}catch(e){
    if(e instanceof ContentDenied)return {ok:false,report:{valid:false,revision:draft.revision,limitBytes:PRODUCT_LIMITS.publishedReleaseBytes,
      canonicalPayloadBytes:0,mediaRefs:[],routes:[],blockers:e.issues.map(i=>issue(i.code,i.path,i.message,'Repair this source content.')),warnings:[]}};
    throw e;
  }
  // Image processing and approval is supported in Issue 12. A structural PDF parse is not
  // a malware scan; public PDF publication remains closed until a reviewed scanner/provider
  // is verified. Never infer approval merely from a tampered `ready_public` persisted flag.
  const safeMedia=new Map<string,MediaRecord>(media.filter(m=>m.state==='ready_public'&&
    !m.privacyErasedAt&&m.kind==='image'&&m.verifiedMimeType?.startsWith('image/')&&
    m.variants.some(v=>v.kind==='display')&&
    (m.decorative===true||!!m.altText?.trim())).map(m=>[m.mediaId,m]));
  const approved=new Set<string>(safeMedia.keys());
  const plan=compileComposition(source,{purpose:'release',approvedMediaIds:approved});
  const blockers=plan.issues.filter(i=>i.severity==='blocker');
  const warnings=plan.issues.filter(i=>i.severity==='warning');
  let visible:ContentDraftShape|undefined;
  if(!blockers.length){try{visible=publicSource(source,approved);}catch(e){
    if(e instanceof ContentDenied)blockers.push(...e.issues.map(i=>issue(i.code,i.path,i.message,'Repair this public content.')));
    else throw e;
  }}
  const mediaRefs=new Set<string>();
  if(visible){
    // Only public projection refs count. Do not release private draft media just because uploaded.
    mediaIn(visible.contentCollections,mediaRefs);mediaIn(visible.sections,mediaRefs);
    mediaIn(visible.nodes,mediaRefs);
    mediaIn(plan.plan?.sections,mediaRefs);
  }
  for(const id of mediaRefs)if(!approved.has(id))blockers.push(issue('media_unavailable',`media.${id}`,
    'Referenced media is not approved, verified or available for public delivery.',
    'Approve the media or remove its public reference.'));
  const routes=['/'];
  if(visible){
    // Only explicitly visible released sections can expose secondary routes.
    if(visible.sections.some(s=>s.type==='projects'))routes.push('/projects');
    if(visible.sections.some(s=>s.type==='experience'))routes.push('/experience');
    if(visible.sections.some(s=>s.type==='references'))routes.push('/references');
    routes.push('/search');
    const seen=new Set<string>();
    for(const col of visible.contentCollections){
      const def=visible.collectionDefinitions.find(d=>d.collectionId===col.collectionId);
      if(def?.kind!=='projects')continue;
      for(const item of col.items)if(item.slug){const path=`/projects/${item.slug}`;
        if(seen.has(path))blockers.push(issue('duplicate_route','contentCollections','Duplicate public detail route.',
          'Choose a unique project slug.'));
        else {seen.add(path);routes.push(path);}}
    }
  }
  const safeTheme=readOwnerTheme(draft.theme);
  const display=safeText(source.profile.displayName,100),identity=safeText(source.profile.identityLabel,120),intro=safeText(source.profile.introduction,800);
  // Owner SEO preferences never override live visibility, moderation or active-release checks.
  const seo=readOwnerSeo(draft.seo);
  const cleanSeo=(v:unknown,max:number)=>typeof v==='string'&&v.length>0&&v.length<=max&&
    !/[<>\u0000-\u001f\u007f]/.test(v)?v:undefined;
  const projectOg:Record<string,string>={};
  for(const c of visible?.contentCollections??[]){
    const def=visible?.collectionDefinitions.find(d=>d.collectionId===c.collectionId);
    if(def?.kind!=='projects')continue;
    for(const item of c.items){if(!item.slug||!routes.includes(`/projects/${item.slug}`))continue;
      const title=typeof item.fields.title==='string'&&item.publicFieldIds.includes('title')?
        item.fields.title.slice(0,90):'';
      if(title)projectOg[item.slug]=composeOgSvg(title,display);
    }
  }
  // Only explicitly selected, visible, owner-reviewed metadata can enter this release.
  // A feed outage/sync after this point cannot change these bytes.
  let publicArticles=[] as ReturnType<typeof parseSelectedArticles>;
  try{
    const hasBlog=visible?.sections.some(s=>s.type==='blog')??false;
    publicArticles=hasBlog?parseSelectedArticles(draft.externalArticles??[]).filter(a=>a.visible):[];
  }catch{blockers.push(issue('external_article_invalid','externalArticles',
    'Review article metadata before publication.','Remove invalid or duplicate external articles.'));}
  let githubPreviews=[] as ReturnType<typeof parseGithubSnapshots>;
  try{
    const approvedUrls=new Set((visible?.contentCollections??[]).flatMap(c=>{
      const def=visible?.collectionDefinitions.find(d=>d.collectionId===c.collectionId);
      return def?.kind==='projects'?c.items.filter(i=>i.publicFieldIds.includes('source_url')&&
        typeof i.fields.source_url==='string').map(i=>i.fields.source_url as string):[];
    }));
    githubPreviews=parseGithubSnapshots(draft.githubPublicPreviews??[]).filter(p=>
      approvedUrls.has(p.canonicalUrl));
  }catch{blockers.push(issue('github_preview_invalid','githubPublicPreviews',
    'Review public repository metadata before publishing.','Remove unapproved or invalid repository previews.'));}
  const seoArtifact={title:cleanSeo(seo.title,160)??`${display} | ${identity}`.slice(0,160),
    description:cleanSeo(seo.description,300)??intro.slice(0,200),
    canonicalPath:`/${slug}`,routes:[...routes],indexingEnabled:seo.indexingEnabled===true,
    ogSvg:composeOgSvg(display,identity),projectOg};
  const searchArtifact=compilePublicSearch(visible??source,routes);
  if(visible?.sections.some(s=>s.type==='blog'&&s.searchEligible)){
    for(const article of publicArticles)if(article.searchEligible&&searchArtifact.documents.length<100)
      searchArtifact.documents.push({sourceId:article.contentId,kind:'other',route:'/',title:article.title,
        text:`${article.title} ${article.excerpt}`.slice(0,700)});
  }
  const publicMedia=[...mediaRefs].filter(id=>approved.has(id)).sort().map(id=>{
    const m=safeMedia.get(id)!;return {mediaId:id,kind:m.kind,variant:m.kind==='image'?'display':'pdf',
      ...(m.kind==='image'?{alt:m.altText??'',decorative:m.decorative??false}:{}),
      ...(m.image?{width:m.image.width,height:m.image.height}:{})};
  });
  // Approval is explicit in draft section and field metadata. The release stores ONLY
  // public-and-AI-approved candidates, not raw drafts or a mutable owner policy.
  let gildenSources:ReturnType<typeof compileGildenSources>=[],gildenFaqs:ReturnType<typeof parseGildenDraftApprovals>['faqs']=[];
  try{
    const approval=parseGildenDraftApprovals(draft.aiApprovals);
    if(approval.documents.length)throw new Error('PUBLIC_PDF_SCANNER_NOT_VERIFIED');
    if(visible){gildenSources=compileGildenSources(source,visible,approval,publicArticles,approved,routes);
      gildenFaqs=approval.faqs.filter(f=>gildenSources.some(s=>s.sourceId===`faq:${f.id}`));}
  }catch{blockers.push(issue('gilden_approval_invalid','aiApprovals',
    'Gilden knowledge approval is invalid or an unverified PDF was selected.',
    'Review the approved public fields, FAQs and document safety before publishing.'));}
  const payload:Record<string,unknown>={gildenSources,gildenFaqs,profile:{displayName:display,identityLabel:identity,introduction:intro},
    sections:visible?.sections??[],contentCollections:visible?.contentCollections??[],externalArticles:publicArticles,githubPublicPreviews:githubPreviews,
    composition:plan.plan??null,theme:safeTheme,
    publicSettings:{navigation:['/'],robots:'policy-controlled',directoryTags:seo.directoryTags??[]},
    publicStats:{enabled:!!seo.publicStatsMetrics?.length,metrics:seo.publicStatsMetrics??[]},
    publishedMedia:publicMedia,
    restoreSource:{...(visible??{profile:{},sections:[],collectionDefinitions:[],contentCollections:[],nodes:[],mediaRefs:[]}),
      mediaRefs:[...mediaRefs].filter(id=>approved.has(id)).sort()}};
  const bytes=utf8ByteCount(canonicalJson(payload));
  if(bytes>PRODUCT_LIMITS.publishedReleaseBytes)blockers.push(issue('PUBLISHED_SIZE_LIMIT','release',
    'The canonical public release exceeds 102,400 UTF-8 bytes.','Reduce public content, layout or metadata.'));
  const report:PublishValidationReport={valid:blockers.length===0,revision:draft.revision,
    canonicalPayloadBytes:bytes,limitBytes:PRODUCT_LIMITS.publishedReleaseBytes,
    blockers,warnings,mediaRefs:[...mediaRefs].sort(),routes};
  if(!report.valid)return {ok:false,report};
  return {ok:true,prepared:{report,payload,canonicalPayloadBytes:bytes,mediaRefs:[...mediaRefs].sort() as MediaId[],searchArtifact,seoArtifact,
    manifest:{compilationVersion:COMPOSITION_COMPILER_VERSION,enabledRoutes:routes,
      sourceContentIds:plan.plan?.sourceContentIds??[],warnings:warnings.map(w=>w.code)}}};
}
