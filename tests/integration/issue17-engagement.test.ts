/** Issue 17 actor-scoped MongoDB, public live-policy and abuse-boundary synthetic integration.
 * No real provider sockets, cookies, visitor records, or production data. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {FakeMongoDatabase} from '../../src/testing/mongo-fake.ts';
import {FakeMongoTransactionRunner} from '../../src/testing/mongo-transactions.ts';
import {INDEX_MANIFEST} from '../../src/infrastructure/mongodb/manifest.ts';
import {MongoTenancyRepository} from '../../src/infrastructure/mongodb/tenancy-repository.ts';
import {MongoPublicationWorkspace} from '../../src/infrastructure/mongodb/publication-workspace.ts';
import {MongoContentRepository} from '../../src/infrastructure/mongodb/content-repository.ts';
import {MongoEngagementWorkspace} from '../../src/infrastructure/mongodb/engagement-workspace.ts';
import {RedisEngagementAdmission} from '../../src/infrastructure/engagement/redis-admission.ts';
import {parseContactSubmission,parseInteraction,EngagementDenied} from '../../src/domain/engagement/contracts.ts';
import {parseCreationCommand} from '../../src/domain/tenancy/commands.ts';
import {parseAccountId,parseSessionId} from '../../src/shared/domain/identifiers.ts';
import {parseCanonicalSlug} from '../../src/shared/domain/validation.ts';
import {parsePublicRoute} from '../../src/domain/tenancy/routing.ts';
import type {AuthenticatedActor} from '../../src/domain/identity/contracts.ts';
import type {AccountRecord,SessionRecord,PortfolioRecord,DraftRecord,AnalyticsDailyRecord,ContactMessageRecord} from '../../src/domain/persistence/models.ts';
const NOW=new Date('2026-11-29T12:00:00.000Z'),ORIGIN='https://aaroophan.dev';
const input=parseContactSubmission({name:'Example Visitor',email:'VISITOR@example.com',message:'Hello!\nCould we discuss a software architecture project?',consentAcknowledged:true});
const denied=(code:EngagementDenied['code'])=>(e:unknown)=>e instanceof EngagementDenied&&e.code===code;
async function setup(){
  const db=new FakeMongoDatabase();
  for(const ix of INDEX_MANIFEST)await db.collection(ix.collection).createIndex(ix.keys,{name:ix.name,
    ...(ix.unique?{unique:true}:{}),...(ix.partialFilterExpression?{partialFilterExpression:ix.partialFilterExpression}:{})});
  const clock={now:new Date(NOW)},now=()=>new Date(clock.now);
  const tx=new FakeMongoTransactionRunner(db),tenancy=new MongoTenancyRepository(db,tx,now);
  const content=new MongoContentRepository(db,tx,now),engagement=new MongoEngagementWorkspace(db,tx,now);
  const publication=new MongoPublicationWorkspace(db,tx,'synthetic-only-secret-key-123456789011111',ORIGIN,
    {revalidate:async()=>({verified:false})},now);
  async function actor():Promise<AuthenticatedActor>{
    const accountId=parseAccountId(randomUUID()),sessionId=parseSessionId(randomUUID()),sessionLookupId=randomUUID();
    await db.collection<AccountRecord>('accounts').insertOne({accountId,status:'active',displayName:'Synthetic Owner',
      preferredLocale:'en',platformRoles:['user'],securityVersion:1,createdAt:NOW.toISOString(),updatedAt:NOW.toISOString(),schemaVersion:1});
    await db.collection<SessionRecord>('sessions').insertOne({sessionId,accountId,sessionLookupId,verifierHash:'synthetic',
      securityVersion:1,createdAt:NOW,authenticatedAt:NOW,lastSeenAt:NOW,
      idleExpiresAt:new Date(NOW.getTime()+3600000),absoluteExpiresAt:new Date(NOW.getTime()+86400000),
      expiresAt:new Date(NOW.getTime()+86400000),authProvider:'github',schemaVersion:1});
    return {accountId,sessionId,sessionLookupId,securityVersion:1,authProvider:'github',authenticatedAt:NOW};
  }
  const a=await actor(),b=await actor();
  const create=(who:AuthenticatedActor,slug:string)=>tenancy.create(who,parseCreationCommand({slug,
    displayName:'Synthetic Engineer',identityLabel:'Software Architect',
    introduction:'I design safe, testable information systems. My portfolio is a purely synthetic test.',
    templatePreset:'signature'}),randomUUID(),ORIGIN);
  const pa=await create(a,'issue17-alpha'),pb=await create(b,'issue17-bravo');
  const draft=(id=pa.portfolioId)=>db.collection<DraftRecord>('drafts').findOne({portfolioId:id});
  const control=(id=pa.portfolioId)=>db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:id});
  const seo=async(actor:AuthenticatedActor,id:string,options:Record<string,unknown>)=>{
    const d=await draft(id);assert.ok(d);
    return content.putSeo(actor,id as never,{indexingEnabled:true,...options},d.revision,`seo-${randomUUID()}`);};
  const publish=async(actor=a,id=pa.portfolioId)=>{
    const d=await draft(id);assert.ok(d);
    return publication.publish(actor,id,d.revision,`pub-${randomUUID()}`);};
  const live=async(slug='issue17-alpha')=>{
    const r=parsePublicRoute('/');assert.ok(r);
    const pub=await tenancy.resolvePublic(parseCanonicalSlug(slug),r,'path',ORIGIN);
    assert.equal(pub.kind,'allowed');if(pub.kind!=='allowed')throw new Error('EXPECTED_ALLOWED_RELEASE');return pub;};
  const enable=async(actor=a,id=pa.portfolioId,patch={contactEnabled:true,directoryEnabled:true,publicStatisticsEnabled:true})=>{
    const p=await control(id);assert.ok(p);return engagement.configure(actor,id,p.securityVersion,patch);};
  return {db,tx,now,clock,tenancy,content,publication,engagement,a,b,pa,pb,draft,control,seo,publish,live,enable};
}
test('17.1 all new portfolio contact and discovery controls default to OFF even after Publish',async()=>{
  const f=await setup();await f.publish();const p=await f.control();assert.ok(p);
  assert.equal(p.contactEnabled,false);assert.equal(p.directoryEnabled,false);
  assert.equal(p.publicStatisticsEnabled,false);
  const live=await f.live();assert.equal(live.contactEnabled,false);
  assert.deepEqual((await f.tenancy.searchDirectory(ORIGIN,{query:'',tag:'',cursor:null,limit:12})).items,[]);
  await assert.rejects(f.engagement.submit(live,input,randomUUID(),'contact-test-secret-key-1234567890123456'),denied('NOT_FOUND'));
});
test('17.3 owner-scoped preferences reject forged actor without audit/control side effects',async()=>{
  const f=await setup();const p=await f.control();assert.ok(p);
  const before=f.db.inspect('auditEvents').entries.length;
  await assert.rejects(f.engagement.configure(f.b,f.pa.portfolioId,p.securityVersion,
    {contactEnabled:true,directoryEnabled:true,publicStatisticsEnabled:true}),denied('NOT_FOUND'));
  assert.equal((await f.control())?.securityVersion,p.securityVersion);
  assert.equal(f.db.inspect('auditEvents').entries.length,before);
  await assert.rejects(f.engagement.settings(f.b,f.pa.portfolioId),denied('NOT_FOUND'));
});
test('17.1 explicit contact toggle follows live policy while release bytes are unchanged',async()=>{
  const f=await setup();await f.publish();const early=await f.live();
  await f.enable();const enabled=await f.live();
  assert.equal(enabled.contactEnabled,true);assert.equal(enabled.release.releaseId,early.release.releaseId);
  const accepted=await f.engagement.submit(enabled,input,randomUUID(),'contact-test-secret-key-1234567890123456');
  assert.equal(accepted.accepted,true);assert.equal(f.db.inspect('contactMessages').entries.length,1);
  assert.equal(f.db.inspect('contactMessages').entries[0]?.body,input.message);
  assert.equal(JSON.stringify(f.db.inspect('contactMessages').entries).includes('visitor@example.com'),true);
  assert.equal(JSON.stringify(f.db.inspect('contactMessages').entries).includes('ipAddress'),false);
  assert.equal(JSON.stringify(f.db.inspect('contactMessages').entries).includes('chatTranscript'),false);
});
test('17.1 replay of same idempotency key is single durable message, conflicting body fails',async()=>{
  const f=await setup();await f.publish();await f.enable();const live=await f.live();const key=randomUUID();
  const saved=await f.engagement.submit(live,input,key,'contact-test-secret-key-1234567890123456');
  const repeat=await f.engagement.submit(live,input,key,'contact-test-secret-key-1234567890123456');
  assert.equal(saved.duplicate,false);assert.equal(repeat.duplicate,true);
  assert.equal(f.db.inspect('contactMessages').entries.length,1);
  await assert.rejects(f.engagement.submit(live,{...input,message:'Different private message'},key,
    'contact-test-secret-key-1234567890123456'),denied('CONFLICT'));
});
test('17.1 live disable blocks fresh and replayed contact without a new release',async()=>{
  const f=await setup();await f.publish();await f.enable();const old=await f.live(),key=randomUUID();
  await f.engagement.submit(old,input,key,'contact-test-secret-key-1234567890123456');
  const first=(await f.control())?.securityVersion;assert.ok(first);
  await f.engagement.configure(f.a,f.pa.portfolioId,first,
    {contactEnabled:false,directoryEnabled:false,publicStatisticsEnabled:false});
  assert.equal((await f.live()).contactEnabled,false);
  await assert.rejects(f.engagement.submit(old,input,key,'contact-test-secret-key-1234567890123456'),denied('UNAVAILABLE'));
  await assert.rejects(f.engagement.submit(await f.live(),input,randomUUID(),
    'contact-test-secret-key-1234567890123456'),denied('NOT_FOUND'));
});
test('17.3 single-message owner inbox, read, idempotent deletion and cross-tenant denial',async()=>{
  const f=await setup();await f.publish();await f.enable();const live=await f.live();
  await f.engagement.submit(live,input,randomUUID(),'contact-test-secret-key-1234567890123456');
  const list=await f.engagement.inbox(f.a,f.pa.portfolioId,20,null);assert.equal(list.items.length,1);
  assert.equal(JSON.stringify(list.items).includes('visitor@example.com'),false); // summary masks email/body
  const id=list.items[0].messageId;
  for(const method of ['inbox','inboxDetail','inboxRead','inboxDelete'] as const){
    await assert.rejects(method==='inbox'?f.engagement.inbox(f.b,f.pa.portfolioId,20,null):
      method==='inboxDetail'?f.engagement.inboxDetail(f.b,f.pa.portfolioId,id):
      method==='inboxRead'?f.engagement.inboxRead(f.b,f.pa.portfolioId,id):
      f.engagement.inboxDelete(f.b,f.pa.portfolioId,id),denied('NOT_FOUND'));
  }
  const detail=await f.engagement.inboxDetail(f.a,f.pa.portfolioId,id);
  assert.equal(detail.sender.email,'visitor@example.com');assert.equal(detail.body,input.message);
  assert.equal((await f.engagement.inboxRead(f.a,f.pa.portfolioId,id)).status,'read');
  assert.deepEqual(await f.engagement.inboxDelete(f.a,f.pa.portfolioId,id),{deleted:true});
  assert.deepEqual(await f.engagement.inboxDelete(f.a,f.pa.portfolioId,id),{deleted:true});
  assert.deepEqual((await f.engagement.inbox(f.a,f.pa.portfolioId,20,null)).items,[]);
});
test('17.4 contact expiry takes effect at exact deadline independent of TTL sweep',async()=>{
  const f=await setup();await f.publish();await f.enable();
  await f.engagement.submit(await f.live(),input,randomUUID(),'contact-test-secret-key-1234567890123456');
  const id=(await f.engagement.inbox(f.a,f.pa.portfolioId,20,null)).items[0]?.messageId;assert.ok(id);
  f.clock.now=new Date(NOW.getTime()+30*86400000);
  // Simulate a freshly authenticated owner after retention has elapsed.
  await f.db.collection<SessionRecord>('sessions').updateOne({accountId:f.a.accountId},
    {$set:{expiresAt:new Date(f.clock.now.getTime()+86400000),
      idleExpiresAt:new Date(f.clock.now.getTime()+3600000),
      absoluteExpiresAt:new Date(f.clock.now.getTime()+86400000)}});
  assert.equal((await f.engagement.inbox(f.a,f.pa.portfolioId,20,null)).items.length,0);
  await assert.rejects(f.engagement.inboxDetail(f.a,f.pa.portfolioId,id),denied('NOT_FOUND'));
  assert.equal(f.db.inspect('contactMessages').entries.length,1); // physical record still present
  assert.deepEqual(await f.engagement.reconcileExpired(f.pa.portfolioId,100),{deleted:1});
  assert.equal(f.db.inspect('contactMessages').entries.length,0);
});
test('17.3 audit insert failure rolls back live settings, stale version is a real conflict',async()=>{
  const f=await setup();let p=await f.control();assert.ok(p);
  f.db.inspect('auditEvents').failNextInsert=true;
  await assert.rejects(f.engagement.configure(f.a,f.pa.portfolioId,p.securityVersion,
    {contactEnabled:true,directoryEnabled:true,publicStatisticsEnabled:true}),denied('UNAVAILABLE'));
  assert.equal((await f.control())?.securityVersion,p.securityVersion);
  const settings=await f.enable();assert.equal(settings.securityVersion,p.securityVersion+1);
  await assert.rejects(f.engagement.configure(f.a,f.pa.portfolioId,p.securityVersion,
    {contactEnabled:false,directoryEnabled:false,publicStatisticsEnabled:false}),denied('CONFLICT'));
  p=await f.control();assert.ok(p);assert.equal(p.contactEnabled,true);
});
test('17.5 only aggregate day counters persist, and unapproved targets never create a counter',async()=>{
  const f=await setup();await f.publish();const live=await f.live();
  await f.engagement.recordInteraction(live,parseInteraction({event:'page_view'}));
  await f.engagement.recordInteraction(live,parseInteraction({event:'page_view'}));
  await assert.rejects(f.engagement.recordInteraction(live,parseInteraction({event:'project_open',
    target:{kind:'project',contentId:randomUUID()}})),denied('INVALID_INPUT'));
  await assert.rejects(f.engagement.recordInteraction(live,parseInteraction({event:'outbound_link_click',
    target:{kind:'link',url:'https://example.com/not-in-release'}})),denied('INVALID_INPUT'));
  const records=f.db.inspect('analyticsDaily').entries;assert.equal(records.length,1);assert.equal(records[0]?.count,2);
  assert.deepEqual(Object.keys(records[0]??{}).filter(k=>!['_id'].includes(k)).sort(),
    ['count','day','metricKey','portfolioId','schemaVersion','targetId','updatedAt'].sort());
  assert.equal(JSON.stringify(records).includes('visitor@example.com'),false);
  const owner=await f.engagement.ownerAnalytics(f.a,f.pa.portfolioId,30);
  assert.equal(owner.totals.page_view,2);assert.deepEqual(owner.daily.map(d=>d.day),['2026-11-29']);
});
test('17.5 analytics is denied when active release changes or moderation revokes original view',async()=>{
  const f=await setup();await f.publish();const live=await f.live();
  const p=await f.control();assert.ok(p);
  await f.db.collection<PortfolioRecord>('portfolios').updateOne({portfolioId:f.pa.portfolioId},{$set:{status:'suspended'}});
  await assert.rejects(f.engagement.recordInteraction(live,parseInteraction({event:'page_view'})),denied('UNAVAILABLE'));
  assert.equal(f.db.inspect('analyticsDaily').entries.length,0);
});
test('17.6 owner analytics denies foreign account and returns clear zeros for idle portfolio',async()=>{
  const f=await setup();const zero=await f.engagement.ownerAnalytics(f.a,f.pa.portfolioId,30);
  assert.equal(zero.approximate,true);assert.equal(zero.totals.page_view,0);assert.deepEqual(zero.daily,[]);
  await assert.rejects(f.engagement.ownerAnalytics(f.b,f.pa.portfolioId,30),denied('NOT_FOUND'));
  await assert.rejects(f.engagement.ownerAnalytics(f.a,f.pa.portfolioId,91),denied('INVALID_INPUT'));
});
test('17.7 public statistics require live opt-in AND next release approval AND 20+ events',async()=>{
  const f=await setup();await f.publish();await f.enable();let live=await f.live();
  await assert.rejects(f.engagement.publicStatistics(live),denied('NOT_FOUND'));
  await f.seo(f.a,f.pa.portfolioId,{publicStatsMetrics:['page_view']});
  await f.publish();live=await f.live();
  assert.deepEqual((await f.engagement.publicStatistics(live)).metrics,{});
  for(let i=0;i<20;i++)await f.engagement.recordInteraction(live,parseInteraction({event:'page_view'}));
  assert.deepEqual((await f.engagement.publicStatistics(live)).metrics,{page_view:20});
  const p=await f.control();assert.ok(p);
  await f.engagement.configure(f.a,f.pa.portfolioId,p.securityVersion,
    {contactEnabled:true,directoryEnabled:true,publicStatisticsEnabled:false});
  await assert.rejects(f.engagement.publicStatistics(await f.live()),denied('NOT_FOUND'));
});
test('17.8 directory requires indexing + separate live opt-in, and filters based on frozen release tags',async()=>{
  const f=await setup();await f.seo(f.a,f.pa.portfolioId,{directoryTags:['typescript','software architect']});
  await f.publish();await f.enable();
  const query={query:'architect',tag:'typescript',cursor:null,limit:12};
  const result=await f.tenancy.searchDirectory(ORIGIN,query);assert.equal(result.items.length,1);
  assert.equal(result.items[0].slug,'issue17-alpha');assert.ok(result.items[0].tags?.includes('typescript'));
  assert.deepEqual((await f.tenancy.searchDirectory(ORIGIN,{...query,tag:'rust'})).items,[]);
  // Opt-out is immediately effective without changing release bytes.
  const p=await f.control();assert.ok(p);
  await f.engagement.configure(f.a,f.pa.portfolioId,p.securityVersion,
    {contactEnabled:true,directoryEnabled:false,publicStatisticsEnabled:true});
  assert.deepEqual((await f.tenancy.searchDirectory(ORIGIN,query)).items,[]);
  assert.equal((await f.live()).kind,'allowed'); // direct URL still works
});
test('17.8 unlisted portfolio remains directly reachable but cannot appear in directory',async()=>{
  const f=await setup();await f.seo(f.a,f.pa.portfolioId,{directoryTags:['typescript']});
  await f.publish();await f.enable();const p=await f.control();assert.ok(p);
  await f.tenancy.changePolicy(f.a,f.pa.portfolioId,'visibility',p.securityVersion,'unlisted');
  const direct=await f.live();assert.equal(direct.visibility,'unlisted');
  assert.deepEqual((await f.tenancy.searchDirectory(ORIGIN,{query:'',tag:'',cursor:null,limit:12})).items,[]);
});
test("17.8 directory cannot return an owner's private account fields, even if changed later",async()=>{
  const f=await setup();await f.seo(f.a,f.pa.portfolioId,{directoryTags:['typescript']});
  await f.publish();await f.enable();
  await f.db.collection<AccountRecord>('accounts').updateOne({accountId:f.a.accountId},
    {$set:{verifiedEmail:'top-secret-canary@example.com',displayName:'Private identity canary'}});
  const result=await f.tenancy.searchDirectory(ORIGIN,{query:'',tag:'',cursor:null,limit:12});
  assert.equal(result.items.length,1);
  assert.doesNotMatch(JSON.stringify(result),/top-secret-canary|private identity canary/i);
  assert.equal(result.items[0]?.title,'Synthetic Engineer');
});
test('17.2 atomic Redis quota denies exhausted and unavailable providers without storing a raw address',async()=>{
  const requests:string[]=[];let value:unknown=1;
  const fetcher=(async(_url:string,init:RequestInit)=>{
    requests.push(String(init.body));return new Response(JSON.stringify({result:value}),{status:200});}) as typeof fetch;
  const gate=new RedisEngagementAdmission('https://quota.example.com/','synthetic-token',
    'synthetic-ephemeral-salt-key-1234567890',fetcher);
  const id=randomUUID(),address='203.0.113.0/24';
  await gate.admit('contact',id,address,NOW);
  assert.doesNotMatch(requests.join(' '),/203\.0\.113|visitor@example.com|contact message/i);
  value=0;await assert.rejects(gate.admit('contact',id,address,NOW),denied('THROTTLED'));
  value=null;await assert.rejects(gate.admit('analytics',id,address,NOW),denied('UNAVAILABLE'));
  const missing=new RedisEngagementAdmission('https://quota.example.com/','synthetic-token',
    'synthetic-ephemeral-salt-key-1234567890',(async()=>{throw new Error('offline');}) as typeof fetch);
  await assert.rejects(missing.admit('contact',id,address,NOW),denied('UNAVAILABLE'));
});
test('17.2 contact active-cap exhaustion is enforced before any additional insert',async()=>{
  const f=await setup();await f.publish();await f.enable();const current=await f.live();
  const secret='contact-test-secret-key-1234567890123456';
  for(let i=0;i<100;i++)await f.engagement.submit(current,input,randomUUID(),secret);
  assert.equal(f.db.inspect('contactMessages').entries.length,100);
  await assert.rejects(f.engagement.submit(current,input,randomUUID(),secret),denied('CAPACITY'));
  assert.equal(f.db.inspect('contactMessages').entries.length,100);
});
test('17.5 targeted live moderation invalidates stale contact and aggregate requests',async()=>{
  const f=await setup();await f.publish();await f.enable();const cached=await f.live();
  await f.db.collection('moderationPolicies').insertOne({policyId:`policy_${randomUUID()}`,
    portfolioId:f.pa.portfolioId,scope:'portfolio',effect:'deny_public',reasonCode:'SYNTHETIC_TEST',
    issuedByAdminAccountId:f.b.accountId,active:true,issuedAt:NOW.toISOString(),
    securityVersion:cached.securityVersion,schemaVersion:1});
  await assert.rejects(f.engagement.submit(cached,input,randomUUID(),
    'contact-test-secret-key-1234567890123456'),denied('UNAVAILABLE'));
  await assert.rejects(f.engagement.recordInteraction(cached,parseInteraction({event:'page_view'})),denied('UNAVAILABLE'));
  assert.equal(f.db.inspect('contactMessages').entries.length,0);
  assert.equal(f.db.inspect('analyticsDaily').entries.length,0);
  const nowRoot=await f.tenancy.resolvePublic(parseCanonicalSlug('issue17-alpha'),parsePublicRoute('/')!,'path',ORIGIN);
  assert.notEqual(nowRoot.kind,'allowed');
});
test('17.5 a republished release invalidates prior event and contact requests',async()=>{
  const f=await setup();await f.publish();await f.enable();const old=await f.live();
  await f.seo(f.a,f.pa.portfolioId,{directoryTags:['new-tag']});await f.publish();
  assert.notEqual((await f.live()).release.releaseId,old.release.releaseId);
  await assert.rejects(f.engagement.recordInteraction(old,parseInteraction({event:'page_view'})),denied('UNAVAILABLE'));
  await assert.rejects(f.engagement.submit(old,input,randomUUID(),'contact-test-secret-key-1234567890123456'),denied('UNAVAILABLE'));
});
test('17.7 an unrepublished private statistics draft never changes active public counters',async()=>{
  const f=await setup();await f.publish();await f.enable();const before=await f.live();
  await f.seo(f.a,f.pa.portfolioId,{publicStatsMetrics:['page_view']});
  assert.equal((await f.live()).release.releaseId,before.release.releaseId);
  await assert.rejects(f.engagement.publicStatistics(await f.live()),denied('NOT_FOUND'));
});
test('17.8 indexed and opted-in directory cannot show unapproved draft tags',async()=>{
  const f=await setup();await f.seo(f.a,f.pa.portfolioId,{directoryTags:['published']});
  await f.publish();await f.enable();
  await f.seo(f.a,f.pa.portfolioId,{directoryTags:['draft-private-canary']});
  const items=(await f.tenancy.searchDirectory(ORIGIN,{query:'',tag:'',cursor:null,limit:12})).items;
  assert.equal(items.length,1);assert.deepEqual(items[0].tags,['published']);
  assert.doesNotMatch(JSON.stringify(items),/draft-private-canary/);
});
test('17.8 live opt-in without a published indexing choice does not list a public portfolio',async()=>{
  const f=await setup();await f.publish();await f.enable();
  assert.equal((await f.live()).robots,'noindex');
  assert.deepEqual((await f.tenancy.searchDirectory(ORIGIN,{query:'',tag:'',cursor:null,limit:12})).items,[]);
});
