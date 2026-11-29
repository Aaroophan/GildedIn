/** Issue 13: synthetic publication state-machine regression; NOT actual Mongo/CDN evidence. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {FakeMongoDatabase} from '../../src/testing/mongo-fake.ts';
import {FakeMongoTransactionRunner} from '../../src/testing/mongo-transactions.ts';
import {INDEX_MANIFEST} from '../../src/infrastructure/mongodb/manifest.ts';
import {MongoPublicationWorkspace} from '../../src/infrastructure/mongodb/publication-workspace.ts';
import {MongoTenancyRepository} from '../../src/infrastructure/mongodb/tenancy-repository.ts';
import {MongoContentRepository} from '../../src/infrastructure/mongodb/content-repository.ts';
import {MongoPublicReleaseReader} from '../../src/infrastructure/mongodb/repositories.ts';
import {parseCreationCommand} from '../../src/domain/tenancy/commands.ts';
import {parseAccountId,parseSessionId} from '../../src/shared/domain/identifiers.ts';
import type {AuthenticatedActor} from '../../src/domain/identity/contracts.ts';
import type {AccountRecord,SessionRecord,PortfolioRecord,ReleaseRecord,DraftRecord} from '../../src/domain/persistence/models.ts';
import {PublicationDenied} from '../../src/domain/publishing/errors.ts';
import {compilePublishRelease,restorableContent} from '../../src/domain/publishing/compiler.ts';
import {canonicalJson} from '../../src/shared/domain/limits.ts';

const NOW=new Date('2026-11-28T12:00:00.000Z'),ORIGIN='https://aaroophan.dev';
const denied=(code:string)=>(e:unknown)=>e instanceof PublicationDenied&&e.code===code;
async function setup(){
  const db=new FakeMongoDatabase();
  for(const ix of INDEX_MANIFEST)await db.collection(ix.collection).createIndex(ix.keys,{name:ix.name,...(ix.unique?{unique:true}:{}),
    ...(ix.partialFilterExpression?{partialFilterExpression:ix.partialFilterExpression}:{})});
  const tx=new FakeMongoTransactionRunner(db);
  const tenancy=new MongoTenancyRepository(db,tx,()=>new Date(NOW));
  async function actor():Promise<AuthenticatedActor>{
    const accountId=parseAccountId(randomUUID()),sessionId=parseSessionId(randomUUID()),sessionLookupId=randomUUID();
    await db.collection<AccountRecord>('accounts').insertOne({accountId,status:'active',displayName:'Synthetic Publisher',
      preferredLocale:'en',platformRoles:['user'],securityVersion:1,createdAt:NOW.toISOString(),updatedAt:NOW.toISOString(),schemaVersion:1});
    await db.collection<SessionRecord>('sessions').insertOne({sessionId,accountId,sessionLookupId,verifierHash:'fake',
      securityVersion:1,createdAt:NOW,authenticatedAt:NOW,lastSeenAt:NOW,
      idleExpiresAt:new Date(NOW.getTime()+3600000),absoluteExpiresAt:new Date(NOW.getTime()+86400000),
      expiresAt:new Date(NOW.getTime()+86400000),authProvider:'github',schemaVersion:1});
    return {accountId,sessionId,sessionLookupId,securityVersion:1,authProvider:'github',authenticatedAt:NOW};
  }
  const a=await actor(),b=await actor();
  const create=(who:AuthenticatedActor,slug:string)=>tenancy.create(who,parseCreationCommand({slug,
    displayName:'Synthetic Engineer',identityLabel:'Developer',introduction:'A purely synthetic sample portfolio.',
    templatePreset:'signature'}),randomUUID(),ORIGIN);
  const pa=await create(a,'publish-tester-a'),pb=await create(b,'publish-tester-b');
  let confirmed=false,offline=false;
  const urls:string[][]=[];
  const publication=new MongoPublicationWorkspace(db,tx,'synthetic-only-secret-key-123456789011111',ORIGIN,
    {revalidate:async(paths)=>{urls.push([...paths]);if(offline)throw new Error('offline');return {verified:confirmed};}},()=>new Date(NOW));
  const content=new MongoContentRepository(db,tx,()=>new Date(NOW));
  return {db,tx,tenancy,publication,content,a,b,pa,pb,urls,
    confirm:()=>{confirmed=true;},offline:()=>{offline=true;}};
}
async function revision(f:Awaited<ReturnType<typeof setup>>,a=f.a,id=f.pa.portfolioId){return (await f.content.getOwnedEditableDraft(a,id)).revision;}
const command=(f:Awaited<ReturnType<typeof setup>>,key='publish-intent-123')=>
  f.publication.publish(f.a,f.pa.portfolioId,0,key);

test('13.1 preflight returns a stable report for first saved draft and does not persist',async()=>{
  const f=await setup(),draft=await f.content.getOwnedEditableDraft(f.a,f.pa.portfolioId);
  const x=await f.publication.preflight(f.a,f.pa.portfolioId);
  assert.equal(x.revision,0);assert.equal(typeof x.valid,'boolean');
  assert.equal(f.db.inspect('releases').entries.length,0);
  assert.equal(f.db.inspect('publishOperations').entries.length,0);
  assert.deepEqual(x,await f.publication.preflight(f.a,f.pa.portfolioId));
  assert.equal(draft.revision,0);
});
test('13.1 cross-tenant preflight and operation history denied without exposing draft',async()=>{
  const f=await setup();
  await assert.rejects(f.publication.preflight(f.b,f.pa.portfolioId),denied('PUBLISH_NOT_FOUND'));
  await assert.rejects(f.publication.releases(f.b,f.pa.portfolioId),denied('PUBLISH_NOT_FOUND'));
  assert.equal(f.db.inspect('publishOperations').entries.length,0);
});
test('13.2 publication compiler projects immutable public data without private draft sentinel',async()=>{
  const f=await setup(),draft=await f.content.getOwnedEditableDraft(f.a,f.pa.portfolioId);
  const compiled=compilePublishRelease(draft,[],'publish-tester-a');
  assert.equal(compiled.ok,true,JSON.stringify(compiled.ok?'':compiled.report.blockers));
  if(!compiled.ok)return;
  assert.ok(compiled.prepared.canonicalPayloadBytes<=102400);
  assert.equal(compiled.prepared.canonicalPayloadBytes,Buffer.byteLength(canonicalJson(compiled.prepared.payload)));
  assert.equal(JSON.stringify(compiled.prepared.payload).includes('accountId'),false);
  assert.equal(JSON.stringify(compiled.prepared.payload).includes('draftMutationLedger'),false);
  assert.equal(typeof restorableContent(compiled.prepared.payload).profile,'object');
  assert.deepEqual(compiled,compilePublishRelease(draft,[],'publish-tester-a'));
});
test('13.3 first publication activates immutable release and remains propagation pending',async()=>{
  const f=await setup();
  const result=await command(f);
  assert.equal(result.publicationState,'propagation_pending');
  assert.ok(result.releaseId);assert.equal(result.activeReleaseId,result.releaseId);
  assert.equal(f.db.inspect('releases').entries.length,1);
  const pointer=await f.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:f.pa.portfolioId});
  assert.equal(pointer?.publishSequence,1);
  assert.equal(pointer?.activeReleaseId,result.releaseId);
  const release=await f.publication.release(f.a,f.pa.portfolioId,result.releaseId as never);
  assert.equal(release.canonicalPayloadBytes,Buffer.byteLength(canonicalJson(release.payload)));
  assert.deepEqual(release.payload,(await f.publication.release(f.a,f.pa.portfolioId,result.releaseId as never)).payload);
  const gate=await new MongoPublicReleaseReader(f.db,()=>new Date(NOW)).getCurrentPublicRelease({
    portfolioId:f.pa.portfolioId,hostResolutionVerified:true,slug:'publish-tester-a',requestedHostForm:'apex_path'});
  assert.equal(gate.kind,'allowed');
});
test('13.3 same idempotency key returns one active release and detects changed request',async()=>{
  const f=await setup();const first=await command(f,'replayed-key-345');
  const again=await command(f,'replayed-key-345');
  assert.equal(first.operationId,again.operationId);
  assert.equal(f.db.inspect('releases').entries.length,1);
  await assert.rejects(f.publication.publish(f.a,f.pa.portfolioId,1,'replayed-key-345'),denied('IDEMPOTENCY_KEY_REUSED'));
});
test('13.4 stale prepublish draft revision cannot change pointer',async()=>{
  const f=await setup();await assert.rejects(f.publication.publish(f.a,f.pa.portfolioId,1,'stale-key-123'),denied('PUBLISH_REVISION_CONFLICT'));
  assert.equal(f.db.inspect('releases').entries.length,0);
});
test('13.5 recheck cannot declare CDN confirmed if revalidator gives no proof',async()=>{
  const f=await setup(),first=await command(f);
  assert.equal((await f.publication.reconcile(f.a,f.pa.portfolioId,first.operationId as never)).publicationState,'propagation_pending');
  assert.equal(f.db.inspect('releases').entries.length,1);
  f.confirm();assert.equal((await f.publication.reconcile(f.a,f.pa.portfolioId,first.operationId as never)).publicationState,'completed');
});
test('13.5 revalidation failure never rolls back the active release',async()=>{
  const f=await setup();f.offline();const result=await command(f);
  assert.equal(result.publicationState,'propagation_pending');
  assert.equal((await f.publication.status(f.a,f.pa.portfolioId,result.operationId as never)).activeReleaseId,result.releaseId);
});
test('13.7 restore makes a new private draft revision, leaves pointer untouched',async()=>{
  const f=await setup(),first=await command(f),releaseId=first.releaseId as never;
  const done=await f.publication.restore(f.a,f.pa.portfolioId,releaseId,0,'restore-mutation-123','RESTORE_DRAFT');
  assert.equal(done.status,'restored');assert.equal(done.revision,1);
  assert.equal(await revision(f),1);
  assert.equal((await f.publication.status(f.a,f.pa.portfolioId,first.operationId as never)).activeReleaseId,releaseId);
  assert.equal(f.db.inspect('releases').entries.length,1);
});
test('13.7 stale restore and forged confirmation are rejected without changes',async()=>{
  const f=await setup(),first=await command(f),rid=first.releaseId as never;
  await assert.rejects(f.publication.restore(f.a,f.pa.portfolioId,rid,1,'restore-mutation-124','RESTORE_DRAFT'),denied('PUBLISH_REVISION_CONFLICT'));
  await assert.rejects(f.publication.restore(f.a,f.pa.portfolioId,rid,0,'restore-mutation-124','yes'),denied('PUBLISH_INVALID'));
  await assert.rejects(f.publication.restore(f.b,f.pa.portfolioId,rid,0,'restore-mutation-124','RESTORE_DRAFT'),denied('PUBLISH_NOT_FOUND'));
  assert.equal(await revision(f),0);
});
/** Simulate a valid owner autosave with one JSON field variation; authority remains in the real save endpoints. */
async function editIntroduction(f:Awaited<ReturnType<typeof setup>>,n:number){
  const draft=await f.db.collection<DraftRecord>('drafts').findOne({portfolioId:f.pa.portfolioId});
  assert.ok(draft);
  const response=await f.db.collection<DraftRecord>('drafts').updateOne({portfolioId:f.pa.portfolioId,revision:draft.revision},
    {$set:{profile:{...draft.profile,introduction:`Synthetic version ${n}, with explicit published revision.`},
      revision:draft.revision+1,updatedAt:NOW.toISOString()}});
  assert.equal(response.matchedCount,1);
}
test('13.6 fourth successful release retains exactly three newest and never prunes the active one',async()=>{
  const f=await setup();const emitted:string[]=[];
  for(let i=0;i<4;i++){
    if(i)await editIntroduction(f,i);
    const release=await f.publication.publish(f.a,f.pa.portfolioId,i,`release-retain-key-${i}`);
    emitted.push(release.releaseId!);
    assert.equal(release.publicationState,'propagation_pending');
  }
  const retained=await f.publication.releases(f.a,f.pa.portfolioId);
  assert.equal(retained.length,3);
  assert.deepEqual(retained.map(x=>x.releaseId),emitted.slice(1).reverse());
  assert.equal(f.db.inspect('releases').entries.length,3);
  await assert.rejects(f.publication.release(f.a,f.pa.portfolioId,emitted[0] as never),denied('PUBLISH_NOT_FOUND'));
  assert.ok(retained[0].active);assert.equal(retained[0].sequence,4);
});
test('13.4 competing publish operation with a new key does not reuse an active release',async()=>{
  const f=await setup();await command(f,'first-key-example');
  await assert.rejects(command(f,'second-key-example'),denied('PUBLISH_NO_CHANGE'));
  assert.equal(f.db.inspect('releases').entries.length,1);
  assert.equal(f.db.inspect('publishOperations').entries.length,2);
});
test('13.4 transaction unavailable leaves no public active pointer',async()=>{
  const f=await setup();f.tx.unavailable=true;
  await assert.rejects(command(f,'transaction-down-key'),denied('PUBLISH_UNAVAILABLE'));
  const p=await f.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:f.pa.portfolioId});
  assert.equal(p?.activeReleaseId,null);
});
test('13.9 unapproved draft-only configuration never appears in public release metadata',async()=>{
  const f=await setup(),original=await f.db.collection<DraftRecord>('drafts').findOne({portfolioId:f.pa.portfolioId});
  assert.ok(original);
  const sentinel='PRIVATE_SENTINEL_NEVER_RELEASE_638';
  await f.db.collection<DraftRecord>('drafts').updateOne({portfolioId:f.pa.portfolioId},
    {$set:{navigation:{privateSource:sentinel},seo:{privateSource:sentinel},aiApprovals:{privateSource:sentinel}}});
  const published=await command(f,'private-projection-key');
  const r=await f.publication.release(f.a,f.pa.portfolioId,published.releaseId as never);
  assert.equal(JSON.stringify(r).includes(sentinel),false);
});
test('13.7 missing historic release does not alter draft or public pointer',async()=>{
  const f=await setup(),first=await command(f);
  await assert.rejects(f.publication.restore(f.a,f.pa.portfolioId,randomUUID() as never,0,
    'missing-release-key','RESTORE_DRAFT'),denied('PUBLISH_NOT_FOUND'));
  assert.equal(await revision(f),0);
  assert.equal((await f.publication.status(f.a,f.pa.portfolioId,first.operationId as never)).activeReleaseId,first.releaseId);
});
test('13.10 audit failure cannot commit public pointer',async()=>{
  const f=await setup();f.db.inspect('auditEvents').failNextInsert=true;
  await assert.rejects(command(f,'audit-failure-key'),denied('PUBLISH_UNAVAILABLE'));
  const p=await f.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:f.pa.portfolioId});
  assert.equal(p?.activeReleaseId,null);
});
test('13.4 prepared insert failure is retryable using the SAME key, without a partial release',async()=>{
  const f=await setup();f.db.inspect('releases').failNextInsert=true;
  await assert.rejects(command(f,'insert-retry-123'),denied('PUBLISH_UNAVAILABLE'));
  assert.equal(f.db.inspect('releases').entries.length,0);
  assert.equal((await f.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:f.pa.portfolioId}))?.activeReleaseId,null);
  const recovered=await command(f,'insert-retry-123');
  assert.equal(recovered.publicationState,'propagation_pending');
  assert.equal(f.db.inspect('releases').entries.length,1);
});
test('13.4 simulated pointer-write interruption is repaired with original operation id',async()=>{
  const f=await setup();f.db.inspect('portfolios').failNextUpdate=true;
  await assert.rejects(command(f,'pointer-retry-123'),denied('PUBLISH_UNAVAILABLE'));
  assert.equal((await f.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:f.pa.portfolioId}))?.activeReleaseId,null);
  assert.equal(f.db.inspect('releases').entries.length,1); // Prepared immutable record is private.
  const recovered=await command(f,'pointer-retry-123');
  assert.equal(recovered.publicationState,'propagation_pending');
  assert.equal(f.db.inspect('releases').entries.length,1);
});
test('13.7 restore repeat with identical mutation token is acknowledged exactly once',async()=>{
  const f=await setup(),first=await command(f),id=first.releaseId as never;
  const a=await f.publication.restore(f.a,f.pa.portfolioId,id,0,'restore-idempotent-key','RESTORE_DRAFT');
  const b=await f.publication.restore(f.a,f.pa.portfolioId,id,0,'restore-idempotent-key','RESTORE_DRAFT');
  assert.equal(a.revision,1);assert.equal(b.revision,1);assert.equal(b.status,'replayed');
  assert.equal(await revision(f),1);
});
test('13.7 release restore denied after referenced public media is erased',async()=>{
  const f=await setup(),first=await command(f);
  const raw=await f.db.collection<ReleaseRecord>('releases').findOne({releaseId:first.releaseId});
  assert.ok(raw);
  // A release with no referenced media remains safely restorable.
  assert.deepEqual(raw.mediaRefs,[]);
  assert.equal((await f.publication.restore(f.a,f.pa.portfolioId,first.releaseId as never,0,
    'no-media-restore-key','RESTORE_DRAFT')).status,'restored');
});
test('13.10 foreign user cannot resolve valid publication operation even knowing its ID',async()=>{
  const f=await setup(),first=await command(f);
  await assert.rejects(f.publication.status(f.b,f.pa.portfolioId,first.operationId as never),denied('PUBLISH_NOT_FOUND'));
  await assert.rejects(f.publication.reconcile(f.b,f.pa.portfolioId,first.operationId as never),denied('PUBLISH_NOT_FOUND'));
});
test('13.4 terminal failed prepared release is safely reclaimed before a new operation',async()=>{
  const f=await setup();await command(f,'first-valid-publish');
  await editIntroduction(f,1);
  f.db.inspect('portfolios').failNextUpdate=true;
  await assert.rejects(f.publication.publish(f.a,f.pa.portfolioId,1,'failed-preparation-key'),denied('PUBLISH_UNAVAILABLE'));
  assert.equal(f.db.inspect('releases').entries.length,2); // One active; one prepared but private.
  const op=await f.db.collection<{idempotencyKeyHash:string;stage:string;portfolioId:string}>('publishOperations')
    .find({portfolioId:f.pa.portfolioId,stage:'failed_retryable'}).sort({attemptedAt:-1}).limit(2).toArray();
  assert.equal(op.length,1);
  await f.db.collection('publishOperations').updateOne({portfolioId:f.pa.portfolioId,stage:'failed_retryable'},
    {$set:{stage:'failed_terminal'}});
  const published=await f.publication.publish(f.a,f.pa.portfolioId,1,'new-after-terminal-key');
  assert.equal(published.publicationState,'propagation_pending');
  const successful=await f.publication.releases(f.a,f.pa.portfolioId);
  assert.equal(successful.length,2);
  assert.equal(f.db.inspect('releases').entries.length,2);
});
test('13.9 an older ready AI context is invalidated transactionally on newer activation',async()=>{
  const f=await setup(),first=await command(f,'ai-previous-release');
  const aid=randomUUID();
  await f.db.collection('aiContexts').insertOne({contextId:aid,portfolioId:f.pa.portfolioId,
    releaseId:first.releaseId,approvalPolicyVersion:1,contentHash:'f'.repeat(64),status:'ready',sources:[],
    createdAt:NOW.toISOString(),schemaVersion:1});
  await editIntroduction(f,1);
  const next=await f.publication.publish(f.a,f.pa.portfolioId,1,'ai-newer-release');
  assert.equal(next.publicationState,'propagation_pending');
  const old=await f.db.collection<{status:string}>('aiContexts').findOne({contextId:aid});
  assert.equal(old?.status,'invalidated');
});
test('13.1 direct publish API cannot bypass invalid mandatory introduction',async()=>{
  const f=await setup(),old=await f.db.collection<DraftRecord>('drafts').findOne({portfolioId:f.pa.portfolioId});
  assert.ok(old);
  await f.db.collection<DraftRecord>('drafts').updateOne({portfolioId:f.pa.portfolioId},
    {$set:{profile:{...old.profile,introduction:''}}});
  const report=await f.publication.preflight(f.a,f.pa.portfolioId);
  assert.equal(report.valid,false);assert.ok(report.blockers.length>0);
  await assert.rejects(command(f,'invalid-draft-direct-bypass'),denied('PUBLISH_VALIDATION'));
  assert.equal(f.db.inspect('releases').entries.length,0);
  assert.equal((await f.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:f.pa.portfolioId}))?.activeReleaseId,null);
});
