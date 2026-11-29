/** Issue 14: pure public projection, search, metadata/OG and SEO policy tests.
 * Synthetic data only; a Node test is not a no-JS browser or CDN proof. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {compilePublishRelease} from '../../src/domain/publishing/compiler.ts';
import {publicContentFromRelease,findInPublicSearch,compilePublicSearch} from '../../src/domain/delivery/public-artifacts.ts';
import {composeOgSvg} from '../../src/domain/delivery/og.ts';
import {sitemapXml,robotsText} from '../../src/domain/delivery/seo.ts';
import {parseOwnerSeo,readOwnerSeo} from '../../src/domain/delivery/seo-settings.ts';
import {initialHeroSection} from '../../src/domain/content/model.ts';
import {projectCollectionDefinition} from '../../src/domain/content/projects.ts';
import {parsePublicRoute} from '../../src/domain/tenancy/routing.ts';
import {canonicalJson} from '../../src/shared/domain/limits.ts';
import type {ReleaseRecord,DraftRecord} from '../../src/domain/persistence/models.ts';
import type {ContentDraftShape} from '../../src/domain/content/types.ts';
const id=(n:number)=>`${n.toString(16).padStart(8,'0')}-0000-4000-8000-${n.toString(16).padStart(12,'0')}`;
const NOW='2026-11-28T00:00:00.000Z',H=id(1),P=id(2),A=id(3),B=id(4);
const privateSentinel='PRIVATE_REFERENCE_SENTINEL_DO_NOT_EXPOSE_14';
const excludedSearch='SEARCH_EXCLUDED_WORK_ROLE_14';
function fixture():{draft:DraftRecord;release:ReleaseRecord}{
  const hero=initialHeroSection(H as never),projects={...hero,sectionId:P as never,type:'projects' as const,
    title:'Selected work',navigationLabel:'Work',order:1,publicAnchor:'work',canvasRootId:'root_projects',
    searchEligible:true};
  const definition=projectCollectionDefinition('projects',1,P);
  const role=definition.fields.find(f=>f.fieldId==='role')!;role.searchable=false;
  definition.fields.push({fieldId:'private_note',name:'private_note',label:'Private note',type:'text',
    required:false,publicVisibility:'private',aiVisibility:'denied',searchable:false});
  const item=(contentId:string,slug:string,ownerVisibility:'public_candidate'|'draft_only',title:string,sortOrder:number)=>({
    contentId,collectionId:'projects',schemaVersion:1,slug,
    fields:{title,summary:'Published distributed systems work',role:excludedSearch,
      private_note:privateSentinel},categoryIds:[],sortOrder,featured:sortOrder===0,ownerVisibility,
    searchable:true,publicFieldIds:['title','summary','role'],aiApprovedFieldIds:[],createdAt:NOW,updatedAt:NOW});
  const visual=[{nodeId:id(5),sectionId:H,componentType:'heading',componentVersion:1,
    props:{level:1},semanticRole:'h1',layout:{mode:'auto',flow:'column'},visualOrder:0,readingOrder:0,
    contentBinding:{source:'profile',fieldId:'displayName'},interaction:{kind:'none'}},
    {nodeId:id(6),sectionId:P,componentType:'repeater',componentVersion:1,
    props:{variant:'projectCards',maxVisible:20},layout:{mode:'auto',flow:'column'},visualOrder:0,readingOrder:0,
    contentBinding:{source:'collection',collectionId:'projects'},interaction:{kind:'none'}}];
  const shape:ContentDraftShape={profile:{displayName:'Synthetic Engineer',identityLabel:'Software Engineer',
    introduction:'I create safe systems.'},sections:[hero,projects],collectionDefinitions:[definition],
    contentCollections:[{collectionId:'projects',items:[item(A,'case-ledger','public_candidate','Case Ledger',0),
      item(B,'hidden-case','draft_only','Hidden Project',1)] as never}],nodes:visual,mediaRefs:[]};
  const draft:DraftRecord={...shape,portfolioId:id(41) as never,revision:0,schemaVersion:1,rendererVersion:'1',
    theme:{preset:'signature'},navigation:{},seo:{indexingEnabled:true,title:'My safe site'},aiApprovals:{},
    createdAt:NOW,updatedAt:NOW,updatedBy:id(42) as never};
  const built=compilePublishRelease(draft,[],'synthetic-owner');
  assert.equal(built.ok,true,JSON.stringify(built.ok?'':built.report.blockers));
  if(!built.ok)throw new Error('PREFLIGHT_REJECTED');
  const release:ReleaseRecord={releaseId:id(52) as never,portfolioId:draft.portfolioId,
    sequence:1,publicationOperationId:id(53) as never,createdFromDraftRevision:0,createdAt:NOW,
    schemaVersion:1,rendererVersion:'1',blockRegistryVersion:'1',serializerVersion:'1',
    contentHash:'a'.repeat(64),canonicalPayloadBytes:built.prepared.canonicalPayloadBytes,
    payload:built.prepared.payload,mediaRefs:built.prepared.mediaRefs,
    searchArtifact:built.prepared.searchArtifact,seoArtifact:built.prepared.seoArtifact,
    manifest:built.prepared.manifest};
  return {draft,release};
}
test('14.1/14.2 immutable release renders section hierarchy without leaking private draft values',()=>{
  const {draft,release}=fixture();const model=publicContentFromRelease(release);
  assert.equal(model.profile.displayName,'Synthetic Engineer');
  assert.deepEqual(model.sections.map(s=>s.type),['hero','projects']);
  assert.equal(model.plan.sections[0].nodes[0].tag,'h1');
  assert.equal(model.items.length,1);
  assert.equal(model.items[0].slug,'case-ledger');
  assert.equal(JSON.stringify(release).includes(privateSentinel),false);
  assert.equal(JSON.stringify(model).includes(privateSentinel),false);
  assert.equal(JSON.stringify(draft).includes(privateSentinel),true);
  assert.ok(release.manifest.enabledRoutes.includes('/projects/case-ledger'));
  assert.ok(release.manifest.enabledRoutes.includes('/projects'));
  assert.ok(release.manifest.enabledRoutes.includes('/search'));
  assert.ok(!release.manifest.enabledRoutes.includes('/projects/hidden-case'));
});
test('14.3/14.4 project details never import hidden or unapproved fields',()=>{
  const {release}=fixture(),model=publicContentFromRelease(release);
  assert.equal(model.items.find(x=>x.slug==='hidden-case'),undefined);
  assert.equal(model.items[0].fields.private_note,undefined);
  assert.equal(model.items[0].fields.role,excludedSearch);
  assert.equal(parsePublicRoute('/projects/case-ledger')?.kind,'project-detail');
  assert.equal(parsePublicRoute('/projects/hidden-case')?.kind,'project-detail');
  assert.equal(release.manifest.enabledRoutes.includes('/projects/hidden-case'),false);
});
test('14.7 release index excludes private and opt-out fields despite public rendering',()=>{
  const {release}=fixture(),model=publicContentFromRelease(release);
  const search=JSON.stringify(release.searchArtifact);
  assert.equal(search.includes(privateSentinel),false);
  assert.equal(search.includes(excludedSearch),false);
  assert.equal(JSON.stringify(model.searchIndex).includes(excludedSearch),false);
  assert.equal(findInPublicSearch(model.searchIndex,'Ledger').length,1);
  assert.equal(findInPublicSearch(model.searchIndex,'Ledger')[0].route,'/projects/case-ledger');
  assert.equal(findInPublicSearch(model.searchIndex,excludedSearch).length,0);
  assert.equal(findInPublicSearch(model.searchIndex,privateSentinel).length,0);
  assert.deepEqual(findInPublicSearch(model.searchIndex,'x'.repeat(101)),[]);
  assert.deepEqual(findInPublicSearch(model.searchIndex,'\n'),[]);
  assert.deepEqual(findInPublicSearch(model.searchIndex,'abc',21),[]);
});
test('14.7 moderation hides public items, repeater entries, search and private media references',()=>{
  const {release}=fixture();const model=publicContentFromRelease(release,{contentIds:[A]});
  assert.equal(model.items.length,0);
  assert.equal(findInPublicSearch(model.searchIndex,'Ledger').length,0);
  assert.equal(JSON.stringify(model.plan).includes('Case Ledger'),false);
  assert.equal(model.plan.sourceContentIds.includes(A as never),false);
});
test('14.5 fixed OG artwork is derived from released text, escapes XML and never includes draft secrets',()=>{
  const {release}=fixture();const expected=composeOgSvg('Synthetic Engineer','Software Engineer');
  assert.equal(release.seoArtifact.ogSvg,expected);
  assert.equal(release.seoArtifact.indexingEnabled,true);
  assert.equal(release.seoArtifact.title,'My safe site');
  assert.equal(typeof (release.seoArtifact.projectOg as Record<string,string>)['case-ledger'],'string');
  assert.equal(expected.includes(privateSentinel),false);
  const escaped=composeOgSvg('<img onerror=alert(1)>','x & y');
  assert.ok(escaped.includes('&lt;img'));assert.ok(escaped.includes('x &amp; y'));
  assert.ok(!escaped.includes('<img'));
});
test('14.5 draft SEO settings are explicitly opted in, bounded and do not change active release',()=>{
  assert.deepEqual(readOwnerSeo({}),{indexingEnabled:false});
  assert.deepEqual(parseOwnerSeo({indexingEnabled:false}),{indexingEnabled:false});
  for(const invalid of [{indexingEnabled:'yes'},{indexingEnabled:true,title:'x'.repeat(161)},
    {indexingEnabled:true,description:'<script>'},{indexingEnabled:true,src:'javascript:foo'},
    {indexingEnabled:true,__proto__:null}]){
    if(Object.getPrototypeOf(invalid)!==Object.prototype)continue;
    assert.throws(()=>parseOwnerSeo(invalid));
  }
  const f=fixture(),hash=canonicalJson(f.release.payload);
  f.draft.seo={indexingEnabled:false,title:'Unpublished change'};
  assert.equal(canonicalJson(f.release.payload),hash);
  assert.equal(f.release.seoArtifact.title,'My safe site');
});
test('14.6 current-policy sitemap restricts origin, route grammar, duplicate and private paths',()=>{
  const origin='https://aaroophan.dev';const xml=sitemapXml([
    {url:'https://aaroophan.dev/synthetic-owner',modified:NOW},
    {url:'https://aaroophan.dev/synthetic-owner/projects/case-ledger'},
    {url:'https://aaroophan.dev/synthetic-owner/projects/case-ledger'},
    {url:'https://other.test/synthetic-owner/projects/case-ledger'},
    {url:'https://aaroophan.dev/synthetic-owner/search'},
    {url:'https://aaroophan.dev/synthetic-owner/projects/%3Cscript%3E'},
    {url:'https://aaroophan.dev/dashboard'}],origin);
  assert.match(xml,/synthetic-owner\/projects\/case-ledger/);
  assert.ok(!xml.includes('other.test')&&!xml.includes('dashboard')&&!xml.includes('<script'));
  assert.equal((xml.match(/<url>/g)??[]).length,2);
  assert.ok(robotsText(origin,'apex').includes('Sitemap: https://aaroophan.dev/sitemap.xml'));
  assert.ok(robotsText(origin,'tenant-host').includes('Disallow: /'));
});
test('14.8/14.10 unsupported public plan versions fail closed',()=>{
  const {release}=fixture(),before=canonicalJson(release);
  assert.throws(()=>publicContentFromRelease({...release,payload:{...release.payload,
    composition:{...(release.payload.composition as object),registryVersion:'future'}}}));
  assert.equal(canonicalJson(release),before);
});
