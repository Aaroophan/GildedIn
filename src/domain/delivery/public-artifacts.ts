/** Immutable, bounded public projection. Never load drafts or owner records here.
 * The release and live moderation gate are resolved by the server before this is called. */
import type {ReleaseRecord} from '../persistence/models.ts';
import type {ContentDraftShape,CollectionDefinition,SectionDefinition} from '../content/types.ts';
import type {SemanticNode,SemanticRenderPlan,SemanticSection} from '../composition/types.ts';
import {COMPOSITION_SCHEMA_VERSION,COMPOSITION_COMPILER_VERSION,COMPONENT_REGISTRY_VERSION,
  COMPOSITION_SERIALIZER_VERSION} from '../composition/types.ts';
import {parsePublicRoute} from '../tenancy/routing.ts';
import {parseCanonicalSlug} from '../../shared/domain/validation.ts';
import {parseSelectedArticles,parseGithubSnapshots} from '../integrations/feed.ts';
import type {SelectedArticle,GitHubPublicPreview} from '../integrations/feed.ts';

export type SearchKind='hero'|'projects'|'experience'|'education'|'skills'|'references'|'publications'|'other';
export interface PublicSearchEntry {sourceId:string;kind:SearchKind;route:string;title:string;text:string;}
export interface PublicSearchIndex { [key:string]:unknown;version:1;documents:PublicSearchEntry[];}
export interface PublicSection {sectionId:string;type:string;title:string;navigationLabel:string;anchor:string;hasVisualNodes:boolean;}
export interface PublicItem {contentId:string;collectionId:string;kind:string;slug?:string;title:string;
  summary:string;fields:Readonly<Record<string,unknown>>;categories:readonly string[];featured:boolean;}
export interface PublicMedia {mediaId:string;alt:string;decorative:boolean;width?:number;height?:number;}
export interface PublicContent {profile:{displayName:string;identityLabel:string;introduction:string};
  sections:PublicSection[];items:PublicItem[];plan:SemanticRenderPlan;mediaIds:ReadonlySet<string>;media:ReadonlyMap<string,PublicMedia>;
  searchIndex:PublicSearchIndex;articles:SelectedArticle[];githubPreviews:GitHubPublicPreview[];}
export interface PublicSuppression {contentIds?:readonly string[];routes?:readonly string[];mediaIds?:readonly string[];}

const SAFE_KINDS=new Set<SearchKind>(['hero','projects','experience','education','skills','references','publications','other']);
const plain=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const safeText=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v)?v:'';
function recordArray(value:unknown,max=100):Record<string,unknown>[] {
  return Array.isArray(value)&&value.length<=max&&value.every(plain)?value:[];
}
function labelOf(item:Record<string,unknown>,kind:string):string{
  for(const key of kind==='experience'?['role','title','organization','name']:
    ['title','name','label','role','organization','institution','author']){
    const value=safeText(item[key],160).trim();if(value)return value;
  }
  return '';
}
function normalizedKind(value:string):SearchKind{return SAFE_KINDS.has(value as SearchKind)?value as SearchKind:'other';}
function safeSlug(s:unknown):string|undefined{try{return parseCanonicalSlug(s);}catch{return undefined;}}
function searchableFields(item:Record<string,unknown>,definition:Record<string,unknown>):string[]{
  const allowed=new Set(Array.isArray(item.publicFieldIds)?item.publicFieldIds.filter(x=>typeof x==='string'):[]);
  const defs=recordArray(definition.fields,20);
  return defs.filter(d=>d.searchable===true&&typeof d.fieldId==='string'&&allowed.has(d.fieldId))
    .map(d=>d.fieldId as string);
}
/** Generated when publishing and re-derived from that same immutable release at query time.
 * Only explicitly public + searchable fields of visible, search-eligible sections qualify. */
