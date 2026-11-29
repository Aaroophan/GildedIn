/** Issue 18: cross-tenant and crash/retry synthetic Mongo behavior. No live provider or host proof. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {FakeMongoDatabase} from '../../src/testing/mongo-fake.ts';
import {FakeMongoTransactionRunner} from '../../src/testing/mongo-transactions.ts';
import {INDEX_MANIFEST} from '../../src/infrastructure/mongodb/manifest.ts';
import {MongoTenancyRepository} from '../../src/infrastructure/mongodb/tenancy-repository.ts';
import {MongoPublicationWorkspace} from '../../src/infrastructure/mongodb/publication-workspace.ts';
import {MongoContentRepository} from '../../src/infrastructure/mongodb/content-repository.ts';
import {MongoModerationWorkspace} from '../../src/infrastructure/mongodb/moderation-workspace.ts';
import {MongoAccountLifecycle} from '../../src/infrastructure/mongodb/account-lifecycle.ts';
import {AccountLifecycleDenied} from '../../src/domain/account/contracts.ts';
import {MemoryPrivateObjectStore} from '../../src/infrastructure/media/private-store.ts';
import {parseCreationCommand} from '../../src/domain/tenancy/commands.ts';
import {parseCanonicalSlug} from '../../src/shared/domain/validation.ts';
import {parsePublicRoute} from '../../src/domain/tenancy/routing.ts';
import {parseAccountId,parseSessionId} from '../../src/shared/domain/identifiers.ts';
import {ModerationDenied} from '../../src/domain/moderation/contracts.ts';
import {publicContentFromRelease} from '../../src/domain/delivery/public-artifacts.ts';
import type {AccountRecord,SessionRecord,PortfolioRecord,DraftRecord,MediaRecord,ReleaseRecord} from '../../src/domain/persistence/models.ts';
import type {AuthenticatedActor} from '../../src/domain/identity/contracts.ts';
import type {PublicRouteResult} from '../../src/domain/tenancy/ports.ts';
const NOW=new Date('2026-11-29T12:00:00.000Z'),ORIGIN='https://aaroophan.dev';
const denied=(code:ModerationDenied['code'])=>(e:unknown)=>e instanceof ModerationDenied&&e.code===code;
const deletionDenied=(code:AccountLifecycleDenied['code'])=>(e:unknown)=>e instanceof AccountLifecycleDenied&&e.code===code;
function state(live:PublicRouteResult):Extract<PublicRouteResult,{kind:'allowed'}>{
 assert.equal(live.kind,'allowed');if(live.kind!=='allowed')throw Error('EXPECTED_LIVE');return live;}
async function setup(){
 const db=new FakeMongoDatabase();
 for(const ix of INDEX_MANIFEST)await db.collection(ix.collection).createIndex(ix.keys,{name:ix.name,
   ...(ix.unique?{unique:true}:{}),...(ix.partialFilterExpression?{partialFilterExpression:ix.partialFilterExpression}:{})});
 const clock={now:new Date(NOW)},now=()=>new Date(clock.now),tx=new FakeMongoTransactionRunner(db);
 const tenancy=new MongoTenancyRepository(db,tx,now),content=new MongoContentRepository(db,tx,now);
 const publication=new MongoPublicationWorkspace(db,tx,'synthetic-only-key-12345678901234567890123456',ORIGIN,
   {revalidate:async()=>({verified:false})},now);
 const moderation=new MongoModerationWorkspace(db,tx,now);
 const store=new MemoryPrivateObjectStore();
 const lifecycle=new MongoAccountLifecycle(db,tx,store,now);
 const unavailableLifecycle=new MongoAccountLifecycle(db,tx,null,now);
 async function actor(admin=false):Promise<AuthenticatedActor>{
   const accountId=parseAccountId(randomUUID()),sessionId=parseSessionId(randomUUID()),sessionLookupId=randomUUID();
   await db.collection<AccountRecord>('accounts').insertOne({accountId,status:'active',
     displayName:admin?'Synthetic Moderator':'Synthetic Owner',preferredLocale:'en',
     platformRoles:admin?['user','admin']:['user'],securityVersion:1,
     createdAt:NOW.toISOString(),updatedAt:NOW.toISOString(),schemaVersion:1});
   await db.collection<SessionRecord>('sessions').insertOne({sessionId,accountId,sessionLookupId,
     verifierHash:'synthetic-not-a-real-verifier',securityVersion:1,createdAt:NOW,
     authenticatedAt:NOW,lastSeenAt:NOW,authProvider:'google',
     idleExpiresAt:new Date(NOW.getTime()+3600000),absoluteExpiresAt:new Date(NOW.getTime()+86400000),
     expiresAt:new Date(NOW.getTime()+86400000),schemaVersion:1});
   return {accountId,sessionId,sessionLookupId,securityVersion:1,authProvider:'google',authenticatedAt:NOW};
 }
 const a=await actor(),b=await actor(),admin=await actor(true);
 async function create(who:AuthenticatedActor,slug:string){return tenancy.create(who,parseCreationCommand({
   slug,displayName:`Published ${slug}`,identityLabel:'Developer',introduction:`Portfolio for ${slug}.`,
   templatePreset:'signature',firstProject:{title:`Released project for ${slug}`,summary:'Only approved details.'}}),
   randomUUID(),ORIGIN);}
 const pa=await create(a,'issue18-alpha'),pb=await create(b,'issue18-bravo');
 async function approveProject(){
   const source=await content.getOwnedEditableDraft(a,pa.portfolioId);
   const snapshot={schemaVersion:1,rendererVersion:source.rendererVersion,profile:source.profile,
     sections:source.sections,collectionDefinitions:source.collectionDefinitions,
     contentCollections:source.contentCollections.map((c,i)=>i===0?{...c,items:c.items.map(item=>({
       ...item,ownerVisibility:'public_candidate',searchable:true,publicFieldIds:['title','summary']}))}:c),
     nodes:source.nodes,theme:source.theme,navigation:source.navigation,seo:source.seo,
     aiApprovals:source.aiApprovals,mediaRefs:source.mediaRefs};
   const result=await content.putContent(a,pa.portfolioId,snapshot,source.revision,`approve-${randomUUID()}`);
   assert.equal(result.kind,'saved');
 }
 async function publish(who=a,id=pa.portfolioId){const d=await db.collection<DraftRecord>('drafts').findOne({portfolioId:id});
   assert.ok(d);return publication.publish(who,id,d.revision,`pub-${randomUUID()}`);}
 async function publicRead(slug='issue18-alpha',path='/'){
  const r=parsePublicRoute(path);assert.ok(r);return tenancy.resolvePublic(parseCanonicalSlug(slug),r,'path',ORIGIN);}
 const control=(id=pa.portfolioId)=>db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:id});
 async function apply(action:'apply'|'lift',scope:'portfolio'|'content_item',item?:string,who=admin,id=pa.portfolioId){
   const p=await control(id);assert.ok(p);
   return moderation.moderate(who,id,item,{action,scope,effect:scope==='portfolio'?'suspend':'deny_public',
     expectedSecurityVersion:p.securityVersion,reasonCode:'phishing'});}
 return {db,now,clock,tx,tenancy,publication,moderation,lifecycle,unavailableLifecycle,store,
   a,b,admin,pa,pb,publish,publicRead,control,apply,approveProject};
}
test('18.1 admin role is checked against fresh account, not caller metadata',async()=>{
 const f=await setup();
 await assert.rejects(f.moderation.requireAdmin(f.a,'status'),denied('FORBIDDEN'));
 const fake={...f.a,platformRoles:['admin']};
 await assert.rejects(f.moderation.requireAdmin(fake as never,'reports'),denied('FORBIDDEN'));
 await f.moderation.requireAdmin(f.admin,'status');
 const existing=await f.db.collection<AccountRecord>('accounts').findOne({accountId:f.admin.accountId});assert.ok(existing);
 await f.db.collection<AccountRecord>('accounts').updateOne({accountId:f.admin.accountId},{$set:{platformRoles:['user']}});
 await assert.rejects(f.moderation.requireAdmin(f.admin,'status'),denied('FORBIDDEN'));
});
test('18.1 admin mutation requires recent provider-backed authentication',async()=>{
 const f=await setup();await f.publish();const p=await f.control();assert.ok(p);
 f.clock.now=new Date(NOW.getTime()+11*60000);
 await assert.rejects(f.moderation.moderate(f.admin,f.pa.portfolioId,undefined,
   {action:'apply',scope:'portfolio',effect:'suspend',reasonCode:'phishing',expectedSecurityVersion:p.securityVersion}),
   denied('REAUTH_REQUIRED'));
 assert.equal((await f.control())?.status,p.status);assert.equal(f.db.inspect('moderationPolicies').entries.length,0);
});
test('18.2 anonymous report only on currently active release; no report-ID disclosure',async()=>{
 const f=await setup();await f.publish();const live=state(await f.publicRead());
 const response=await f.moderation.submitReport(live,'phishing','/','Synthetic unsafe link');
 assert.deepEqual(response,{accepted:true});const row=f.db.inspect('abuseReports').entries[0];
 assert.equal(row.kind,'visitor');assert.equal(row.reasonCode,'phishing');
 assert.equal(JSON.stringify(row).includes('visitorIp'),false);
 await assert.rejects(f.moderation.submitReport(live,'phishing','/projects/not-released'),denied('NOT_FOUND'));
});
test('18.2 report queue reveals no description, detail access is audited, nonadmin denied',async()=>{
 const f=await setup();await f.publish();const live=state(await f.publicRead());
 await f.moderation.submitReport(live,'harassment','/','Private report sentinel for administrator only');
 await assert.rejects(f.moderation.listReports(f.a,'new'),denied('FORBIDDEN'));
 const queue=await f.moderation.listReports(f.admin,'new');assert.equal(queue.items.length,1);
 assert.equal(JSON.stringify(queue).includes('sentinel'),false);
 const detail=await f.moderation.getReport(f.admin,queue.items[0].reportId);
 assert.match(detail.description,/sentinel/);
 assert.equal(f.db.inspect('auditEvents').entries.filter(x=>x.kind==='admin.access').length,2);
});
test('18.2 read-time expiry hides old reports even before TTL deletion',async()=>{
 const f=await setup();await f.publish();await f.moderation.submitReport(state(await f.publicRead()),'other','/');
 f.clock.now=new Date(NOW.getTime()+91*86400000);
 const queue=await f.moderation.listReports(f.admin,'new');assert.equal(queue.items.length,0);
 assert.equal(f.db.inspect('abuseReports').entries.length,1);
});
test('18.3 moderator suspends path route immediately, release remains byte-for-byte unchanged',async()=>{
 const f=await setup();await f.publish();const before=state(await f.publicRead());
 const releaseJSON=JSON.stringify(f.db.inspect<ReleaseRecord>('releases').entries);
 const decision=await f.apply('apply','portfolio');assert.equal(decision.status,'suspended');
 assert.notEqual((await f.publicRead()).kind,'allowed');
 assert.equal(JSON.stringify(f.db.inspect('releases').entries),releaseJSON);
 assert.equal((await f.control())?.securityVersion,before.securityVersion+1);
 assert.equal(f.db.inspect('auditEvents').entries.at(-1)?.kind,'moderation.change');
});
test('18.3 stale security CAS cannot override an administrative suspension',async()=>{
 const f=await setup();await f.publish();const prior=await f.control();assert.ok(prior);
 await f.apply('apply','portfolio');
 await assert.rejects(f.moderation.moderate(f.admin,f.pa.portfolioId,undefined,
   {action:'lift',scope:'portfolio',effect:'suspend',reasonCode:'other',expectedSecurityVersion:prior.securityVersion}),
   denied('CONFLICT'));
 assert.equal((await f.control())?.status,'suspended');
});
test('18.3 lifting a suspension restores prior owner-disabled state, not public access',async()=>{
 const f=await setup();await f.publish();const cur=await f.control();assert.ok(cur);
 await f.tenancy.changePolicy(f.a,f.pa.portfolioId,'disable',cur.securityVersion);
 assert.equal((await f.control())?.status,'owner_disabled');
 await f.apply('apply','portfolio');await f.apply('lift','portfolio');
 assert.equal((await f.control())?.status,'owner_disabled');assert.notEqual((await f.publicRead()).kind,'allowed');
});
test('18.3 audit insert failure rolls back both CAS and moderation policy',async()=>{
 const f=await setup();await f.publish();const p=await f.control();assert.ok(p);
 f.db.inspect('auditEvents').failNextInsert=true;
 await assert.rejects(f.apply('apply','portfolio'));
 assert.equal((await f.control())?.securityVersion,p.securityVersion);
 assert.equal((await f.control())?.status,p.status);
 assert.equal(f.db.inspect('moderationPolicies').entries.length,0);
});
test('18.4 per-item moderation filters published project while leaving release immutable',async()=>{
 const f=await setup();await f.approveProject();await f.publish();const live=state(await f.publicRead());
 const released=live.release.payload.contentCollections as {items:{contentId:string}[]}[];
 const id=released[0]?.items[0]?.contentId;assert.ok(id);
 const before=JSON.stringify(live.release);
 await f.apply('apply','content_item',id);
 const next=state(await f.publicRead());assert.equal(next.suppressedContentIds.includes(id),true);
 assert.equal(JSON.stringify(next.release),before);
 assert.equal(publicContentFromRelease(next.release,{contentIds:next.suppressedContentIds}).items.some(i=>i.contentId===id),false);
 await f.apply('lift','content_item',id);
 assert.equal(state(await f.publicRead()).suppressedContentIds.includes(id),false);
});
test('18.4 unknown/foreign content IDs are denied, no overlay created',async()=>{
 const f=await setup();await f.publish();
 await assert.rejects(f.apply('apply','content_item',randomUUID()),denied('NOT_FOUND'));
 assert.equal(f.db.inspect('moderationPolicies').entries.length,0);
});
test('18.5 report resolution is conditional and carries only redacted audit information',async()=>{
 const f=await setup();await f.publish();await f.moderation.submitReport(state(await f.publicRead()),'other','/');
 const {items}=await f.moderation.listReports(f.admin,'new');const id=items[0].reportId;
 const changed=await f.moderation.resolveReport(f.admin,id,{action:'under_review',expectedStatus:'new',reasonCode:'other'});
 assert.equal(changed.status,'under_review');
 await assert.rejects(f.moderation.resolveReport(f.admin,id,{action:'resolved',expectedStatus:'new',reasonCode:'other'}),denied('CONFLICT'));
 await f.moderation.resolveReport(f.admin,id,{action:'resolved',expectedStatus:'under_review',reasonCode:'other'});
 assert.equal((await f.moderation.listReports(f.admin,'resolved')).items.length,1);
 const audit=await f.moderation.auditLog(f.admin);assert.equal(JSON.stringify(audit).includes('Synthetic unsafe'),false);
});
test('18.5 owner appeal is scoped to own suspended portfolio and cannot remove suspension',async()=>{
 const f=await setup();await f.publish();await f.apply('apply','portfolio');
 assert.equal((await f.moderation.ownerSuspension(f.a))?.portfolioId,f.pa.portfolioId);
 await assert.rejects(f.moderation.submitOwnerAppeal(f.b,f.pa.portfolioId,'I request administrator review.'),denied('NOT_FOUND'));
 const one=await f.moderation.submitOwnerAppeal(f.a,f.pa.portfolioId,'I request administrator review.');
 assert.equal(one.alreadyPending,false);
 const repeat=await f.moderation.submitOwnerAppeal(f.a,f.pa.portfolioId,'I request administrator review.');
 assert.equal(repeat.alreadyPending,true);assert.equal((await f.control())?.status,'suspended');
 assert.equal((await f.moderation.listReports(f.admin,'new')).items.some(x=>x.kind==='owner_appeal'),true);
});
test('18.6 admin status only exposes bounded aggregates, unverified provider health remains unknown',async()=>{
 const f=await setup();const summary=await f.moderation.status(f.admin);
 assert.equal(summary.components.find(x=>x.name==='database')?.status,'healthy');
 assert.equal(summary.components.find(x=>x.name==='object_storage')?.status,'unknown');
 assert.equal(JSON.stringify(summary).includes(f.a.accountId),false);
 await assert.rejects(f.moderation.status(f.a),denied('FORBIDDEN'));
});
test('18.8 a foreign actor cannot export another owner via guessed portfolio identifier',async()=>{
 const f=await setup();await f.publish();const owned=await f.lifecycle.exportOwned(f.a);
 const foreign=await f.lifecycle.exportOwned(f.b);
 assert.notEqual(createHash('sha256').update(owned).digest('hex'),createHash('sha256').update(foreign).digest('hex'));
 assert.equal(Buffer.from(owned).includes(Buffer.from('issue18-bravo')),false);
 assert.equal(Buffer.from(foreign).includes(Buffer.from('issue18-alpha')),false);
});
test('18.8 export includes verified original bytes, digest manifest, excludes storage paths and provider tokens',async()=>{
 const f=await setup();const bytes=Buffer.from([137,80,78,71,10,26,10,0,0,10,20,30]);
 const id=randomUUID(),key=`media/${id}/original`,sha=createHash('sha256').update(bytes).digest('hex');
 await f.store.put(key,bytes);
 await f.db.collection<MediaRecord>('mediaAssets').insertOne({mediaId:id as never,portfolioId:f.pa.portfolioId,
   uploadedByAccountId:f.a.accountId,state:'ready_private',kind:'image',declaredMimeType:'image/png',
   verifiedMimeType:'image/png',bytesOriginal:bytes.length,sha256:sha,verifiedOriginalKey:key,
   variants:[],createdAt:NOW.toISOString(),schemaVersion:1});
 const zipped=await f.lifecycle.exportOwned(f.a),text=Buffer.from(zipped);
 assert.equal(text.includes(Buffer.from(`media/${id}.png`)),true);
 assert.equal(text.includes(Buffer.from(`media/${id}/original`)),false);
 assert.equal(text.includes(Buffer.from(sha)),true);
 assert.equal(text.includes(Buffer.from('providerSubject')),false);
 assert.equal(text.includes(Buffer.from('verifierHash')),false);
});
test('18.8 export requires recent auth and is still available while owner portfolio is suspended',async()=>{
 const f=await setup();await f.publish();await f.apply('apply','portfolio');
 const zip=await f.lifecycle.exportOwned(f.a);assert.ok(zip.byteLength>100);
 f.clock.now=new Date(NOW.getTime()+11*60000);
 await assert.rejects(f.lifecycle.exportOwned(f.a),deletionDenied('REAUTH_REQUIRED'));
});
test('18.8 missing storage provider records unavailable original rather than fabricating restored content',async()=>{
 const f=await setup();const id=randomUUID();
 await f.db.collection<MediaRecord>('mediaAssets').insertOne({mediaId:id as never,portfolioId:f.pa.portfolioId,
   uploadedByAccountId:f.a.accountId,state:'ready_private',kind:'image',declaredMimeType:'image/png',
   verifiedMimeType:'image/png',bytesOriginal:25,sha256:'a'.repeat(64),verifiedOriginalKey:`media/${id}/original`,
   variants:[],createdAt:NOW.toISOString(),schemaVersion:1});
 const zipped=await f.unavailableLifecycle.exportOwned(f.a);
 assert.equal(Buffer.from(zipped).includes(Buffer.from('provider_not_available')),true);
 assert.equal(Buffer.from(zipped).includes(Buffer.from(`media/${id}.png`)),false);
});
test('18.9 deletion commits immediate portfolio denial and account security-version change',async()=>{
 const f=await setup();await f.publish();const before=await f.control();assert.ok(before);
 const result=await f.lifecycle.beginDeletion(f.a,randomUUID());
 assert.equal(result.publicSuppressed,true);
 assert.equal((await f.control())?.status,'deleting');
 assert.equal((await f.control())?.securityVersion,before.securityVersion+1);
 assert.notEqual((await f.publicRead()).kind,'allowed');
 const account=await f.db.collection<AccountRecord>('accounts').findOne({accountId:f.a.accountId});
 assert.equal(account?.status,'deleting');assert.equal(account?.securityVersion,2);
 await assert.rejects(f.lifecycle.exportOwned(f.a),deletionDenied('NOT_FOUND'));
});
test('18.9 deletion cannot be initiated for another owner or without fresh authentication',async()=>{
 const f=await setup();const key=randomUUID();f.clock.now=new Date(NOW.getTime()+11*60000);
 await assert.rejects(f.lifecycle.beginDeletion(f.b,key),deletionDenied('REAUTH_REQUIRED'));
 assert.equal((await f.control())?.status,'onboarding');
});
test('18.9 crash-safe checkpoint completes nonmedia erasure, retains anti-impersonation slug reservation',async()=>{
 const f=await setup();await f.publish();const result=await f.lifecycle.beginDeletion(f.a,randomUUID());
 const cleared=await f.lifecycle.reconcile(result.operationId,8);
 assert.equal(cleared.stage,'completed');assert.equal(cleared.checkpoint,'done');
 assert.equal(await f.db.collection('accounts').findOne({accountId:f.a.accountId}),null);
 assert.equal(await f.db.collection('portfolios').findOne({portfolioId:f.pa.portfolioId}),null);
 assert.equal(await f.db.collection('drafts').findOne({portfolioId:f.pa.portfolioId}),null);
 assert.equal(await f.db.collection('sessions').findOne({accountId:f.a.accountId}),null);
 assert.equal((await f.db.collection<{kind:string}>('slugClaims').findOne({portfolioId:f.pa.portfolioId}))?.kind,'reserved');
 assert.equal((await f.lifecycle.reconcile(result.operationId,8)).stage,'completed');
});
test('18.9 storage failure preserves private metadata and operation in retryable state',async()=>{
 const f=await setup(),id=randomUUID(),key=`media/${id}/original`;
 await f.store.put(key,new Uint8Array([1,2,3]));
 await f.db.collection<MediaRecord>('mediaAssets').insertOne({mediaId:id as never,portfolioId:f.pa.portfolioId,
   uploadedByAccountId:f.a.accountId,state:'ready_private',kind:'image',declaredMimeType:'image/png',
   verifiedOriginalKey:key,variants:[],createdAt:NOW.toISOString(),schemaVersion:1});
 const begin=await f.lifecycle.beginDeletion(f.a,randomUUID());
 f.store.failDelete=true;
 const failed=await f.lifecycle.reconcile(begin.operationId,8);
 assert.equal(failed.stage,'failed_retryable');
 assert.equal((await f.control())?.status,'deleting');
 assert.ok(await f.db.collection('mediaAssets').findOne({mediaId:id}));
 f.store.failDelete=false;
 const fixed=await f.lifecycle.reconcile(begin.operationId,8);
 assert.equal(fixed.stage,'completed');
 assert.equal(await f.db.collection('mediaAssets').findOne({mediaId:id}),null);
 assert.equal(await f.store.get(key,100),null);
});
test('18.9 no connected object store means no falsely completed deletion for nonempty media',async()=>{
 const f=await setup();const id=randomUUID();
 await f.db.collection<MediaRecord>('mediaAssets').insertOne({mediaId:id as never,portfolioId:f.pa.portfolioId,
   uploadedByAccountId:f.a.accountId,state:'ready_private',kind:'image',declaredMimeType:'image/png',
   verifiedOriginalKey:`media/${id}/original`,variants:[],createdAt:NOW.toISOString(),schemaVersion:1});
 const begin=await f.lifecycle.beginDeletion(f.a,randomUUID());
 const failure=await f.unavailableLifecycle.reconcile(begin.operationId,8);
 assert.equal(failure.stage,'failed_retryable');
 assert.equal((await f.control())?.status,'deleting');
 assert.ok(await f.db.collection('mediaAssets').findOne({mediaId:id}));
});
test('18.9 a provider that acknowledges deletion but still serves bytes cannot complete erasure',async()=>{
 const f=await setup(),id=randomUUID(),key=`media/${id}/original`;
 await f.store.put(key,new Uint8Array([1,2,3]));
 await f.db.collection<MediaRecord>('mediaAssets').insertOne({mediaId:id as never,portfolioId:f.pa.portfolioId,
   uploadedByAccountId:f.a.accountId,state:'ready_private',kind:'image',declaredMimeType:'image/png',
   verifiedOriginalKey:key,variants:[],createdAt:NOW.toISOString(),schemaVersion:1});
 const original=f.store.delete.bind(f.store);
 f.store.delete=async()=>{ /* Broken provider pretends success: injected test only. */};
 const begin=await f.lifecycle.beginDeletion(f.a,randomUUID());
 const attempt=await f.lifecycle.reconcile(begin.operationId,8);
 assert.equal(attempt.stage,'failed_retryable');
 assert.ok(await f.store.get(key,100));
 f.store.delete=original;
 assert.equal((await f.lifecycle.reconcile(begin.operationId,8)).stage,'completed');
 assert.equal(await f.store.get(key,100),null);
});
test('18.9 a forged done checkpoint without durable completion must not be reported as completed',async()=>{
 const f=await setup();const begin=await f.lifecycle.beginDeletion(f.a,randomUUID());
 await f.db.collection('deletionOperations').updateOne({operationId:begin.operationId},
   {$set:{checkpoint:'done',stage:'failed_retryable'}});
 await assert.rejects(f.lifecycle.reconcile(begin.operationId,8),deletionDenied('UNAVAILABLE'));
});
test('18.1 restricted admin policy and deletion queue hide unrelated private data',async()=>{
 const f=await setup();await f.publish();
 const info=await f.moderation.moderationState(f.admin,f.pa.portfolioId);
 assert.equal(info.slug,'issue18-alpha');assert.ok(info.securityVersion>=0);
 assert.equal(JSON.stringify(info).includes('verifierHash'),false);
 await assert.rejects(f.moderation.moderationState(f.a,f.pa.portfolioId),denied('FORBIDDEN'));
 const begin=await f.lifecycle.beginDeletion(f.a,randomUUID());
 const queue=await f.moderation.pendingDeletions(f.admin);
 assert.equal(queue.items.length,1);assert.equal(queue.items[0].operationId,begin.operationId);
 assert.equal(JSON.stringify(queue).includes(f.a.accountId),false);
 await assert.rejects(f.moderation.pendingDeletions(f.a),denied('FORBIDDEN'));
});
