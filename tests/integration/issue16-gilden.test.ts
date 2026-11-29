/** Issue 16 fake-Mongo, transaction and release-bound AI regression. No production sockets. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {FakeMongoDatabase} from '../../src/testing/mongo-fake.ts';
import {FakeMongoTransactionRunner} from '../../src/testing/mongo-transactions.ts';
import {INDEX_MANIFEST} from '../../src/infrastructure/mongodb/manifest.ts';
import {MongoTenancyRepository} from '../../src/infrastructure/mongodb/tenancy-repository.ts';
import {MongoPublicationWorkspace} from '../../src/infrastructure/mongodb/publication-workspace.ts';
import {MongoContentRepository} from '../../src/infrastructure/mongodb/content-repository.ts';
import {MongoGildenWorkspace} from '../../src/infrastructure/mongodb/gilden-workspace.ts';
import {MongoAIContextRepository} from '../../src/infrastructure/mongodb/ai-context.ts';
import {parseCreationCommand} from '../../src/domain/tenancy/commands.ts';
import {parseAccountId,parseSessionId} from '../../src/shared/domain/identifiers.ts';
import type {AuthenticatedActor} from '../../src/domain/identity/contracts.ts';
import type {AccountRecord,SessionRecord,PortfolioRecord,ReleaseRecord,DraftRecord} from '../../src/domain/persistence/models.ts';
import {GildenDenied,parseReleaseGildenSources,defaultGildenSettings} from '../../src/domain/gilden/knowledge.ts';
import {canonicalJson} from '../../src/shared/domain/limits.ts';
const NOW=new Date('2026-11-29T12:00:00.000Z'),ORIGIN='https://aaroophan.dev';
const denied=(code:string)=>(e:unknown)=>e instanceof GildenDenied&&e.code===code;
async function setup(){
  const db=new FakeMongoDatabase();
  for(const ix of INDEX_MANIFEST)await db.collection(ix.collection).createIndex(ix.keys,{name:ix.name,
    ...(ix.unique?{unique:true}:{}),...(ix.partialFilterExpression?{partialFilterExpression:ix.partialFilterExpression}:{})});
  const tx=new FakeMongoTransactionRunner(db),now=()=>new Date(NOW);
  const tenancy=new MongoTenancyRepository(db,tx,now),content=new MongoContentRepository(db,tx,now);
  const publication=new MongoPublicationWorkspace(db,tx,'synthetic-only-secret-key-123456789011111',ORIGIN,
    {revalidate:async()=>({verified:false})},now);
  const gilden=new MongoGildenWorkspace(db,tx,now),reader=new MongoAIContextRepository(db,now);
  async function actor():Promise<AuthenticatedActor>{
    const accountId=parseAccountId(randomUUID()),sessionId=parseSessionId(randomUUID()),sessionLookupId=randomUUID();
    await db.collection<AccountRecord>('accounts').insertOne({accountId,status:'active',displayName:'Synthetic Person',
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
    introduction:'I build reliable distributed software with strongly typed boundaries and reproducible tests.',
    templatePreset:'signature'}),randomUUID(),ORIGIN);
  const pa=await create(a,'gilden-test-one'),pb=await create(b,'gilden-test-two');
  const portfolio=()=>db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:pa.portfolioId});
  const draft=()=>db.collection<DraftRecord>('drafts').findOne({portfolioId:pa.portfolioId});
  const status=(actor=a)=>gilden.ownerStatus(actor,pa.portfolioId);
  const approve=async(faqs:unknown[]=[])=>{
    const old=await draft();assert.ok(old);
    return gilden.draftApproval(a,pa.portfolioId,{sectionIds:[old.sections[0].sectionId],items:[],faqs,
      documents:[],articleIds:[]},old.revision,'ai-approve-unique-123');};
  const publish=async()=>{const old=await draft();assert.ok(old);
    return publication.publish(a,pa.portfolioId,old.revision,`ai-release-${old.revision}-key-123`);};
  const enable=async()=>{const p=await portfolio();assert.ok(p);
    return gilden.configure(a,pa.portfolioId,{enabled:true,agreement:true,settings:defaultGildenSettings},p.securityVersion);};
  const pause=async(denySourceId?:string)=>{const p=await portfolio();assert.ok(p);
    return gilden.configure(a,pa.portfolioId,{enabled:false,agreement:false,
      ...(denySourceId?{denySourceId}:{})},p.securityVersion);};
  return {db,tx,tenancy,publication,content,gilden,reader,a,b,pa,pb,portfolio,draft,status,approve,publish,enable,pause};
}
test('16.1 Gilden is off for newly claimed and even first published portfolio',async()=>{
  const f=await setup();assert.equal((await f.status()).enabled,false);
  await f.publish();assert.equal((await f.status()).enabled,false);
  assert.equal(f.db.inspect('aiContexts').entries.length,0);
  assert.equal(await f.reader.getCurrentApproved({portfolioId:f.pa.portfolioId,hostResolutionVerified:true}),null);
});
test('16.2 explicit Hero section approval is required before an active knowledge context can exist',async()=>{
  const f=await setup();await f.publish();
  await assert.rejects(f.enable(),denied('NOT_READY'));
  assert.equal((await f.portfolio())?.aiAccess.enabled,false);
  assert.equal(f.db.inspect('aiContexts').entries.length,0);
  assert.equal(f.db.inspect('auditEvents').entries.length>0,true); // prior portfolio events only
});
test('16.2 preview after approved private draft contains no public release change until Publish',async()=>{
  const f=await setup();const after=await f.approve();assert.equal(after.revision,1);
  const state=await f.status();assert.equal(state.sections.find(s=>s.type==='hero')?.approved,true);
  assert.equal(state.releasedSources.length,0);
  assert.equal((await f.portfolio())?.activeReleaseId,null);
});
test('16.3 approved Hero is present in immutable release sources, not entire draft or owner account',async()=>{
  const f=await setup();await f.approve([{id:'faqalpha',question:'What is this?',answer:'It is a public synthetic portfolio.',approved:true}]);
  const release=await f.publish();const raw=await f.db.collection<ReleaseRecord>('releases').findOne({releaseId:release.releaseId});
  assert.ok(raw);const sources=parseReleaseGildenSources(raw);
  assert.ok(sources.some(s=>s.sourceId==='hero:introduction'));
  assert.ok(sources.some(s=>s.sourceId==='faq:faqalpha'));
  assert.equal(JSON.stringify(raw.payload).includes('sessionLookupId'),false);
  assert.equal(JSON.stringify(raw.payload).includes('ownerAccountId'),false);
  assert.equal(JSON.stringify(raw.payload).includes('verifierHash'),false);
});
test('16.1 owner can enable with agreement and an eligible active published release',async()=>{
  const f=await setup();await f.approve();await f.publish();
  const changed=await f.enable();assert.equal(changed.enabled,true);assert.equal(changed.knowledgeStatus,'ready');
  assert.equal(f.db.inspect('aiContexts').entries.length,1);
  const control=await f.portfolio();assert.ok(control);assert.equal(control.aiAccess.enabled,true);
  const released=await f.db.collection<ReleaseRecord>('releases').findOne({releaseId:control.activeReleaseId});assert.ok(released);
  const verified=await f.reader.getVerifiedCurrentApproved({portfolioId:f.pa.portfolioId,hostResolutionVerified:true},released);
  assert.ok(verified);assert.equal(verified?.releaseId,control.activeReleaseId);
  assert.equal(verified?.compilerVersion,'gilden-v1');
  assert.equal(verified?.contentHash,createHash('sha256').update(canonicalJson(verified?.sources)).digest('hex'));
});
test('16.1 explicit agreement is mandatory: no silent enable or context insert',async()=>{
  const f=await setup();await f.approve();await f.publish();const original=await f.portfolio();assert.ok(original);
  await assert.rejects(f.gilden.configure(f.a,f.pa.portfolioId,{enabled:true,agreement:false},original.securityVersion));
  assert.equal((await f.portfolio())?.aiAccess.enabled,false);
  assert.equal(f.db.inspect('aiContexts').entries.length,0);
});
test('16.4 pause is effective immediately, changes generation, and invalidates active chat context',async()=>{
  const f=await setup();await f.approve();await f.publish();await f.enable();
  const before=await f.portfolio();assert.ok(before);
  const active=await f.db.collection<ReleaseRecord>('releases').findOne({releaseId:before.activeReleaseId});assert.ok(active);
  assert.ok(await f.reader.getVerifiedCurrentApproved({portfolioId:f.pa.portfolioId,hostResolutionVerified:true},active));
  await f.pause();const after=await f.portfolio();assert.ok(after);
  assert.equal(after.aiAccess.enabled,false);assert.ok(after.aiAccess.revocationVersion>before.aiAccess.revocationVersion);
  assert.equal(await f.reader.getVerifiedCurrentApproved({portfolioId:f.pa.portfolioId,hostResolutionVerified:true},active),null);
  assert.equal(f.db.inspect('auditEvents').entries.some((e:any)=>e.kind==='ai.approval.change'),true);
});
test('16.4 re-enabling cannot reuse a context from a prior revocation generation',async()=>{
  const f=await setup();await f.approve();await f.publish();await f.enable();await f.pause();await f.enable();
  const p=await f.portfolio();assert.ok(p);
  assert.equal(p.aiAccess.revocationVersion,3);
  const active=await f.db.collection<ReleaseRecord>('releases').findOne({releaseId:p.activeReleaseId});assert.ok(active);
  const current=await f.reader.getVerifiedCurrentApproved({portfolioId:f.pa.portfolioId,hostResolutionVerified:true},active);
  assert.equal(current?.approvalPolicyVersion,3);assert.equal(f.db.inspect('aiContexts').entries.length,2);
});
test('16.2 revoking a source and re-enabling uses strictly filtered current release context',async()=>{
  const f=await setup();await f.approve([{id:'faqalpha',question:'What?',answer:'Public synthetic knowledge.',approved:true}]);
  await f.publish();await f.enable();
  await f.pause('faq:faqalpha');await f.enable();
  const p=await f.portfolio();assert.ok(p);
  const active=await f.db.collection<ReleaseRecord>('releases').findOne({releaseId:p.activeReleaseId});assert.ok(active);
  const context=await f.reader.getVerifiedCurrentApproved({portfolioId:f.pa.portfolioId,hostResolutionVerified:true},active);
  assert.ok(context);assert.ok(context.sources.some(s=>s.sourceId==='hero:introduction'));
  assert.ok(!context.sources.some(s=>s.sourceId==='faq:faqalpha'));
});
test('16.4 suspension prevents new AI contexts even if prior context is ready',async()=>{
  const f=await setup();await f.approve();await f.publish();await f.enable();const p=await f.portfolio();assert.ok(p);
  const release=await f.db.collection<ReleaseRecord>('releases').findOne({releaseId:p.activeReleaseId});assert.ok(release);
  await f.db.collection<PortfolioRecord>('portfolios').updateOne({portfolioId:f.pa.portfolioId},{$set:{status:'suspended'}});
  assert.equal(await f.reader.getVerifiedCurrentApproved({portfolioId:f.pa.portfolioId,hostResolutionVerified:true},release),null);
});
test('16.1 foreign tenant cannot approve, enable, preview, or view another owner policy',async()=>{
  const f=await setup();await f.approve();await f.publish();
  await assert.rejects(f.status(f.b));
  await assert.rejects(f.gilden.draftApproval(f.b,f.pa.portfolioId,{sectionIds:[],items:[],faqs:[],documents:[],articleIds:[]},1,'foreign-attempt-123'));
  await assert.rejects(f.gilden.configure(f.b,f.pa.portfolioId,{enabled:false,agreement:false},0));
  assert.equal((await f.portfolio())?.aiAccess.enabled,false);
});
test('16.1 policy version CAS prevents stale-tab write and leaves audit/portfolio unchanged',async()=>{
  const f=await setup();await f.approve();await f.publish();const p=await f.portfolio();assert.ok(p);
  await f.gilden.configure(f.a,f.pa.portfolioId,{enabled:false,agreement:false},p.securityVersion);
  const beforeAudit=f.db.inspect('auditEvents').entries.length,afterFirst=await f.portfolio();assert.ok(afterFirst);
  await assert.rejects(f.gilden.configure(f.a,f.pa.portfolioId,{enabled:true,agreement:true},p.securityVersion));
  assert.equal((await f.portfolio())?.securityVersion,afterFirst.securityVersion);
  assert.equal(f.db.inspect('auditEvents').entries.length,beforeAudit);
});
test('16.4 mandatory audit failure rolls back enabling/disable and preserves prior generation',async()=>{
  const f=await setup();await f.approve();await f.publish();
  const p=await f.portfolio();assert.ok(p);f.db.inspect('auditEvents').failNextInsert=true;
  await assert.rejects(f.enable());
  const after=await f.portfolio();assert.ok(after);assert.equal(after.aiAccess.enabled,false);
  assert.equal(after.securityVersion,p.securityVersion);assert.equal(f.db.inspect('aiContexts').entries.length,0);
});
test('16.3 a new publish does not use the old release AI knowledge while rebuild awaits exact snapshot',async()=>{
  const f=await setup();await f.approve();await f.publish();await f.enable();
  const old=await f.portfolio();assert.ok(old);
  const oldRelease=await f.db.collection<ReleaseRecord>('releases').findOne({releaseId:old.activeReleaseId});assert.ok(oldRelease);
  // Edit a public field but preserve section approval. The publish path compiles the new sources.
  const draft=await f.draft();assert.ok(draft);
  await f.db.collection<DraftRecord>('drafts').updateOne({portfolioId:f.pa.portfolioId,revision:draft.revision},
    {$set:{profile:{...draft.profile,introduction:'A distinctly updated synthetic profile with new approved architectural facts.'},
      revision:draft.revision+1,updatedAt:NOW.toISOString()}});
  const updated=await f.publish();assert.notEqual(updated.releaseId,oldRelease.releaseId);
  const active=await f.db.collection<ReleaseRecord>('releases').findOne({releaseId:updated.releaseId});assert.ok(active);
  const verified=await f.reader.getVerifiedCurrentApproved({portfolioId:f.pa.portfolioId,hostResolutionVerified:true},active);
  assert.equal(verified?.releaseId,active.releaseId);
  assert.equal(verified?.sources.some(s=>s.approvedText.includes('distinctly updated')),true);
  assert.equal(await f.reader.getVerifiedCurrentApproved({portfolioId:f.pa.portfolioId,hostResolutionVerified:true},oldRelease),null);
});
test('16.3 stale or tampered AI context checksum is denied despite a valid release pointer',async()=>{
  const f=await setup();await f.approve();await f.publish();await f.enable();const p=await f.portfolio();assert.ok(p);
  const active=await f.db.collection<ReleaseRecord>('releases').findOne({releaseId:p.activeReleaseId});assert.ok(active);
  await f.db.collection('aiContexts').updateOne({portfolioId:f.pa.portfolioId},{$set:{contentHash:'f'.repeat(64)}});
  assert.equal(await f.reader.getVerifiedCurrentApproved({portfolioId:f.pa.portfolioId,hostResolutionVerified:true},active),null);
});
test('16.3 rebuild stays unavailable if current context record has been tampered (does not overwrite silently)',async()=>{
  const f=await setup();await f.approve();await f.publish();await f.enable();
  await f.db.collection('aiContexts').updateOne({portfolioId:f.pa.portfolioId},{$set:{contentHash:'f'.repeat(64)}});
  const x=await f.gilden.rebuild(f.a,f.pa.portfolioId);
  assert.equal(x.status,'unavailable');assert.equal(f.db.inspect('aiContexts').entries.length,1);
});
test('16.4 transaction failure denies owner AI mutation without persisting',async()=>{
  const f=await setup();await f.approve();await f.publish();const p=await f.portfolio();assert.ok(p);
  f.tx.unavailable=true;await assert.rejects(f.enable());
  const after=await f.portfolio();assert.ok(after);
  assert.equal(after.securityVersion,p.securityVersion);assert.equal(after.aiAccess.enabled,false);
});
test('16.4 canonical revoke endpoint contract removes one FAQ while leaving the eligible Hero available',async()=>{
  const f=await setup();await f.approve([{id:'faqalpha',question:'What is listed?',answer:'A synthetic public system.',approved:true}]);
  await f.publish();await f.enable();
  const before=await f.status();
  const revoked=await f.gilden.revoke(f.a,f.pa.portfolioId,{expectedPolicyVersion:before.approvalPolicyVersion,
    disableAssistant:false,denySourceIds:['faq:faqalpha'],denyFieldIds:[]});
  assert.equal(revoked.enabled,true);assert.equal(revoked.revokedSourceCount,1);
  assert.equal(revoked.approvalPolicyVersion,before.approvalPolicyVersion+1);
  const p=await f.portfolio();assert.ok(p);
  const release=await f.db.collection<ReleaseRecord>('releases').findOne({releaseId:p.activeReleaseId});assert.ok(release);
  const ready=await f.reader.getVerifiedCurrentApproved({portfolioId:f.pa.portfolioId,hostResolutionVerified:true},release);
  assert.ok(ready);assert.ok(!ready.sources.some(s=>s.sourceId==='faq:faqalpha'));
});
test('16.4 revoking mandatory introductory knowledge fails closed by disabling Gilden',async()=>{
  const f=await setup();await f.approve();await f.publish();await f.enable();const before=await f.status();
  const done=await f.gilden.revoke(f.a,f.pa.portfolioId,{expectedPolicyVersion:before.approvalPolicyVersion,
    disableAssistant:false,denySourceIds:['hero:introduction'],denyFieldIds:[]});
  assert.equal(done.enabled,false);assert.equal(done.contextStatus,'invalidated');
  assert.equal((await f.portfolio())?.aiAccess.deniedSourceIds.includes('hero:introduction'),true);
});
test('16.4 revoke rejects unknown, guessed, duplicate, and stale source IDs with no policy side effect',async()=>{
  const f=await setup();await f.approve();await f.publish();await f.enable();const before=await f.status();
  for(const command of [
    {expectedPolicyVersion:before.approvalPolicyVersion,disableAssistant:false,denySourceIds:['guess:private-field']},
    {expectedPolicyVersion:before.approvalPolicyVersion,disableAssistant:false,denyFieldIds:['private_contact']},
    {expectedPolicyVersion:before.approvalPolicyVersion,disableAssistant:false,denySourceIds:['hero:introduction','hero:introduction']},
    {expectedPolicyVersion:before.approvalPolicyVersion-1,disableAssistant:true},
  ])await assert.rejects(f.gilden.revoke(f.a,f.pa.portfolioId,command));
  assert.equal((await f.portfolio())?.aiAccess.revocationVersion,before.approvalPolicyVersion);
});
test('16.4 revoke denies foreign owner and does not mutate another portfolio',async()=>{
  const f=await setup();await f.approve();await f.publish();await f.enable();const before=await f.status();
  await assert.rejects(f.gilden.revoke(f.b,f.pa.portfolioId,{expectedPolicyVersion:before.approvalPolicyVersion,
    disableAssistant:true,denyFieldIds:[],denySourceIds:[]}));
  assert.equal((await f.portfolio())?.aiAccess.enabled,true);
});
test('16.1 canonical policy-version adapter rejects stale approval policy rather than guessing securityVersion',async()=>{
  const f=await setup();await f.approve();await f.publish();const initial=await f.status();
  await f.gilden.configureByPolicyVersion(f.a,f.pa.portfolioId,{enabled:true,agreement:true},initial.approvalPolicyVersion);
  await assert.rejects(f.gilden.configureByPolicyVersion(f.a,f.pa.portfolioId,{enabled:false,agreement:false},initial.approvalPolicyVersion),
    denied('CONFLICT'));
});
