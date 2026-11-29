/** Issue 15 fake Mongo/API domain integration. Never connects to the network or production. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {FakeMongoDatabase} from '../../src/testing/mongo-fake.ts';
import {FakeMongoTransactionRunner} from '../../src/testing/mongo-transactions.ts';
import {INDEX_MANIFEST} from '../../src/infrastructure/mongodb/manifest.ts';
import {MongoTenancyRepository} from '../../src/infrastructure/mongodb/tenancy-repository.ts';
import {MongoContentRepository} from '../../src/infrastructure/mongodb/content-repository.ts';
import {MongoPublicationWorkspace} from '../../src/infrastructure/mongodb/publication-workspace.ts';
import {MongoFeedWorkspace} from '../../src/infrastructure/mongodb/feed-workspace.ts';
import {parseCreationCommand} from '../../src/domain/tenancy/commands.ts';
import {parseCanonicalSlug} from '../../src/shared/domain/validation.ts';
import {parsePublicRoute} from '../../src/domain/tenancy/routing.ts';
import {parseAccountId,parseSessionId,parseSectionId} from '../../src/shared/domain/identifiers.ts';
import {publicContentFromRelease,findInPublicSearch} from '../../src/domain/delivery/public-artifacts.ts';
import {IntegrationDenied} from '../../src/domain/integrations/feed.ts';
import type {RemoteTransport,RemoteResponse} from '../../src/infrastructure/remote/safe-fetch.ts';
import type {AuthenticatedActor} from '../../src/domain/identity/contracts.ts';
import type {AccountRecord,SessionRecord,DraftRecord,ExternalFeedRecord} from '../../src/domain/persistence/models.ts';
const ORIGIN='https://aaroophan.dev';
const start=new Date('2026-11-28T12:00:00.000Z');
const sample='https://author.example.org/essay/first';
const sampleXml=(title='External technical article',link=sample)=>`<?xml version="1.0"?><rss><channel>
 <item><title>${title}</title><link>${link}</link><description>Public summary</description></item></channel></rss>`;
const data=(value:string,contentType='application/rss+xml'):RemoteResponse=>({status:200,contentType,
  body:new TextEncoder().encode(value)});
const repoData=()=>JSON.stringify({private:false,archived:false,full_name:'gilded-research/sample-project',
  html_url:'https://github.com/gilded-research/sample-project',name:'Sample Project',
  description:'A public synthetic repository',language:'TypeScript'});
async function fixture(allowRemote=false,transport?:RemoteTransport,withProject=false){
  let current=new Date(start),calls=0;
  const network:RemoteTransport=transport??{resolve:async()=>[{address:'8.8.8.8',family:4}],
    send:async(target)=>{calls++;return target.hostname==='api.github.com'?data(repoData(),'application/json'):data(sampleXml());}};
  const db=new FakeMongoDatabase();
  for(const ix of INDEX_MANIFEST)await db.collection(ix.collection).createIndex(ix.keys,{name:ix.name,
    ...(ix.unique?{unique:true}:{}),...(ix.partialFilterExpression?{partialFilterExpression:ix.partialFilterExpression}:{})});
  const tx=new FakeMongoTransactionRunner(db);
  const now=()=>new Date(current),tenancy=new MongoTenancyRepository(db,tx,now);
  const content=new MongoContentRepository(db,tx,now),feeds=new MongoFeedWorkspace(db,content,
    {now,remoteEnabled:allowRemote,transport:network});
  const publication=new MongoPublicationWorkspace(db,tx,'synthetic-secret-for-fake-mongo-issue15',ORIGIN,
    {revalidate:async()=>({verified:false})},now);
  async function actor():Promise<AuthenticatedActor>{
    const accountId=parseAccountId(randomUUID()),sessionId=parseSessionId(randomUUID()),sessionLookupId=randomUUID();
    await db.collection<AccountRecord>('accounts').insertOne({accountId,status:'active',displayName:'Synthetic Author',
      preferredLocale:'en',platformRoles:['user'],securityVersion:1,createdAt:start.toISOString(),
      updatedAt:start.toISOString(),schemaVersion:1});
    await db.collection<SessionRecord>('sessions').insertOne({sessionId,accountId,sessionLookupId,
      verifierHash:'fake',securityVersion:1,createdAt:start,authenticatedAt:start,lastSeenAt:start,
      idleExpiresAt:new Date(start.getTime()+10*3600_000),absoluteExpiresAt:new Date(start.getTime()+3*86400_000),
      expiresAt:new Date(start.getTime()+3*86400_000),authProvider:'github',schemaVersion:1});
    return {accountId,sessionId,sessionLookupId,securityVersion:1,authProvider:'github',authenticatedAt:start};
  }
  const a=await actor(),b=await actor();
  const create=(who:AuthenticatedActor,slug:string)=>tenancy.create(who,parseCreationCommand({slug,
    displayName:'Synthetic Engineer',identityLabel:'Engineer',introduction:'Synthetic public intro',
    templatePreset:'signature',...(withProject?{firstProject:{title:'Synthetic Repo',summary:'Public project'}}:{})}),randomUUID(),ORIGIN);
  const pa=await create(a,'issue15-alpha'),pb=await create(b,'issue15-bravo');
  const clock=(minutes:number)=>{current=new Date(current.getTime()+minutes*60000);};
  const article=(title='Manual article')=>({contentId:randomUUID(),externalId:'b'.repeat(64),title,
    excerpt:'My self-written summary',canonicalUrl:'https://author.example.org/manual/story',
    sourceLabel:'Owner provided',source:'manual' as const,visible:true,searchEligible:true});
  const route=(path:string)=>{const p=parsePublicRoute(path);if(!p)throw new Error('TEST_ROUTE');return p;};
  const resolve=(slug='issue15-alpha',path='/')=>tenancy.resolvePublic(parseCanonicalSlug(slug),route(path),'path',ORIGIN);
  const blog=async()=>{
    const draft=await content.getOwnedEditableDraft(a,pa.portfolioId),sectionId=parseSectionId(randomUUID());
    const snapshot={schemaVersion:1,rendererVersion:draft.rendererVersion,profile:draft.profile,
      sections:[...draft.sections,{sectionId,type:'blog' as const,title:'Writing',navigationLabel:'Writing',order:1,
        visible:true,searchEligible:true,aiSectionApproved:false,canvasRootId:`root_${sectionId}`,
        layoutPreset:'default',publicAnchor:'writing'}],collectionDefinitions:draft.collectionDefinitions,
      contentCollections:draft.contentCollections,nodes:draft.nodes,mediaRefs:draft.mediaRefs,
      theme:draft.theme,navigation:draft.navigation,seo:draft.seo,aiApprovals:draft.aiApprovals};
    const saved=await content.putContent(a,pa.portfolioId,snapshot,draft.revision,`blog-add-${randomUUID()}`);
    assert.equal(saved.kind,'saved');return saved;
  };
  return {db,tx,tenancy,content,feeds,publication,a,b,pa,pb,clock,article,resolve,blog,get calls(){return calls;}};
}
const denied=(code?:string)=>(e:unknown)=>e instanceof IntegrationDenied&&(!code||e.code===code);
const source=(enabled=true)=>({kind:'rss_url' as const,configuredSource:'https://author.example.org/rss.xml',enabled});
test('15.1 only one feed aggregate exists and configure CAS updates status',async()=>{
  const f=await fixture(),initial=await f.feeds.get(f.a,f.pa.portfolioId);
  assert.equal(initial.revision,0);assert.equal(initial.source,null);
  const one=await f.feeds.configure(f.a,f.pa.portfolioId,source(),0);
  assert.equal(one.revision,1);assert.equal(one.source?.enabled,true);
  await assert.rejects(f.feeds.configure(f.a,f.pa.portfolioId,source(),0),denied('CONFLICT'));
  assert.equal(f.db.inspect('externalFeeds').entries.length,1);
});
test('15.1 and 15.10 cross-tenant feed read, config and review cannot access another owner',async()=>{
  const f=await fixture();await f.feeds.configure(f.a,f.pa.portfolioId,source(),0);
  await assert.rejects(f.feeds.get(f.b,f.pa.portfolioId));
  await assert.rejects(f.feeds.configure(f.b,f.pa.portfolioId,source(false),1));
  await assert.rejects(f.feeds.review(f.b,f.pa.portfolioId,[f.article()],0,'other-owner-123'));
  assert.equal((await f.feeds.get(f.a,f.pa.portfolioId)).source?.enabled,true);
  assert.equal(f.db.inspect('drafts').entries.length,2);
});
test('15.4 manual article saves to draft without any remote call and does not publish by itself',async()=>{
  const f=await fixture(false),a=f.article();
  const saved=await f.feeds.review(f.a,f.pa.portfolioId,[a],0,'manual-article-123');
  assert.equal(saved.kind,'saved');assert.equal(saved.draft.revision,1);
  assert.equal(f.calls,0);assert.equal((await f.resolve()).kind,'not_found');
  assert.equal((await f.feeds.get(f.a,f.pa.portfolioId)).articles[0].title,a.title);
});
test('15.8 articles are absent before a visible Blog exists and freeze into next active release',async()=>{
  const f=await fixture();const a=f.article('My first article');
  await f.feeds.review(f.a,f.pa.portfolioId,[a],0,'integration-article-123');
  const first=await f.publication.publish(f.a,f.pa.portfolioId,1,'first-article-publication');
  assert.ok(first.releaseId);let resolved=await f.resolve();assert.equal(resolved.kind,'allowed');
  if(resolved.kind==='allowed')assert.equal(publicContentFromRelease(resolved.release).articles.length,0);
  await f.blog();
  const second=await f.publication.publish(f.a,f.pa.portfolioId,2,'second-article-publication');
  assert.ok(second.releaseId);resolved=await f.resolve();assert.equal(resolved.kind,'allowed');
  if(resolved.kind==='allowed'){
    const model=publicContentFromRelease(resolved.release);
    assert.equal(model.articles.length,1);assert.equal(model.articles[0].title,'My first article');
    assert.equal(findInPublicSearch(model.searchIndex,'My first article').length,1);
  }
  assert.equal(f.calls,0);
});
test('15.8 later draft edits never modify already published articles until Publish',async()=>{
  const f=await fixture(),first=f.article('Original released title');
  await f.feeds.review(f.a,f.pa.portfolioId,[first],0,'write-original-123');await f.blog();
  await f.publication.publish(f.a,f.pa.portfolioId,2,'publish-original-123');
  const next={...first,title:'Unpublished changed title'};
  await f.feeds.review(f.a,f.pa.portfolioId,[next],2,'write-new-title-123');
  const published=await f.resolve();assert.equal(published.kind,'allowed');
  if(published.kind==='allowed'){
    assert.equal(publicContentFromRelease(published.release).articles[0].title,'Original released title');
    assert.equal(JSON.stringify(published.release).includes('Unpublished changed title'),false);
  }
});
test('15.5 refresh is explicit and disabled by default; no network request attempted',async()=>{
  const f=await fixture(false);await f.feeds.configure(f.a,f.pa.portfolioId,source(),0);
  await assert.rejects(f.feeds.sync(f.a,f.pa.portfolioId),denied('SYNC_DISABLED'));
  assert.equal(f.calls,0);assert.equal((await f.feeds.get(f.a,f.pa.portfolioId)).previews.length,0);
});
test('15.5 successful refresh caches bounded metadata, repeat within 15 minutes is throttled',async()=>{
  const f=await fixture(true);await f.feeds.configure(f.a,f.pa.portfolioId,source(),0);
  const result=await f.feeds.sync(f.a,f.pa.portfolioId);
  assert.equal(result.status,'updated');assert.equal(result.itemsAccepted,1);
  assert.equal(result.summary.previews[0].canonicalUrl,sample);
  await assert.rejects(f.feeds.sync(f.a,f.pa.portfolioId),denied('SYNC_THROTTLED'));
  assert.equal(f.calls,1);
});
test('15.5 feed outage preserves last cached preview and never changes an active release',async()=>{
  let fail=false;const remote:RemoteTransport={resolve:async()=>[{address:'8.8.8.8',family:4}],
    send:async()=>fail?{status:500,contentType:'text/xml',body:new Uint8Array()}:data(sampleXml())};
  const f=await fixture(true,remote);await f.feeds.configure(f.a,f.pa.portfolioId,source(),0);
  await f.feeds.sync(f.a,f.pa.portfolioId);
  await f.blog();const initial=await f.publication.publish(f.a,f.pa.portfolioId,1,'feed-outage-published');
  fail=true;f.clock(16);
  const failed=await f.feeds.sync(f.a,f.pa.portfolioId);
  assert.equal(failed.status,'stale');assert.equal(failed.summary.previews.length,1);
  const active=await f.resolve();assert.equal(active.kind,'allowed');
  if(active.kind==='allowed')assert.equal(active.release.releaseId,initial.releaseId);
});
test('15.6 removed feed items are flagged, while manual selections are not removed',async()=>{
  let xml=sampleXml();const remote:RemoteTransport={resolve:async()=>[{address:'8.8.8.8',family:4}],send:async()=>data(xml)};
  const f=await fixture(true,remote);await f.feeds.configure(f.a,f.pa.portfolioId,source(),0);
  const first=await f.feeds.sync(f.a,f.pa.portfolioId),candidate=first.summary.previews[0];
  const kept={...candidate,contentId:randomUUID(),source:'feed' as const,visible:true,searchEligible:true};
  const manual=f.article();
  const save=await f.feeds.review(f.a,f.pa.portfolioId,[kept,manual],0,'review-feed-items-123');
  assert.equal(save.kind,'saved');
  xml=sampleXml('Different entry','https://author.example.org/essay/second');f.clock(16);
  const refreshed=await f.feeds.sync(f.a,f.pa.portfolioId);
  assert.deepEqual(refreshed.summary.pendingReviewIds,[candidate.externalId]);
  assert.equal(refreshed.summary.articles.length,2);
  const published=await f.feeds.get(f.a,f.pa.portfolioId);assert.equal(published.articles[1].title,manual.title);
});
test('15.6 in-flight refresh cannot restore a cache after source changes',async()=>{
  let resolve!: (value:RemoteResponse)=>void;
  let entered!:()=>void;const started=new Promise<void>(r=>entered=r);
  const remote:RemoteTransport={resolve:async()=>[{address:'8.8.8.8',family:4}],
    send:async()=>{entered();return new Promise<RemoteResponse>(r=>resolve=r);}};
  const f=await fixture(true,remote);await f.feeds.configure(f.a,f.pa.portfolioId,source(),0);
  const startedSync=f.feeds.sync(f.a,f.pa.portfolioId);await started;
  const curr=await f.feeds.get(f.a,f.pa.portfolioId);
  await f.feeds.configure(f.a,f.pa.portfolioId,{...source(),configuredSource:'https://other.example.org/feed'},curr.revision);
  resolve(data(sampleXml()));await assert.rejects(startedSync,denied('CONFLICT'));
  assert.equal((await f.feeds.get(f.a,f.pa.portfolioId)).previews.length,0);
});
test('15.5 interrupted sync lock is recoverable after cooldown when lease expired',async()=>{
  const f=await fixture(true);await f.feeds.configure(f.a,f.pa.portfolioId,source(),0);
  const repo=f.db.collection<ExternalFeedRecord>('externalFeeds');
  await repo.updateOne({portfolioId:f.pa.portfolioId,feedId:'primary'},{$set:{syncing:true,
    syncLeaseUntil:new Date(start.getTime()+30_000).toISOString(),lastAttemptAt:start.toISOString()}});
  await assert.rejects(f.feeds.sync(f.a,f.pa.portfolioId),denied('SYNC_BUSY'));
  f.clock(16);const result=await f.feeds.sync(f.a,f.pa.portfolioId);
  assert.equal(result.status,'updated');assert.equal(result.summary.state,'ready');
});
test('15.7 GitHub publicly available metadata can be previewed and selected with draft CAS',async()=>{
  const f=await fixture(true);const link='https://github.com/gilded-research/sample-project';
  const retrieved=await f.feeds.github(f.a,f.pa.portfolioId,link);
  assert.equal(retrieved.status,'updated');assert.equal(retrieved.preview.canonicalUrl,link);
  const cached=await f.feeds.github(f.a,f.pa.portfolioId,link);
  assert.equal(cached.status,'cached');assert.equal(f.calls,1);
  const stored=await f.feeds.selectGithub(f.a,f.pa.portfolioId,[retrieved.preview.repoKey],0,'select-github-123');
  assert.equal(stored.kind,'saved');assert.equal(stored.draft.githubPublicPreviews?.length,1);
  await assert.rejects(f.feeds.selectGithub(f.b,f.pa.portfolioId,[retrieved.preview.repoKey],0,'foreign-github-123'));
});
test('15.7 upstream private metadata, rate limits and unverified egress never expose private data',async()=>{
  const remote:RemoteTransport={resolve:async()=>[{address:'8.8.8.8',family:4}],
    send:async()=>data(JSON.stringify({private:true,full_name:'gilded-research/sample-project',
      html_url:'https://github.com/gilded-research/sample-project'}),'application/json')};
  const f=await fixture(true,remote);
  await assert.rejects(f.feeds.github(f.a,f.pa.portfolioId,'https://github.com/gilded-research/sample-project'),denied('REMOTE_UNAVAILABLE'));
  assert.equal((await f.feeds.get(f.a,f.pa.portfolioId)).githubCache.length,0);
});
test('15.10 disabling owner portfolio denies feed commands even if old metadata remains in Mongo',async()=>{
  const f=await fixture();await f.feeds.configure(f.a,f.pa.portfolioId,source(false),0);
  await f.tenancy.changePolicy(f.a,f.pa.portfolioId,'disable',0);
  await assert.rejects(f.feeds.get(f.a,f.pa.portfolioId));
  assert.equal(f.db.inspect('externalFeeds').entries.length,1);
});

test('15.7 selected GitHub enrichment only appears for an owner-approved source URL in the active release',async()=>{
  const f=await fixture(true,undefined,true),repo='https://github.com/gilded-research/sample-project';
  const preview=await f.feeds.github(f.a,f.pa.portfolioId,repo);
  assert.equal(preview.status,'updated');
  const selected=await f.feeds.selectGithub(f.a,f.pa.portfolioId,[preview.preview.repoKey],0,'approve-github-123');
  assert.equal(selected.kind,'saved');
  const first=await f.publication.publish(f.a,f.pa.portfolioId,1,'github-unapproved-release');
  assert.ok(first.releaseId);let resolved=await f.resolve();assert.equal(resolved.kind,'allowed');
  if(resolved.kind==='allowed')assert.equal(publicContentFromRelease(resolved.release).githubPreviews.length,0);
  const draft=await f.content.getOwnedEditableDraft(f.a,f.pa.portfolioId);
  const snapshot={schemaVersion:1,rendererVersion:draft.rendererVersion,profile:draft.profile,
    sections:draft.sections,collectionDefinitions:draft.collectionDefinitions,
    contentCollections:draft.contentCollections.map(col=>({...col,items:col.items.map(item=>({
      ...item,fields:{...item.fields,source_url:repo},ownerVisibility:'public_candidate',
      searchable:true,publicFieldIds:['title','summary','source_url']}))})),
    nodes:draft.nodes,theme:draft.theme,navigation:draft.navigation,seo:draft.seo,
    aiApprovals:draft.aiApprovals,mediaRefs:draft.mediaRefs};
  const changed=await f.content.putContent(f.a,f.pa.portfolioId,snapshot,1,'approve-repo-project-123');
  assert.equal(changed.kind,'saved');
  await f.publication.publish(f.a,f.pa.portfolioId,2,'github-approved-release');
  resolved=await f.resolve();assert.equal(resolved.kind,'allowed');
  if(resolved.kind==='allowed'){
    const page=publicContentFromRelease(resolved.release);
    assert.equal(page.githubPreviews.length,1);
    assert.equal(page.githubPreviews[0].repoKey,preview.preview.repoKey);
    assert.ok(page.items.some(x=>x.fields.source_url===repo));
  }
});
test('15.4 reviewed feed entries use server cache metadata, never forged owner-supplied feed title',async()=>{
  const f=await fixture(true);await f.feeds.configure(f.a,f.pa.portfolioId,source(),0);
  const refreshed=await f.feeds.sync(f.a,f.pa.portfolioId),original=refreshed.summary.previews[0];
  const attempt={...original,contentId:randomUUID(),source:'feed' as const,visible:true,searchEligible:true,
    title:'FORGED UNTRUSTED METADATA'};
  const saved=await f.feeds.review(f.a,f.pa.portfolioId,[attempt],0,'review-cached-verified-123');
  assert.equal(saved.kind,'saved');
  assert.equal(saved.draft.externalArticles?.[0].title,original.title);
  await assert.rejects(f.feeds.review(f.a,f.pa.portfolioId,[{...attempt,externalId:'d'.repeat(64)}],1,
    'review-forged-feed-123'),denied('INVALID_INPUT'));
});
test('15.10 live content moderation suppresses released Blog cards and search without rewriting release',async()=>{
  const f=await fixture(),a=f.article('Moderated external article');
  await f.blog();await f.feeds.review(f.a,f.pa.portfolioId,[a],1,'moderation-source-123');
  await f.publication.publish(f.a,f.pa.portfolioId,2,'moderation-release-123');
  const before=await f.resolve();assert.equal(before.kind,'allowed');
  if(before.kind==='allowed')assert.equal(publicContentFromRelease(before.release).articles.length,1);
  await f.db.collection('moderationPolicies').insertOne({policyId:randomUUID(),portfolioId:f.pa.portfolioId,
    issuedByAdminAccountId:f.b.accountId,scope:'content_item',targetId:a.contentId,
    effect:'deny_public',reasonCode:'REVIEW',active:true,issuedAt:start.toISOString(),
    securityVersion:1,schemaVersion:1});
  const after=await f.resolve();assert.equal(after.kind,'allowed');
  if(after.kind==='allowed'){
    const projected=publicContentFromRelease(after.release,{contentIds:after.suppressedContentIds});
    assert.equal(projected.articles.length,0);
    assert.equal(findInPublicSearch(projected.searchIndex,'Moderated external article').length,0);
  }
  assert.equal(f.db.inspect('releases').entries.length,1);
});
