/** Isolated synthetic Mongo and private object-store tests; NEVER production provider evidence. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {FakeMongoDatabase} from '../../src/testing/mongo-fake.ts';
import {FakeMongoTransactionRunner} from '../../src/testing/mongo-transactions.ts';
import {INDEX_MANIFEST} from '../../src/infrastructure/mongodb/manifest.ts';
import {MongoMediaWorkspace} from '../../src/infrastructure/mongodb/media-workspace.ts';
import {MongoTenancyRepository} from '../../src/infrastructure/mongodb/tenancy-repository.ts';
import {MongoMediaQuotaRepository,initializeLocalMediaQuota} from '../../src/infrastructure/mongodb/quota.ts';
import {MongoContentRepository} from '../../src/infrastructure/mongodb/content-repository.ts';
import {MemoryPrivateObjectStore} from '../../src/infrastructure/media/private-store.ts';
import {MediaDenied,conservativePdfScreen} from '../../src/domain/media/contracts.ts';
import type {MediaProcessor,MediaKind} from '../../src/domain/media/contracts.ts';
import {parseCreationCommand} from '../../src/domain/tenancy/commands.ts';
import {parseAccountId,parseSessionId} from '../../src/shared/domain/identifiers.ts';
import type {AuthenticatedActor} from '../../src/domain/identity/contracts.ts';
import type {AccountRecord,SessionRecord,ReleaseRecord} from '../../src/domain/persistence/models.ts';
import {canonicalJson} from '../../src/shared/domain/limits.ts';
const NOW=new Date('2026-11-28T10:00:00.000Z'),ORIGIN='https://aaroophan.dev';
const denied=(code:string)=>(e:unknown)=>e instanceof MediaDenied&&e.code===code;
const example=(kind:'image'|'resume_pdf'='image')=>kind==='image'?{
  name:'sample.png',mimeType:'image/png',bytes:100
}:{name:'resume.pdf',mimeType:'application/pdf',bytes:100};
const fakePhoto=new Uint8Array(100).fill(20);
const pdfSource=new TextEncoder().encode('%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Count 0 >> endobj\nxref\n0 1\n0000000000 65535 f \ntrailer << /Root 1 0 R >>\nstartxref\n114\n%%EOF\n');
class FakeProcessor implements MediaProcessor {
  fail=false;hook:(()=>Promise<void>)|null=null;
  async normalize(kind:MediaKind,mime:string,bytes:Uint8Array){
    if(this.fail)throw new MediaDenied('MEDIA_UNSAFE');
    if(this.hook)await this.hook();
    if(kind==='resume_pdf'){
      if(mime!=='application/pdf')throw new MediaDenied('MEDIA_UNSAFE');
      conservativePdfScreen(bytes);
      return {verifiedMimeType:'application/pdf',originalBytes:bytes.length,
        pdf:{parseOk:true,aiExtractionAllowed:false as const},
        variants:[{kind:'pdf' as const,mimeType:'application/pdf',bytes:new Uint8Array(bytes)}]};
    }
    if(mime!=='image/png')throw new MediaDenied('MEDIA_UNSAFE');
    return {verifiedMimeType:'image/png',originalBytes:bytes.length,
      image:{width:64,height:64,orientationApplied:false},
      variants:[{kind:'display' as const,mimeType:'image/webp',bytes:new Uint8Array([82,73,70,70,1])},
        {kind:'thumb' as const,mimeType:'image/webp',bytes:new Uint8Array([82,73,70,70,2])}]};
  }
}
async function setup(capacity=15*1048576){
  const db=new FakeMongoDatabase();
  for(const ix of INDEX_MANIFEST)await db.collection(ix.collection).createIndex(ix.keys,{name:ix.name,
    ...(ix.unique?{unique:true}:{}),...(ix.partialFilterExpression?{partialFilterExpression:ix.partialFilterExpression}:{})});
  const tx=new FakeMongoTransactionRunner(db);
  const tenancy=new MongoTenancyRepository(db,tx,()=>new Date(NOW));
  async function actor():Promise<AuthenticatedActor>{
    const accountId=parseAccountId(randomUUID()),sessionId=parseSessionId(randomUUID()),sessionLookupId=randomUUID();
    await db.collection<AccountRecord>('accounts').insertOne({accountId,status:'active',displayName:'Synthetic Media Owner',
      preferredLocale:'en',platformRoles:['user'],securityVersion:1,createdAt:NOW.toISOString(),updatedAt:NOW.toISOString(),schemaVersion:1});
    await db.collection<SessionRecord>('sessions').insertOne({sessionId,accountId,sessionLookupId,verifierHash:'fake',
      securityVersion:1,createdAt:NOW,authenticatedAt:NOW,lastSeenAt:NOW,
      idleExpiresAt:new Date(NOW.getTime()+3600000),absoluteExpiresAt:new Date(NOW.getTime()+86400000),
      expiresAt:new Date(NOW.getTime()+86400000),authProvider:'github',schemaVersion:1});
    return {accountId,sessionId,sessionLookupId,securityVersion:1,authProvider:'github',authenticatedAt:NOW};
  }
  const a=await actor(),b=await actor();
  const create=(who:AuthenticatedActor,slug:string)=>tenancy.create(who,parseCreationCommand({slug,
    displayName:'Synthetic Media',identityLabel:'Designer',introduction:'Synthetic media fixture',templatePreset:'signature'}),
    randomUUID(),ORIGIN);
  const pa=await create(a,'photo-owner-a'),pb=await create(b,'photo-owner-b');
  await initializeLocalMediaQuota(db,capacity,true,NOW);
  const store=new MemoryPrivateObjectStore(),processor=new FakeProcessor();
  const media=new MongoMediaWorkspace(db,store,processor,tx,()=>new Date(NOW));
  const quota=new MongoMediaQuotaRepository(db,()=>new Date(NOW));
  const content=new MongoContentRepository(db,tx,()=>new Date(NOW));
  return {db,tx,tenancy,a,b,pa,pb,store,processor,media,quota,content};
}
async function uploaded(f:Awaited<ReturnType<typeof setup>>,who=f.a,id=f.pa.portfolioId,key=randomUUID()){
  const result=await f.media.intent(who,id,example(),key);
  await f.media.upload(who,id,result.reservationId,fakePhoto);
  const record=await f.media.finalize(who,id,result.reservationId);
  return {result,record};
}
const settings=()=>({altText:'Blue synthetic illustration',decorative:false,crop:'square',focal:{x:0.25,y:0.8}});
test('12.1 zero capacity bootstrap requires deliberate local approval',async()=>{
  const db=new FakeMongoDatabase();
  await assert.rejects(initializeLocalMediaQuota(db,100,false),{code:'PERSISTENCE_UNAVAILABLE'});
  assert.equal(db.inspect('quotaBuckets').entries.length,0);
});
test('12.2 admit private intent without any provider object or public release',async()=>{
  const f=await setup(),claim=await f.media.intent(f.a,f.pa.portfolioId,example(),'safe-intent-key-01');
  assert.equal(claim.state,'intent_issued');assert.equal(f.store.objects.size,0);
  assert.equal(f.db.inspect('releases').entries.length,0);
  assert.equal((await f.quota.currentUsage({accountId:f.a.accountId,sessionVerified:true,securityVersion:1},f.pa.portfolioId))?.reservedOriginalFiles,1);
});
test('12.2 same intent replays one reservation and refuses changed size',async()=>{
  const f=await setup(),key='safe-intent-key-02';
  const first=await f.media.intent(f.a,f.pa.portfolioId,example(),key);
  const second=await f.media.intent(f.a,f.pa.portfolioId,example(),key);
  assert.equal(first.reservationId,second.reservationId);assert.equal(f.db.inspect('uploadReservations').entries.length,1);
  await assert.rejects(f.media.intent(f.a,f.pa.portfolioId,{...example(),bytes:101},key),denied('MEDIA_CONFLICT'));
});
test('12.2 parallel key replay cannot double-reserve owner quota',async()=>{
  const f=await setup();const result=await Promise.allSettled([...Array(6)].map(()=>
    f.media.intent(f.a,f.pa.portfolioId,example(),'parallel-idempotent-key')));
  const ok=result.filter(x=>x.status==='fulfilled');assert.ok(ok.length>=1);
  const r=await f.quota.currentUsage({accountId:f.a.accountId,sessionVerified:true,securityVersion:1},f.pa.portfolioId);
  assert.equal(r?.reservedOriginalFiles,1);
});
test('12.2 cross-owner and forged actor cannot upload into existing reservation',async()=>{
  const f=await setup(),claim=await f.media.intent(f.a,f.pa.portfolioId,example(),'safe-intent-key-03');
  await assert.rejects(f.media.upload(f.b,f.pa.portfolioId,claim.reservationId,fakePhoto),denied('MEDIA_NOT_FOUND'));
  await assert.rejects(f.media.intent({...f.a,securityVersion:999},f.pa.portfolioId,example(),'fake-actor-key'),
    denied('MEDIA_AUTH_REQUIRED'));
  assert.equal(f.store.objects.size,0);
});
test('12.3 staging exact bytes and accepted finalize make normalized private variants',async()=>{
  const f=await setup(),claim=await f.media.intent(f.a,f.pa.portfolioId,example(),'safe-intent-key-04');
  await assert.rejects(f.media.upload(f.a,f.pa.portfolioId,claim.reservationId,new Uint8Array(99)),
    denied('MEDIA_FILE_LIMIT'));
  assert.equal((await f.media.upload(f.a,f.pa.portfolioId,claim.reservationId,fakePhoto)).status,'staged_private');
  assert.equal((await f.media.finalize(f.a,f.pa.portfolioId,claim.reservationId)).state,'ready_private');
  assert.equal(f.store.objects.has(`staging/${claim.reservationId}`),false);
  assert.equal((await f.media.ownerBytes(f.a,f.pa.portfolioId,claim.mediaId,'thumb')).mime,'image/webp');
  assert.equal(f.db.inspect('releases').entries.length,0);
});
test('12.5 double finalize does not double charge and lost ACK is recoverable',async()=>{
  const f=await setup(),claim=await f.media.intent(f.a,f.pa.portfolioId,example(),'safe-intent-key-05');
  await f.media.upload(f.a,f.pa.portfolioId,claim.reservationId,fakePhoto);
  const first=await f.media.finalize(f.a,f.pa.portfolioId,claim.reservationId);
  const again=await f.media.finalize(f.a,f.pa.portfolioId,claim.reservationId);
  assert.equal(first.state,'ready_private');assert.equal(again.state,'ready_private');
  const u=await f.quota.currentUsage({accountId:f.a.accountId,sessionVerified:true,securityVersion:1},f.pa.portfolioId);
  assert.equal(u?.committedOriginalFiles,1);assert.equal(u?.committedBytes,100);assert.equal(u?.reservedOriginalFiles,0);
});
test('12.5 decoder rejection cleans staged bytes and releases reservation',async()=>{
  const f=await setup(),claim=await f.media.intent(f.a,f.pa.portfolioId,example(),'safe-intent-key-06');
  await f.media.upload(f.a,f.pa.portfolioId,claim.reservationId,fakePhoto);f.processor.fail=true;
  await assert.rejects(f.media.finalize(f.a,f.pa.portfolioId,claim.reservationId),denied('MEDIA_UNSAFE'));
  assert.equal(f.store.objects.size,0);
  const u=await f.quota.currentUsage({accountId:f.a.accountId,sessionVerified:true,securityVersion:1},f.pa.portfolioId);
  assert.equal(u?.reservedBytes,0);assert.equal(u?.committedBytes,0);
  assert.equal(f.db.inspect('mediaAssets').entries[0].state,'rejected');
});
test('12.5 provider DELETE outage retains reservation and does not claim success',async()=>{
  const f=await setup(),claim=await f.media.intent(f.a,f.pa.portfolioId,example(),'safe-intent-key-07');
  await f.media.upload(f.a,f.pa.portfolioId,claim.reservationId,fakePhoto);f.processor.fail=true;f.store.failDelete=true;
  await assert.rejects(f.media.finalize(f.a,f.pa.portfolioId,claim.reservationId),denied('MEDIA_UNAVAILABLE'));
  const u=await f.quota.currentUsage({accountId:f.a.accountId,sessionVerified:true,securityVersion:1},f.pa.portfolioId);
  assert.equal(u?.reservedOriginalFiles,1);assert.equal(f.db.inspect('mediaAssets').entries[0].state,'processing');
});
test('12.3 failed private storage upload preserves quota until provider cleanup proof',async()=>{
  const f=await setup(),claim=await f.media.intent(f.a,f.pa.portfolioId,example(),'safe-intent-key-08');
  f.store.failWrite=true;await assert.rejects(f.media.upload(f.a,f.pa.portfolioId,claim.reservationId,fakePhoto),
    denied('MEDIA_UNAVAILABLE'));
  const u=await f.quota.currentUsage({accountId:f.a.accountId,sessionVerified:true,securityVersion:1},f.pa.portfolioId);
  assert.equal(u?.committedBytes,0);assert.equal(f.db.inspect('releases').entries.length,0);
});
test('12.6 private normalized image approval requires alt and never publishes',async()=>{
  const f=await setup(),a=await uploaded(f);
  assert.equal((await f.media.approveImage(f.a,f.pa.portfolioId,a.result.mediaId,settings())).state,'ready_public');
  await assert.rejects(f.media.approveImage(f.a,f.pa.portfolioId,a.result.mediaId,{...settings(),altText:''}),
    denied('MEDIA_INVALID'));
  assert.equal(f.db.inspect('releases').entries.length,0);
  await assert.rejects(f.media.ownerBytes(f.b,f.pa.portfolioId,a.result.mediaId,'display'),denied('MEDIA_NOT_FOUND'));
});
test('12.6 no author can approve a foreign or an unfinished upload',async()=>{
  const f=await setup(),claim=await f.media.intent(f.a,f.pa.portfolioId,example(),'safe-intent-key-09');
  await assert.rejects(f.media.approveImage(f.a,f.pa.portfolioId,claim.mediaId,settings()),denied('MEDIA_CONFLICT'));
  await assert.rejects(f.media.approveImage(f.b,f.pa.portfolioId,claim.mediaId,settings()),denied('MEDIA_NOT_FOUND'));
});
test('12.4 private PDF can be downloaded but cannot be approved for a public release',async()=>{
  const f=await setup(),src=pdfSource,claim=await f.media.intent(f.a,f.pa.portfolioId,
    {name:'resume.pdf',mimeType:'application/pdf',bytes:src.length},'safe-pdf-intent-key');
  await f.media.upload(f.a,f.pa.portfolioId,claim.reservationId,src);
  const accepted=await f.media.finalize(f.a,f.pa.portfolioId,claim.reservationId);
  assert.equal(accepted.state,'ready_private');
  const data=await f.media.ownerBytes(f.a,f.pa.portfolioId,claim.mediaId,'pdf');
  assert.deepEqual(data.bytes,src);assert.equal(data.mime,'application/pdf');
  await assert.rejects(f.media.approveImage(f.a,f.pa.portfolioId,claim.mediaId,settings()),denied('MEDIA_CONFLICT'));
});
test('12.7 ordinary deletion of orphan releases quota once and removes all private bytes',async()=>{
  const f=await setup(),a=await uploaded(f);
  const r=await f.media.delete(f.a,f.pa.portfolioId,a.result.mediaId);
  assert.equal(r.state,'deleted');assert.equal(f.store.objects.size,0);
  const again=await f.media.delete(f.a,f.pa.portfolioId,a.result.mediaId);
  assert.equal(again.state,'deleted');
  const u=await f.quota.currentUsage({accountId:f.a.accountId,sessionVerified:true,securityVersion:1},f.pa.portfolioId);
  assert.equal(u?.committedBytes,0);assert.equal(u?.committedOriginalFiles,0);
});
test('12.7 provider deletion failure preserves committed capacity and blocks old owner URL',async()=>{
  const f=await setup(),a=await uploaded(f);f.store.failDelete=true;
  const result=await f.media.delete(f.a,f.pa.portfolioId,a.result.mediaId);
  assert.equal(result.state,'deletion_pending');
  await assert.rejects(f.media.ownerBytes(f.a,f.pa.portfolioId,a.result.mediaId,'display'),denied('MEDIA_NOT_FOUND'));
  const u=await f.quota.currentUsage({accountId:f.a.accountId,sessionVerified:true,securityVersion:1},f.pa.portfolioId);
  assert.equal(u?.committedOriginalFiles,1);
  f.store.failDelete=false;assert.equal((await f.media.delete(f.a,f.pa.portfolioId,a.result.mediaId)).state,'deleted');
});
test('12.8 privacy erasure requires recent login, preserves audit, and immediately denies media delivery',async()=>{
  const f=await setup(),a=await uploaded(f);await f.media.approveImage(f.a,f.pa.portfolioId,a.result.mediaId,settings());
  await assert.rejects(f.media.delete({...f.a,authenticatedAt:new Date(NOW.getTime()-3600_000)},
    f.pa.portfolioId,a.result.mediaId,true),{code:'REAUTHENTICATION_REQUIRED'});
  assert.equal((await f.media.delete(f.a,f.pa.portfolioId,a.result.mediaId,true)).state,'deleted');
  await assert.rejects(f.media.ownerBytes(f.a,f.pa.portfolioId,a.result.mediaId,'thumb'),denied('MEDIA_NOT_FOUND'));
  const audit=f.db.inspect('auditEvents').entries.filter(e=>e.kind==='media.erase');
  assert.equal(audit.length,1);assert.equal(audit[0].kind,'media.erase');
  assert.equal(JSON.stringify(audit).includes('Blue synthetic'),false);
});
test('12.7 retained immutable release prevents routine deletion without any reliance on UI count',async()=>{
  const f=await setup(),a=await uploaded(f),id=f.pa.portfolioId;
  const payload={title:'synthetic release'},json=canonicalJson(payload);
  const release:ReleaseRecord={releaseId:randomUUID() as never,portfolioId:id,sequence:1,
    publicationOperationId:randomUUID() as never,createdFromDraftRevision:0,createdAt:NOW.toISOString(),
    schemaVersion:1,rendererVersion:'1',blockRegistryVersion:'1',serializerVersion:'1',
    contentHash:createHash('sha256').update(json).digest('hex'),canonicalPayloadBytes:Buffer.byteLength(json),
    payload,mediaRefs:[a.result.mediaId],searchArtifact:{},seoArtifact:{},
    manifest:{compilationVersion:'1',enabledRoutes:['/'],sourceContentIds:[],warnings:[]}};
  await f.db.collection('releases').insertOne(release);
  await assert.rejects(f.media.delete(f.a,id,a.result.mediaId),denied('MEDIA_IN_USE'));
  assert.ok(f.store.objects.size>0);assert.equal(f.db.inspect('mediaAssets').entries[0].state,'ready_private');
  const purged=await f.media.delete(f.a,id,a.result.mediaId,true);
  assert.equal(purged.retainedReferences,1);
  const impact=f.db.inspect('mediaAssets').entries.find(m=>m.mediaId===a.result.mediaId)?.privacyErasureImpact;
  assert.deepEqual(impact,{releaseIds:[release.releaseId],draftReferenced:false});
  await assert.rejects(f.media.publicBytes(id,a.result.mediaId,release,'display'),denied('MEDIA_NOT_FOUND'));
});
test('12.9 released media remains denied when file has not been explicitly approved',async()=>{
  const f=await setup(),a=await uploaded(f),id=f.pa.portfolioId;
  const release={portfolioId:id,mediaRefs:[a.result.mediaId]} as ReleaseRecord;
  await assert.rejects(f.media.publicBytes(id,a.result.mediaId,release,'display'),denied('MEDIA_NOT_FOUND'));
  await f.media.approveImage(f.a,id,a.result.mediaId,settings());
  assert.equal((await f.media.publicBytes(id,a.result.mediaId,release,'display')).mime,'image/webp');
  await assert.rejects(f.media.publicBytes(id,a.result.mediaId,{...release,mediaRefs:[]},'display'),
    denied('MEDIA_NOT_FOUND'));
  await assert.rejects(f.media.publicBytes(f.pb.portfolioId,a.result.mediaId,release,'display'),
    denied('MEDIA_NOT_FOUND'));
});
test('12.10 parallel owner and global quota admissions cannot overshoot one ledger',async()=>{
  const f=await setup(140000);
  const outputs=await Promise.allSettled([f.media.intent(f.a,f.pa.portfolioId,example(),'unique-capacity-key-a'),
    f.media.intent(f.b,f.pb.portfolioId,example(),'unique-capacity-key-b')]);
  assert.equal(outputs.filter(x=>x.status==='fulfilled').length,1);
  const all=f.db.inspect('quotaBuckets').entries[0];
  assert.ok((all.global as {reservedPhysicalBytes:number}).reservedPhysicalBytes<=140000);
});

test('12.8 privacy erasure during image normalization tombstones immediately; finalizer cleans bytes and quota',async()=>{
  const f=await setup(),claim=await f.media.intent(f.a,f.pa.portfolioId,example(),'erase-mid-decode-001');
  await f.media.upload(f.a,f.pa.portfolioId,claim.reservationId,fakePhoto);
  let entered!:()=>void;let resume!:()=>void;
  const decoding=new Promise<void>(resolve=>{entered=resolve;});
  const unblock=new Promise<void>(resolve=>{resume=resolve;});
  f.processor.hook=async()=>{entered();await unblock;};
  const finishing=f.media.finalize(f.a,f.pa.portfolioId,claim.reservationId);
  await decoding;
  const pending=await f.media.delete(f.a,f.pa.portfolioId,claim.mediaId,true);
  assert.equal(pending.state,'deletion_pending');
  await assert.rejects(f.media.ownerBytes(f.a,f.pa.portfolioId,claim.mediaId,'thumb'),denied('MEDIA_NOT_FOUND'));
  resume();await assert.rejects(finishing,denied('MEDIA_CONFLICT'));
  assert.equal(f.store.objects.size,0);
  assert.equal(f.db.inspect('mediaAssets').entries.find(x=>x.mediaId===claim.mediaId)?.state,'deleted');
  const u=await f.quota.currentUsage({accountId:f.a.accountId,sessionVerified:true,securityVersion:1},f.pa.portfolioId);
  assert.equal(u?.committedOriginalFiles,0);assert.equal(u?.reservedOriginalFiles,0);
});
test('12.8 erasure after missing committed metadata reconciles journal physical quota on retry',async()=>{
  const f=await setup(),claim=await f.media.intent(f.a,f.pa.portfolioId,example(),'metadata-loss-001');
  await f.media.upload(f.a,f.pa.portfolioId,claim.reservationId,fakePhoto);
  await f.media.finalize(f.a,f.pa.portfolioId,claim.reservationId);
  // Simulate crash after quota finalization but before ready media metadata was committed.
  await f.db.collection('mediaAssets').updateOne({mediaId:claim.mediaId},{$set:{state:'processing',
    bytesOriginal:undefined,verifiedOriginalKey:undefined,variants:[]}});
  assert.equal((await f.media.delete(f.a,f.pa.portfolioId,claim.mediaId,true)).state,'deleted');
  const u=await f.quota.currentUsage({accountId:f.a.accountId,sessionVerified:true,securityVersion:1},f.pa.portfolioId);
  assert.equal(u?.committedOriginalFiles,0);assert.equal(u?.committedPhysicalBytes,0);
  assert.equal(f.store.objects.size,0);
});
test('12.5 explicit unfinished upload cancellation cleans staging then refunds reserved capacity exactly once',async()=>{
  const f=await setup(),claim=await f.media.intent(f.a,f.pa.portfolioId,example(),'cancel-upload-001');
  await f.media.upload(f.a,f.pa.portfolioId,claim.reservationId,fakePhoto);
  await assert.rejects(f.media.cancelIntent(f.b,f.pa.portfolioId,claim.reservationId),denied('MEDIA_NOT_FOUND'));
  assert.equal((await f.media.cancelIntent(f.a,f.pa.portfolioId,claim.reservationId)).state,'canceled');
  assert.equal((await f.media.cancelIntent(f.a,f.pa.portfolioId,claim.reservationId)).state,'canceled');
  const u=await f.quota.currentUsage({accountId:f.a.accountId,sessionVerified:true,securityVersion:1},f.pa.portfolioId);
  assert.equal(u?.reservedOriginalFiles,0);assert.equal(u?.committedOriginalFiles,0);
  assert.equal(f.store.objects.size,0);
  await assert.rejects(f.media.finalize(f.a,f.pa.portfolioId,claim.reservationId),denied('MEDIA_CONFLICT'));
});
test('12.5 failed provider cleanup retains reservation and tombstone until retry',async()=>{
  const f=await setup(),claim=await f.media.intent(f.a,f.pa.portfolioId,example(),'cancel-failure-001');
  await f.media.upload(f.a,f.pa.portfolioId,claim.reservationId,fakePhoto);f.store.failDelete=true;
  await assert.rejects(f.media.cancelIntent(f.a,f.pa.portfolioId,claim.reservationId),denied('MEDIA_UNAVAILABLE'));
  const before=await f.quota.currentUsage({accountId:f.a.accountId,sessionVerified:true,securityVersion:1},f.pa.portfolioId);
  assert.equal(before?.reservedOriginalFiles,1);
  assert.equal(f.db.inspect('mediaAssets').entries.find(x=>x.mediaId===claim.mediaId)?.state,'deletion_pending');
  f.store.failDelete=false;
  assert.equal((await f.media.cancelIntent(f.a,f.pa.portfolioId,claim.reservationId)).state,'canceled');
  const after=await f.quota.currentUsage({accountId:f.a.accountId,sessionVerified:true,securityVersion:1},f.pa.portfolioId);
  assert.equal(after?.reservedOriginalFiles,0);
});
