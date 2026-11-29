/** Issue 14: synthetic two-tenant active-pointer, moderation, SEO, and private-draft tests.
 * This is explicitly NOT real MongoDB concurrency, DNS/TLS or CDN evidence. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {FakeMongoDatabase} from '../../src/testing/mongo-fake.ts';
import {FakeMongoTransactionRunner} from '../../src/testing/mongo-transactions.ts';
import {INDEX_MANIFEST} from '../../src/infrastructure/mongodb/manifest.ts';
import {MongoPublicationWorkspace} from '../../src/infrastructure/mongodb/publication-workspace.ts';
import {MongoTenancyRepository} from '../../src/infrastructure/mongodb/tenancy-repository.ts';
import {MongoContentRepository} from '../../src/infrastructure/mongodb/content-repository.ts';
import {parseCreationCommand} from '../../src/domain/tenancy/commands.ts';
import {parseCanonicalSlug} from '../../src/shared/domain/validation.ts';
import {parsePublicRoute} from '../../src/domain/tenancy/routing.ts';
import {parseAccountId,parseSessionId} from '../../src/shared/domain/identifiers.ts';
import {publicContentFromRelease,findInPublicSearch} from '../../src/domain/delivery/public-artifacts.ts';
import type {AuthenticatedActor} from '../../src/domain/identity/contracts.ts';
import type {AccountRecord,SessionRecord,ModerationPolicyRecord,DraftRecord} from '../../src/domain/persistence/models.ts';
const NOW=new Date('2026-11-28T12:00:00.000Z'),ORIGIN='https://aaroophan.dev';
async function setup(){
  const db=new FakeMongoDatabase();
  for(const ix of INDEX_MANIFEST)await db.collection(ix.collection).createIndex(ix.keys,{name:ix.name,
    ...(ix.unique?{unique:true}:{}),...(ix.partialFilterExpression?{partialFilterExpression:ix.partialFilterExpression}:{})});
  const tx=new FakeMongoTransactionRunner(db);
  const tenancy=new MongoTenancyRepository(db,tx,()=>new Date(NOW));
  const content=new MongoContentRepository(db,tx,()=>new Date(NOW));
  const publication=new MongoPublicationWorkspace(db,tx,'synthetic-fixture-only-1234567890-secret',ORIGIN,
    {revalidate:async()=>({verified:false})},()=>new Date(NOW));
  async function actor():Promise<AuthenticatedActor>{
    const accountId=parseAccountId(randomUUID()),sessionId=parseSessionId(randomUUID()),sessionLookupId=randomUUID();
    await db.collection<AccountRecord>('accounts').insertOne({accountId,status:'active',displayName:'Synthetic Author',
      preferredLocale:'en',platformRoles:['user'],securityVersion:1,createdAt:NOW.toISOString(),updatedAt:NOW.toISOString(),schemaVersion:1});
    await db.collection<SessionRecord>('sessions').insertOne({sessionId,accountId,sessionLookupId,verifierHash:'fake',
      securityVersion:1,createdAt:NOW,authenticatedAt:NOW,lastSeenAt:NOW,
      idleExpiresAt:new Date(NOW.getTime()+3600000),absoluteExpiresAt:new Date(NOW.getTime()+86400000),
      expiresAt:new Date(NOW.getTime()+86400000),authProvider:'github',schemaVersion:1});
    return {accountId,sessionId,sessionLookupId,securityVersion:1,authProvider:'github',authenticatedAt:NOW};
  }
  const a=await actor(),b=await actor();
  const create=async(who:AuthenticatedActor,slug:string)=>tenancy.create(who,parseCreationCommand({slug,
    displayName:'Synthetic Engineer',identityLabel:'Engineer',introduction:'Synthetic public intro',
    templatePreset:'signature',firstProject:{title:'Safe Project',summary:'Work in distributed systems'}}),randomUUID(),ORIGIN);
  const pa=await create(a,'issue14-first'),pb=await create(b,'issue14-second');
  const route=(path:string)=>{const x=parsePublicRoute(path);if(!x)throw new Error('INVALID_TEST_ROUTE');return x;};
  const resolve=(slug:string,path='/',form:'path'|'subdomain'='path')=>
    tenancy.resolvePublic(parseCanonicalSlug(slug),route(path),form,ORIGIN);
  return {db,tenancy,content,publication,a,b,pa,pb,resolve};
}
async function approveFirstProject(f:Awaited<ReturnType<typeof setup>>){
  const source=await f.content.getOwnedEditableDraft(f.a,f.pa.portfolioId);
  const fields=source.contentCollections[0] as {items:{contentId:string;ownerVisibility:string;searchable:boolean;publicFieldIds:string[]}[]};
  const id=fields.items[0].contentId;
  const snapshot={schemaVersion:1,rendererVersion:source.rendererVersion,profile:source.profile,
    sections:source.sections,collectionDefinitions:source.collectionDefinitions,
    contentCollections:source.contentCollections.map((c,i)=>i===0?{...c,items:c.items.map(item=>({
      ...item,ownerVisibility:'public_candidate',searchable:true,publicFieldIds:['title','summary']}))}:c),
    nodes:source.nodes,theme:source.theme,navigation:source.navigation,seo:source.seo,
    aiApprovals:source.aiApprovals,mediaRefs:source.mediaRefs};
  const out=await f.content.putContent(f.a,f.pa.portfolioId,snapshot,0,'issue14-project-approval');
  assert.equal(out.kind,'saved');return id;
}
test('14.1 unpublished tenant denies homepage; publishing uses one active immutable release',async()=>{
  const f=await setup();assert.equal((await f.resolve('issue14-first')).kind,'not_found');
  const published=await f.publication.publish(f.a,f.pa.portfolioId,0,'issue14-first-pub');
  assert.ok(published.releaseId);
  const pub=await f.resolve('issue14-first');assert.equal(pub.kind,'allowed');
  if(pub.kind==='allowed'){
    assert.equal(pub.release.releaseId,published.releaseId);
    assert.equal(pub.robots,'noindex');
    assert.equal(publicContentFromRelease(pub.release).profile.displayName,'Synthetic Engineer');
    assert.equal(pub.navigationPath,'/issue14-first');
    assert.equal(pub.canonicalUrl,ORIGIN+'/issue14-first');
  }
  assert.equal(f.db.inspect('releases').entries.length,1);
});
test('14.3 project is invisible before owner approval, then published project has own exact route',async()=>{
  const f=await setup();assert.equal((await f.resolve('issue14-first','/projects/safe-project')).kind,'not_found');
  const id=await approveFirstProject(f);
  const outcome=await f.publication.publish(f.a,f.pa.portfolioId,1,'issue14-project-public');
  const route=await f.resolve('issue14-first','/projects/safe-project','subdomain');
  assert.equal(route.kind,'allowed');if(route.kind==='allowed'){
    assert.equal(route.canonicalUrl,ORIGIN+'/issue14-first/projects/safe-project');
    assert.equal(route.navigationPath,'/projects/safe-project');
    assert.equal(route.release.releaseId,outcome.releaseId);
    assert.equal(publicContentFromRelease(route.release).items[0]?.contentId,id);
  }
  assert.equal((await f.resolve('issue14-first','/projects/unpublished')).kind,'not_found');
  assert.equal((await f.resolve('issue14-second','/projects/safe-project')).kind,'not_found');
});
test('14.5 owner SEO draft opt-in requires publishing; unlisted suppresses indexing and sitemap',async()=>{
  const f=await setup();await f.publication.publish(f.a,f.pa.portfolioId,0,'issue14-noindex-publication');
  assert.equal((await f.resolve('issue14-first')).kind,'allowed');
  let initial=await f.resolve('issue14-first');assert.equal(initial.kind,'allowed');
  if(initial.kind==='allowed')assert.equal(initial.robots,'noindex');
  const modified=await f.content.putSeo(f.a,f.pa.portfolioId,{indexingEnabled:true,title:'Synthetic new title'},0,'issue14-seo-0001');
  assert.equal(modified.kind,'saved');
  const still=await f.resolve('issue14-first');if(still.kind==='allowed')assert.equal(still.robots,'noindex');
  const released=await f.publication.publish(f.a,f.pa.portfolioId,1,'issue14-indexed-release');
  const after=await f.resolve('issue14-first');assert.equal(after.kind,'allowed');
  if(after.kind==='allowed'){
    assert.equal(after.robots,'index');assert.equal(after.release.releaseId,released.releaseId);
    assert.equal(after.release.seoArtifact.title,'Synthetic new title');
  }
  assert.ok((await f.tenancy.publicSitemap(ORIGIN)).some(row=>row.url===ORIGIN+'/issue14-first'));
  const p=await f.tenancy.changePolicy(f.a,f.pa.portfolioId,'visibility',0,'unlisted');
  assert.equal(p.visibility,'unlisted');
  const unlisted=await f.resolve('issue14-first');assert.equal(unlisted.kind,'allowed');
  if(unlisted.kind==='allowed')assert.equal(unlisted.robots,'noindex');
  assert.ok(!(await f.tenancy.publicSitemap(ORIGIN)).some(row=>row.url===ORIGIN+'/issue14-first'));
  assert.equal(f.db.inspect('releases').entries.length,2);
});
test('14.6/14.8 warm live policy disables public responses without destroying immutable release',async()=>{
  const f=await setup();await f.publication.publish(f.a,f.pa.portfolioId,0,'issue14-disable-pub');
  assert.equal((await f.resolve('issue14-first')).kind,'allowed');
  await f.tenancy.changePolicy(f.a,f.pa.portfolioId,'disable',0);
  assert.equal((await f.resolve('issue14-first')).kind,'not_found');
  assert.equal((await f.resolve('issue14-first','/search')).kind,'not_found');
  assert.equal(f.db.inspect('releases').entries.length,1);
});
test('14.7 current content-level moderation removes project, search and detail only',async()=>{
  const f=await setup(),id=await approveFirstProject(f);
  await f.publication.publish(f.a,f.pa.portfolioId,1,'issue14-moderation-pub');
  const warm=await f.resolve('issue14-first');assert.equal(warm.kind,'allowed');
  if(warm.kind==='allowed')assert.equal(findInPublicSearch(publicContentFromRelease(warm.release).searchIndex,'Safe Project').length,1);
  const moderation:ModerationPolicyRecord={policyId:'synthetic_content_moderation',portfolioId:f.pa.portfolioId,
    issuedByAdminAccountId:f.b.accountId,scope:'content_item',targetId:id,effect:'deny_public',reasonCode:'REVIEW',
    active:true,issuedAt:NOW.toISOString(),securityVersion:1,schemaVersion:1};
  await f.db.collection<ModerationPolicyRecord>('moderationPolicies').insertOne(moderation);
  const after=await f.resolve('issue14-first');assert.equal(after.kind,'allowed');
  if(after.kind==='allowed'){
    const model=publicContentFromRelease(after.release,{contentIds:after.suppressedContentIds});
    assert.equal(model.items.length,0);
    assert.equal(findInPublicSearch(model.searchIndex,'Safe Project').length,0);
  }
  assert.equal((await f.resolve('issue14-first','/projects/safe-project')).kind,'not_found');
  assert.equal((await f.resolve('issue14-first','/search')).kind,'allowed');
  assert.equal(f.db.inspect('releases').entries.length,1);
});
test('14.7/14.10 wrong-tenant mutation cannot change SEO draft or active release',async()=>{
  const f=await setup();
  await assert.rejects(f.content.putSeo(f.b,f.pa.portfolioId,{indexingEnabled:true},0,'issue14-cross-tenant'),
    e=>!!e&&typeof e==='object'&&'code' in e&&(e as {code:string}).code==='CONTENT_NOT_FOUND');
  const d=await f.db.collection<DraftRecord>('drafts').findOne({portfolioId:f.pa.portfolioId});
  assert.equal(d?.revision,0);
  assert.equal(d?.seo.indexingEnabled,false);
  assert.equal(f.db.inspect('releases').entries.length,0);
});
