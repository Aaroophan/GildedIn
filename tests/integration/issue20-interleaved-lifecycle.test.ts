/** Issue 20.3 / 20.5: synthetic interleaved TWO-TENANT lifecycle, durable side effects.
 * FakeMongo is NOT real MongoDB transaction semantics; real tier gate remains BLOCKED. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {FakeMongoDatabase} from '../../src/testing/mongo-fake.ts';
import {FakeMongoTransactionRunner} from '../../src/testing/mongo-transactions.ts';
import {INDEX_MANIFEST} from '../../src/infrastructure/mongodb/manifest.ts';
import {MongoTenancyRepository} from '../../src/infrastructure/mongodb/tenancy-repository.ts';
import {MongoPublicationWorkspace} from '../../src/infrastructure/mongodb/publication-workspace.ts';
import {MongoContentRepository} from '../../src/infrastructure/mongodb/content-repository.ts';
import {MongoModerationWorkspace} from '../../src/infrastructure/mongodb/moderation-workspace.ts';
import {MongoAccountLifecycle} from '../../src/infrastructure/mongodb/account-lifecycle.ts';
import {MemoryPrivateObjectStore} from '../../src/infrastructure/media/private-store.ts';
import {parseCreationCommand} from '../../src/domain/tenancy/commands.ts';
import {parseCanonicalSlug} from '../../src/shared/domain/validation.ts';
import {parsePublicRoute} from '../../src/domain/tenancy/routing.ts';
import {parseAccountId,parseSessionId} from '../../src/shared/domain/identifiers.ts';
import {ModerationDenied} from '../../src/domain/moderation/contracts.ts';
import {PublicationDenied} from '../../src/domain/publishing/errors.ts';
import {publicContentFromRelease,findInPublicSearch} from '../../src/domain/delivery/public-artifacts.ts';
import {liveFeatureAllowed} from '../../src/domain/operations/deployment-gates.ts';
import type {AccountRecord,SessionRecord,DraftRecord,PortfolioRecord,ReleaseRecord,MediaRecord} from '../../src/domain/persistence/models.ts';
import type {AuthenticatedActor} from '../../src/domain/identity/contracts.ts';
const NOW=new Date('2026-11-30T00:00:00.000Z'),ORIGIN='https://aaroophan.dev';
const denied=(code:string)=>(e:unknown)=>e instanceof ModerationDenied&&e.code===code;
const publishDenied=(code:string)=>(e:unknown)=>e instanceof PublicationDenied&&e.code===code;
async function fixture(){
 const db=new FakeMongoDatabase();
 for(const ix of INDEX_MANIFEST)await db.collection(ix.collection).createIndex(ix.keys,{name:ix.name,
  ...(ix.unique?{unique:true}:{}),...(ix.partialFilterExpression?{partialFilterExpression:ix.partialFilterExpression}:{})});
 const clock={now:new Date(NOW)},now=()=>new Date(clock.now),tx=new FakeMongoTransactionRunner(db);
 const tenancy=new MongoTenancyRepository(db,tx,now),content=new MongoContentRepository(db,tx,now);
 const publication=new MongoPublicationWorkspace(db,tx,'synthetic-issue20-secret-1234567890123456789012',ORIGIN,
  {revalidate:async()=>({verified:false})},now),moderation=new MongoModerationWorkspace(db,tx,now);
 const store=new MemoryPrivateObjectStore(),lifecycle=new MongoAccountLifecycle(db,tx,store,now);
 async function actor(admin=false):Promise<AuthenticatedActor>{
  const accountId=parseAccountId(randomUUID()),sessionId=parseSessionId(randomUUID()),sessionLookupId=randomUUID();
  await db.collection<AccountRecord>('accounts').insertOne({accountId,status:'active',displayName:'Synthetic Only',preferredLocale:'en',
   platformRoles:admin?['user','admin']:['user'],securityVersion:1,createdAt:NOW.toISOString(),updatedAt:NOW.toISOString(),schemaVersion:1});
  await db.collection<SessionRecord>('sessions').insertOne({sessionId,accountId,sessionLookupId,verifierHash:'synthetic',
   securityVersion:1,createdAt:NOW,authenticatedAt:NOW,lastSeenAt:NOW,authProvider:'github',
   idleExpiresAt:new Date(NOW.getTime()+3600000),absoluteExpiresAt:new Date(NOW.getTime()+86400000),
   expiresAt:new Date(NOW.getTime()+86400000),schemaVersion:1});
  return {accountId,sessionId,sessionLookupId,securityVersion:1,authProvider:'github',authenticatedAt:NOW};
 }
 const a=await actor(),b=await actor(),admin=await actor(true);
 const create=(who:AuthenticatedActor,slug:string)=>tenancy.create(who,parseCreationCommand({slug,
  displayName:'Synthetic '+slug,identityLabel:'Developer',introduction:'This is a synthetic public test person.',
  templatePreset:'signature',firstProject:{title:'Project '+slug,summary:'Synthetic project summary.'}}),randomUUID(),ORIGIN);
 const pa=await create(a,'issue20-alpha'),pb=await create(b,'issue20-bravo');
 async function read(slug='issue20-alpha',form:'path'|'subdomain'='path',route='/'){
  const parsed=parsePublicRoute(route);assert.ok(parsed);
  return tenancy.resolvePublic(parseCanonicalSlug(slug),parsed,form,ORIGIN);
 }
 const control=(id=pa.portfolioId)=>db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:id});
 async function publish(actor=a,id=pa.portfolioId,key=`publish-${randomUUID()}`){
  const draft=await db.collection<DraftRecord>('drafts').findOne({portfolioId:id});assert.ok(draft);
  return publication.publish(actor,id,draft.revision,key);
 }
 async function suspend(id=pa.portfolioId,who=admin){const p=await control(id);assert.ok(p);
  return moderation.moderate(who,id,undefined,{action:'apply',scope:'portfolio',effect:'suspend',
   reasonCode:'phishing',expectedSecurityVersion:p.securityVersion});}
 return {db,tx,clock,now,tenancy,content,publication,moderation,lifecycle,store,a,b,admin,pa,pb,
  create,read,publish,control,suspend};
}
test('20.3 a collided tenant slug cannot create a second claim or portfolio',async()=>{
 const f=await fixture(),before=f.db.inspect('portfolios').entries.length;
 await assert.rejects(f.create(f.b,'issue20-alpha'));
 assert.equal(f.db.inspect('portfolios').entries.length,before);
 assert.equal(f.db.inspect('slugClaims').entries.filter(x=>x.slugNormalized==='issue20-alpha').length,1);
});
test('20.3 lost publish response reuses original operation, retaining exactly one release',async()=>{
 const f=await fixture(),key='issue20-lost-response-identity';
 const first=await f.publish(f.a,f.pa.portfolioId,key),retry=await f.publish(f.a,f.pa.portfolioId,key);
 assert.equal(first.operationId,retry.operationId);assert.equal(first.releaseId,retry.releaseId);
 assert.equal(f.db.inspect('releases').entries.length,1);
 assert.equal((await f.control())?.activeReleaseId,first.releaseId);
});
test('20.3 audit write failure prevents active pointer, retry preserves safety',async()=>{
 const f=await fixture(),key='issue20-audit-retry-key';f.db.inspect('auditEvents').failNextInsert=true;
 await assert.rejects(f.publish(f.a,f.pa.portfolioId,key),publishDenied('PUBLISH_UNAVAILABLE'));
 assert.equal((await f.control())?.activeReleaseId,null);
 assert.equal((await f.read()).kind,'not_found');
 const retry=await f.publish(f.a,f.pa.portfolioId,key);
 assert.ok(retry.releaseId);assert.equal(f.db.inspect('releases').entries.length,1);
});
test('20.3 pointer interruption leaves prepared release private, same key recovers one activation',async()=>{
 const f=await fixture(),key='issue20-pointer-interrupt';f.db.inspect('portfolios').failNextUpdate=true;
 await assert.rejects(f.publish(f.a,f.pa.portfolioId,key),publishDenied('PUBLISH_UNAVAILABLE'));
 assert.equal((await f.control())?.activeReleaseId,null);
 assert.notEqual((await f.read()).kind,'allowed');
 const resumed=await f.publish(f.a,f.pa.portfolioId,key);
 assert.equal(resumed.activeReleaseId,resumed.releaseId);
 assert.equal(f.db.inspect('releases').entries.length,1);
});
test('20.2 second owner cannot publish, restore or moderate another tenant',async()=>{
 const f=await fixture(),first=await f.publish();const before=f.db.inspect('releases').entries.length;
 await assert.rejects(f.publish(f.b,f.pa.portfolioId,'cross-tenant-forgery-20'),publishDenied('PUBLISH_NOT_FOUND'));
 await assert.rejects(f.publication.restore(f.b,f.pa.portfolioId,first.releaseId as never,0,
  'restore-foreign-20','RESTORE_DRAFT'),publishDenied('PUBLISH_NOT_FOUND'));
 await assert.rejects(f.suspend(f.pa.portfolioId,f.b),denied('FORBIDDEN'));
 assert.equal(f.db.inspect('releases').entries.length,before);
 assert.equal((await f.control())?.activeReleaseId,first.releaseId);
});
test('20.5 report, audited moderation, stale public view and both host forms denied instantly',async()=>{
 const f=await fixture();await f.publish();const old=await f.read();assert.equal(old.kind,'allowed');
 const other=await f.read('issue20-bravo');assert.equal(other.kind,'not_found');
 if(old.kind!=='allowed')throw Error('expected published');
 const res=await f.moderation.submitReport(old,'phishing','/','Synthetic only');assert.equal(res.accepted,true);
 const before=JSON.stringify(f.db.inspect<ReleaseRecord>('releases').entries);
 await f.suspend();
 assert.notEqual((await f.read()).kind,'allowed');assert.notEqual((await f.read('issue20-alpha','subdomain')).kind,'allowed');
 assert.equal(JSON.stringify(f.db.inspect<ReleaseRecord>('releases').entries),before);
 assert.equal(f.db.inspect('moderationPolicies').entries.length>0,true);
 assert.equal(f.db.inspect('auditEvents').entries.some(x=>x.kind==='moderation.change'),true);
});
test('20.3 concurrent stale moderator security version cannot lift prior suspension',async()=>{
 const f=await fixture();await f.publish();const prior=await f.control();assert.ok(prior);
 await f.suspend();const suppressed=await f.control();assert.ok(suppressed);
 await assert.rejects(f.moderation.moderate(f.admin,f.pa.portfolioId,undefined,{action:'lift',scope:'portfolio',
  effect:'suspend',reasonCode:'phishing',expectedSecurityVersion:prior.securityVersion}),denied('CONFLICT'));
 assert.equal((await f.control())?.status,'suspended');assert.equal((await f.control())?.securityVersion,suppressed.securityVersion);
});
test('20.5 owner deletion first suppresses public then removes account, impossible to republish',async()=>{
 const f=await fixture();await f.publish();assert.equal((await f.read()).kind,'allowed');
 const op=await f.lifecycle.beginDeletion(f.a,randomUUID());assert.equal(op.publicSuppressed,true);
 assert.notEqual((await f.read()).kind,'allowed');
 await assert.rejects(f.publish(),publishDenied('PUBLISH_FORBIDDEN'));
 const checkpoint=await f.lifecycle.reconcile(op.operationId,8);assert.equal(checkpoint.stage,'completed');
 assert.equal(await f.db.collection('accounts').findOne({accountId:f.a.accountId}),null);
 assert.equal(await f.db.collection('sessions').findOne({accountId:f.a.accountId}),null);
 assert.notEqual((await f.read()).kind,'allowed');
 assert.equal((await f.db.collection<{kind:string}>('slugClaims').findOne({portfolioId:f.pa.portfolioId}))?.kind,'reserved');
});
test('20.7 optional outage / emergency switch never changes immutable public release pointer',async()=>{
 const f=await fixture(),release=await f.publish(),original=(await f.control())?.activeReleaseId;
 for(const feature of [undefined,'off','on'] as const){
  assert.equal(liveFeatureAllowed(feature,true),false);
  assert.equal((await f.control())?.activeReleaseId,original);
 }
 assert.equal((await f.read()).kind,'allowed');assert.equal(release.releaseId,original);
});