export function compilePublicSearch(source:ContentDraftShape,routes:readonly string[]):PublicSearchIndex{
  const allowedRoutes=new Set(routes.filter(r=>!!parsePublicRoute(r)));
  const docs:PublicSearchEntry[]=[];
  const hero=source.sections.find(s=>s.type==='hero'&&s.visible&&s.searchEligible);
  if(hero&&allowedRoutes.has('/')){
    const identity=[source.profile.displayName,source.profile.identityLabel,source.profile.introduction]
      .map(x=>safeText(x,800)).filter(Boolean);
    if(identity.length)docs.push({sourceId:'hero',kind:'hero',route:'/',title:identity[0]??'Portfolio',
      text:identity.join(' ').slice(0,1200)});
  }
  for(const definition of source.collectionDefinitions){
    const section=source.sections.find(s=>s.sectionId===definition.sectionId)||
      source.sections.find(s=>s.type===definition.kind);
    if(!section||!section.visible||!section.searchEligible)continue;
    const collection=source.contentCollections.find(c=>c.collectionId===definition.collectionId);
    for(const item of collection?.items??[]){
      if(!item.searchable||item.ownerVisibility!=='public_candidate'||docs.length>=100)continue;
      const keys=searchableFields(item as unknown as Record<string,unknown>,definition as unknown as Record<string,unknown>);
      const searchable=keys.map(k=>item.fields[k]).filter((v):v is string=>typeof v==='string')
        .map(v=>safeText(v,600).trim()).filter(Boolean);
      if(!searchable.length)continue;
      const slug=safeSlug(item.slug);
      const kind=normalizedKind(definition.kind);
      const route=kind==='projects'&&slug?`/projects/${slug}`:
        kind==='experience'&&allowedRoutes.has('/experience')?'/experience':
        kind==='references'&&allowedRoutes.has('/references')?'/references':
        kind==='projects'&&allowedRoutes.has('/projects')?'/projects':'/';
      if(!allowedRoutes.has(route))continue;
      docs.push({sourceId:item.contentId,kind,route,
        title:labelOf(item.fields,kind)||searchable[0].slice(0,140),text:searchable.join(' ').slice(0,700)});
    }
  }
  return {version:1,documents:docs.slice(0,100)};
}
/** Fixed token matching, not arbitrary Mongo regex or dynamic evaluation. */
export function findInPublicSearch(index:PublicSearchIndex,query:unknown,limit=10):PublicSearchEntry[]{
  if(typeof query!=='string'||query.length>100||/[\u0000-\u001f\u007f]/.test(query)||
    !Number.isInteger(limit)||limit<1||limit>20)return [];
  const terms=query.trim().toLocaleLowerCase('en').split(/\s+/u).filter(Boolean).slice(0,8);
  if(!terms.length)return [];
  return index.documents.filter(d=>{
    const words=`${d.title} ${d.text}`.toLocaleLowerCase('en');
    return terms.every(term=>words.includes(term));
  }).slice(0,limit);
}
function guardPlan(raw:unknown):SemanticRenderPlan{
  if(!plain(raw)||raw.schemaVersion!==COMPOSITION_SCHEMA_VERSION||
     raw.compilerVersion!==COMPOSITION_COMPILER_VERSION||
     raw.registryVersion!==COMPONENT_REGISTRY_VERSION||
     raw.serializerVersion!==COMPOSITION_SERIALIZER_VERSION||
     typeof raw.css!=='string'||raw.css.length>85000||
     !Array.isArray(raw.sections)||raw.sections.length>100||
     !Array.isArray(raw.sourceContentIds)||raw.sourceContentIds.length>200)
    throw new Error('UNSUPPORTED_PUBLIC_COMPOSITION');
  return raw as unknown as SemanticRenderPlan;
}
/** Source-to-node provenance: a suppressed direct binding is removed, while repeater
 * children are filtered by their sourceId. If provenance cannot be trusted, refuse output. */
function redactPlan(plan:SemanticRenderPlan,sourceNodes:readonly Record<string,unknown>[],blocked:Set<string>):SemanticRenderPlan{
  const bindings=new Map<string,string>();
  for(const node of sourceNodes){
    if(typeof node.nodeId!=='string')continue;
    const binding=plain(node.contentBinding)?node.contentBinding:null;
    if(binding&&typeof binding.contentId==='string')bindings.set(node.nodeId,binding.contentId);
  }
  const render=(node:SemanticNode):SemanticNode|null=>{
    if(blocked.has(bindings.get(node.nodeId)??''))return null;
    const children=node.children.map(render).filter((n):n is SemanticNode=>n!==null);
    const items=node.items?.filter(item=>!blocked.has(item.key));
    return {...node,children,...(items?{items}:{})};
  };
  const sections=plan.sections.map(s=>({...s,nodes:s.nodes.map(render).filter((n):n is SemanticNode=>n!==null)}));
  return {...plan,sections,sourceContentIds:plan.sourceContentIds.filter(id=>!blocked.has(id))};
}
function publicItems(payload:Record<string,unknown>,sections:PublicSection[],blocked:Set<string>):PublicItem[]{
  const active=new Set(sections.map(s=>s.type));
  const out:PublicItem[]=[];
  for(const collection of recordArray(payload.contentCollections)){
    const collectionId=safeText(collection.collectionId,80);
    // Source compilation only includes eligible collection content, but still restrict every field.
    const definitions=recordArray(plain(payload.restoreSource)?payload.restoreSource.collectionDefinitions:undefined);
    const definition=definitions.find(d=>d.collectionId===collectionId);
    const kind=safeText(definition?.kind,40)||'custom';
    if(!active.has(kind)&&!(kind==='custom'&&active.has('custom')))continue;
    for(const item of recordArray(collection.items,20)){
      const contentId=safeText(item.contentId,64);
      if(!contentId||blocked.has(contentId)||item.ownerVisibility!=='public_candidate'||!plain(item.fields))continue;
      const allowed=new Set(Array.isArray(item.publicFieldIds)?item.publicFieldIds.filter(x=>typeof x==='string'):[]);
      const fields:Record<string,unknown>=Object.fromEntries(Object.entries(item.fields)
        .filter(([key])=>allowed.has(key)&&!/(?:^|_)(?:private|phone|email|address|contact)(?:$|_)/i.test(key)));
      const title=labelOf(fields,kind);
      const summary=safeText(fields.summary,600)||
        safeText(fields.description,600);
      const slug=safeSlug(item.slug);
      const categoryIds=Array.isArray(item.categoryIds)?item.categoryIds:[];
      const categories=recordArray(definition?.categories,20).filter(c=>categoryIds.includes(c.categoryId))
        .map(c=>safeText(c.label,80)).filter(Boolean);
      out.push({contentId,collectionId,kind,...(slug?{slug}:{}),title,summary,
        fields,categories,featured:item.featured===true});
    }
  }
  return out;
}
/** Moderation revokes media attached to a denied item even if the immutable release
 * still contains references to its media. Unknown nested shape fails closed upstream. */
export function mediaIdsForSuppressedItems(release:ReleaseRecord,contentIds:readonly string[]):ReadonlySet<string>{
  const denied=new Set(contentIds),found=new Set<string>();
  const visit=(value:unknown,depth=0):void=>{
    if(depth>14||!value||typeof value!=='object')return;
    if(Array.isArray(value)){for(const v of value.slice(0,100))visit(v,depth+1);return;}
    for(const [key,val] of Object.entries(value)){
      if(key==='mediaId'&&typeof val==='string')found.add(val);
      else visit(val,depth+1);
    }
  };
  for(const collection of recordArray(release.payload.contentCollections)){
    for(const item of recordArray(collection.items,20))if(typeof item.contentId==='string'&&denied.has(item.contentId))
      visit(item.fields);
  }
  return found;
}
export function publicContentFromRelease(release:ReleaseRecord,suppression:PublicSuppression={}):PublicContent{
  const payload=release.payload;
  if(!plain(payload)||!plain(payload.profile)||!Array.isArray(payload.sections)||
    !Array.isArray(payload.contentCollections)||!plain(payload.restoreSource))
    throw new Error('UNSUPPORTED_PUBLIC_PAYLOAD');
  const profile={displayName:safeText(payload.profile.displayName,100),
    identityLabel:safeText(payload.profile.identityLabel,120),
    introduction:safeText(payload.profile.introduction,800)};
  if(!profile.displayName||!profile.identityLabel)throw new Error('INVALID_PUBLIC_IDENTITY');
  const unmasked=guardPlan(payload.composition);
  const definitions=recordArray(payload.sections);
  const sections:PublicSection[]=unmasked.sections.map((s:SemanticSection)=>{
    const def=definitions.find(d=>d.sectionId===s.sectionId);
    if(!def||def.visible!==true)throw new Error('INVALID_RELEASE_SECTION');
    const title=safeText(def.title,120)||s.type;
    return {sectionId:s.sectionId,type:s.type,title,navigationLabel:safeText(def.navigationLabel,100)||title,
      anchor:`gi-section-${s.sectionId.replace(/-/g,'')}`,hasVisualNodes:s.nodes.length>0};
  });
  const source=payload.restoreSource as Record<string,unknown>;
  const blocked=new Set(suppression.contentIds??[]);
  const plan=redactPlan(unmasked,recordArray(source.nodes,20),blocked);
  // Never use an unverified search artifact from a different release or live draft.
  const stableSource:ContentDraftShape={profile:payload.profile,sections:definitions as unknown as SectionDefinition[],
    collectionDefinitions:recordArray(source.collectionDefinitions) as unknown as CollectionDefinition[],
    contentCollections:recordArray(payload.contentCollections) as unknown as ContentDraftShape['contentCollections'],
    nodes:[],mediaRefs:[]};
  const routes=release.manifest.enabledRoutes.filter(r=>!suppression.routes?.includes(r));
  const searchIndex=compilePublicSearch(stableSource,routes);
  searchIndex.documents=searchIndex.documents.filter(d=>!blocked.has(d.sourceId));
  // No live feed reads: only selected metadata from the SAME immutable release.
  const blog=sections.find(s=>s.type==='blog');
  const articles=blog?parseSelectedArticles(payload.externalArticles??[]).filter(a=>a.visible&&!blocked.has(a.contentId)):[];
  const blogDefinition=definitions.find(s=>s.type==='blog');
  if(blog&&blogDefinition?.searchEligible===true)for(const a of articles)if(a.searchEligible&&searchIndex.documents.length<100)
    searchIndex.documents.push({sourceId:a.contentId,kind:'other',route:'/',title:a.title,
      text:`${a.title} ${a.excerpt}`.slice(0,700)});
  const publicProjectUrls=new Set(publicItems(payload,sections,blocked)
    .filter(i=>i.kind==='projects'&&typeof i.fields.source_url==='string').map(i=>i.fields.source_url as string));
  const githubPreviews=parseGithubSnapshots(payload.githubPublicPreviews??[]).filter(p=>publicProjectUrls.has(p.canonicalUrl));
  const blockedMedia=new Set([...suppression.mediaIds??[],...mediaIdsForSuppressedItems(release,suppression.contentIds??[])]);
  const mediaIds=new Set<string>(),media=new Map<string,PublicMedia>();
  for(const m of recordArray(payload.publishedMedia,30))if(typeof m.mediaId==='string'&&
    release.mediaRefs.includes(m.mediaId as never)&&!blockedMedia.has(m.mediaId)){
    mediaIds.add(m.mediaId);media.set(m.mediaId,{mediaId:m.mediaId,alt:safeText(m.alt,300),
      decorative:m.decorative===true,
      ...(typeof m.width==='number'?{width:m.width}:{}),...(typeof m.height==='number'?{height:m.height}:{})});
  }
  return {profile,sections,items:publicItems(payload,sections,blocked),plan,mediaIds,media,searchIndex,articles,githubPreviews};
}
