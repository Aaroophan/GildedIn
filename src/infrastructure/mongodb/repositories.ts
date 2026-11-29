/** MongoDB-backed tenant repositories. All queries are constructed server-side with fixed names and
 * predicates; never pass through client Mongo filters, projections, operators or owner identifiers.
 */
import {parseSelectedArticles} from '../../domain/integrations/feed.ts';
import {createHash} from 'node:crypto';
import type {AccountId,PortfolioId,ReleaseId,MediaId,OperationId} from '../../shared/domain/identifiers.ts';
import type {AuthenticatedActor} from '../../domain/identity/contracts.ts';
import {parsePortfolioId,parseReleaseId,parseOperationId} from '../../shared/domain/identifiers.ts';
import {canonicalJson,PRODUCT_LIMITS} from '../../shared/domain/limits.ts';
import {parsePublicRoute} from '../../domain/tenancy/routing.ts';
import {assertSafeJsonValue,parseUtcTimestamp} from '../../shared/domain/validation.ts';
import type {VerifiedActor,VerifiedPublicPortfolio,PublicReadDecision,SaveDraftResult,ActivateResult,
  TenantRepositories,PublicReleaseReader,PublicationRepository,PrivacyRepositories} from '../../domain/persistence/ports.ts';
import type {PortfolioRecord,DraftRecord,ReleaseRecord,MediaRecord,PublishOperationRecord,
  ModerationPolicyRecord,ContactMessageRecord,AnalyticsDailyRecord,AIContextRecord} from '../../domain/persistence/models.ts';
import {isMongoDuplicateKey,PersistenceConflict,PersistenceUnavailable} from './driver.ts';
import type {MongoDatabase} from './driver.ts';
import {parsePortfolioRecord,parseDraftRecord,parseReleaseRecord,parseMediaRecord,
  parsePublishOperationRecord,parseModerationPolicyRecord,parseContactRecord,parseAnalyticsRecord} from './validation.ts';

function verified(actor:VerifiedActor):AccountId {
  if(!actor || actor.sessionVerified!==true || !Number.isSafeInteger(actor.securityVersion) || actor.securityVersion<0 ||
     typeof actor.accountId!=='string') throw new PersistenceUnavailable();
  return actor.accountId;
}
function checkedId(id:PortfolioId):PortfolioId {return parsePortfolioId(id);}
function sha256(data:string):string{return createHash('sha256').update(data).digest('hex');}
const activeOwnerStatuses=['onboarding','active','owner_disabled'] as const;
/** One server-private dependency may pass an actual official MongoDB driver `db` into these adapters. */
export class MongoTenantRepository implements TenantRepositories {
  private readonly db:MongoDatabase;
  private readonly now:()=>Date;
  constructor(db:MongoDatabase,now:()=>Date=()=>new Date()){this.db=db;this.now=now;}
  async getOwnedPortfolio(actor:VerifiedActor,id:PortfolioId):Promise<PortfolioRecord|null>{
    const ownerAccountId=verified(actor);
    const raw=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:checkedId(id),ownerAccountId,
      status:{$in:[...activeOwnerStatuses]}});
    return raw?parsePortfolioRecord(raw):null;
  }
  async getOwnedDraft(actor:VerifiedActor,id:PortfolioId):Promise<DraftRecord|null>{
    if(!await this.getOwnedPortfolio(actor,id))return null;
    const raw=await this.db.collection<DraftRecord>('drafts').findOne({portfolioId:checkedId(id)});
    return raw?parseDraftRecord(raw):null;
  }
  async compareAndSave(actor:VerifiedActor,id:PortfolioId,expectedRevision:number,
    clientMutationId:string,snapshot:Omit<DraftRecord,'revision'|'draftMutationId'|'draftMutationFingerprint'|'updatedAt'|'updatedBy'>):Promise<SaveDraftResult>{
    const owner=verified(actor);
    if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||
      !/^[a-zA-Z0-9_-]{8,96}$/.test(clientMutationId))throw new PersistenceConflict();
    if(!await this.getOwnedPortfolio(actor,id))return {kind:'not_found'};
    if(snapshot.portfolioId!==id||snapshot.schemaVersion!==1)throw new PersistenceConflict();
    // Exact allowlist: no active pointer or control/role mutation can enter through a draft update.
    const required=new Set(['portfolioId','schemaVersion','rendererVersion','profile','sections','collectionDefinitions',
      'contentCollections','nodes','theme','navigation','seo','aiApprovals','mediaRefs','createdAt']);
    if(Object.keys(snapshot).length!==required.size || Object.keys(snapshot).some(k=>!required.has(k)))throw new PersistenceConflict();
    const content=canonicalJson(snapshot);
    if(Buffer.byteLength(content,'utf8')>512*1024)throw new PersistenceConflict();
    const fingerprint=sha256(content);
    const previousMutation=await this.db.collection<DraftRecord>('drafts').findOne({portfolioId:id,draftMutationId:clientMutationId});
    if(previousMutation){
      const previous=parseDraftRecord(previousMutation);
      if(previous.draftMutationFingerprint!==fingerprint)throw new PersistenceConflict();
      return {kind:'replayed',draft:previous};
    }
    const next:DraftRecord={...snapshot,revision:expectedRevision+1,
      draftMutationId:clientMutationId,draftMutationFingerprint:fingerprint,
      updatedAt:this.now().toISOString(),updatedBy:owner};
    parseDraftRecord(next);
    const raw=await this.db.collection<DraftRecord>('drafts').findOneAndUpdate({portfolioId:id,revision:expectedRevision},
      {$set:{...next}}, {returnDocument:'after'});
    if(raw)return {kind:'saved',draft:parseDraftRecord(raw)};
    const current=await this.db.collection<DraftRecord>('drafts').findOne({portfolioId:id});
    if(!current)return {kind:'not_found'};
    const stored=parseDraftRecord(current);
    if(stored.draftMutationId===clientMutationId){
      if(stored.draftMutationFingerprint!==fingerprint)throw new PersistenceConflict();
      return {kind:'replayed',draft:stored};
    }
    return {kind:'conflict'};
  }
  async listOwnedMedia(actor:VerifiedActor,id:PortfolioId,limit=30):Promise<MediaRecord[]>{
    if(!Number.isInteger(limit)||limit<1||limit>30)throw new PersistenceConflict();
    const owner=verified(actor);
    if(!await this.getOwnedPortfolio(actor,id))return [];
    const raw=await this.db.collection<MediaRecord>('mediaAssets').find({portfolioId:id,
      uploadedByAccountId:owner},{projection:{_id:0,stagingKey:0,verifiedOriginalKey:0}})
      .sort({createdAt:-1,mediaId:1}).limit(limit).toArray();
    // Projection intentionally excludes private keys; internal parser expects missing fields permitted.
    return raw.map(parseMediaRecord);
  }
  async getOwnedRelease(actor:VerifiedActor,id:PortfolioId,releaseId:ReleaseId):Promise<ReleaseRecord|null>{
    verified(actor);if(!await this.getOwnedPortfolio(actor,id))return null;
    const raw=await this.db.collection<ReleaseRecord>('releases').findOne({portfolioId:id,releaseId:parseReleaseId(releaseId)});
    return raw?parseReleaseRecord(raw):null;
  }
  /** Retired pre-Issue-5 mutation port. An unaudited policy CAS is unsafe even if
   * its caller scoped the actor correctly: an admin moderation change can race it.
   * All policy changes MUST go through MongoTenancyRepository.changePolicy with a
   * live session, single Mongo transaction, mandatory audit event and moderation check.
   */
  async comparePolicy(actor:VerifiedActor,id:PortfolioId,expectedSecurityVersion:number,
    change:Pick<PortfolioRecord,'visibility'|'status'>):Promise<PortfolioRecord|null>{
    const owner=verified(actor);
    if(!['active','owner_disabled'].includes(change.status)||!['public','unlisted'].includes(change.visibility)||
      !Number.isSafeInteger(expectedSecurityVersion)||expectedSecurityVersion<0)throw new PersistenceConflict();
    const owned=await this.db.collection<PortfolioRecord>('portfolios').findOne({
      portfolioId:checkedId(id),ownerAccountId:owner});
    if(!owned)return null; // Do not disclose another tenant's existence.
    throw new PersistenceUnavailable(); // Fail closed: this port cannot supply audit transaction guarantees.
  }

}

export class MongoPublicReleaseReader implements PublicReleaseReader {
  private readonly db:MongoDatabase;
  private readonly now:()=>Date;
  constructor(db:MongoDatabase,now:()=>Date=()=>new Date()){this.db=db;this.now=now;}
  async getCurrentPublicRelease(identity:VerifiedPublicPortfolio):Promise<PublicReadDecision>{
    if(identity?.hostResolutionVerified!==true)return {kind:'denied',reason:'policy_unavailable'};
    try{
      const id=checkedId(identity.portfolioId);
      const controlRaw=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:id});
      if(!controlRaw)return {kind:'denied',reason:'missing'};
      const p=parsePortfolioRecord(controlRaw);
      if(p.status!=='active'||!p.activeReleaseId)return {kind:'denied',reason:'no_active_release'};
      // Must consult current moderation. Failure is denial, not an excuse to use cached content.
      const restrictions=await this.db.collection<ModerationPolicyRecord>('moderationPolicies')
        .find({portfolioId:id,active:true},{projection:{_id:0}}).sort({issuedAt:-1}).limit(101).toArray();
      if(restrictions.length>100)return {kind:'denied',reason:'policy_unavailable'};
      const suppressedContentIds=new Set<string>(),suppressedRoutes=new Set<string>(),suppressedMediaIds=new Set<string>();
      for(const raw of restrictions){
        const m=parseModerationPolicyRecord(raw);
        if(m.expiresAt&&m.expiresAt<=this.now())continue;
        if(m.effect==='deny_ai')continue;
        if(!['deny_public','quarantine','suspend'].includes(m.effect))continue;
        if(m.scope==='portfolio')return {kind:'denied',reason:'suppressed'};
        if(!m.targetId)return {kind:'denied',reason:'policy_unavailable'};
        if(m.scope==='content_item')suppressedContentIds.add(m.targetId);
        else if(m.scope==='route'){
          if(!parsePublicRoute(m.targetId))return {kind:'denied',reason:'policy_unavailable'};
          suppressedRoutes.add(m.targetId);
        } else if(m.scope==='media')suppressedMediaIds.add(m.targetId);
        else return {kind:'denied',reason:'policy_unavailable'};
      }
      const release=await this.db.collection<ReleaseRecord>('releases').findOne({portfolioId:id,releaseId:p.activeReleaseId});
      if(!release)return {kind:'denied',reason:'unsupported_release'};
      const ready=parseReleaseRecord(release);
      // An unresolved content-targeted moderation record is ambiguous. Deny instead
      // of silently ignoring a sanction for a prior/malformed release representation.
      if(suppressedContentIds.size){
        const contents=ready.payload.contentCollections;
        const ids=new Set<string>();
        if(!Array.isArray(contents))return {kind:'denied',reason:'policy_unavailable'};
        for(const c of contents)if(c&&typeof c==='object'&&Array.isArray(c.items))
          for(const item of c.items)if(item&&typeof item.contentId==='string')ids.add(item.contentId);
        // Issue 15: reviewed Blog article IDs also belong to this immutable release.
        // Keep the unresolved-target fail-closed rule; do not authorize arbitrary
        // moderation identifiers merely because an external feed exists.
        const sections=ready.payload.sections;
        if(Array.isArray(sections)&&sections.some(s=>s&&typeof s==='object'&&
          s.type==='blog'&&s.visible===true)){
          const articles=parseSelectedArticles(ready.payload.externalArticles??[]);
          for(const article of articles)if(article.visible)ids.add(article.contentId);
        }
        for(const id of suppressedContentIds)if(!ids.has(id))return {kind:'denied',reason:'policy_unavailable'};
      }
      return {kind:'allowed',portfolioId:id,activeReleaseId:p.activeReleaseId,
        release:ready,securityVersion:p.securityVersion,visibility:p.visibility,
        suppressedContentIds:[...suppressedContentIds],suppressedRoutes:[...suppressedRoutes],
        suppressedMediaIds:[...suppressedMediaIds]};
    }catch{return {kind:'denied',reason:'policy_unavailable'};}
  }
}

export class MongoPublicationRepository implements PublicationRepository {
  private readonly db:MongoDatabase;
  private readonly now:()=>Date;
  constructor(db:MongoDatabase,now:()=>Date=()=>new Date()){this.db=db;this.now=now;}
  private async owned(actor:VerifiedActor,id:PortfolioId):Promise<PortfolioRecord|null>{
    return new MongoTenantRepository(this.db,this.now).getOwnedPortfolio(actor,id);
  }
  async createOperation(actor:VerifiedActor,source:PublishOperationRecord):Promise<{kind:'created'|'existing';operation:PublishOperationRecord}>{
    const owner=verified(actor);const row=parsePublishOperationRecord(source);
    if(row.ownerAccountId!==owner||!await this.owned(actor,row.portfolioId))throw new PersistenceConflict();
    const coll=this.db.collection<PublishOperationRecord>('publishOperations');
    try{await coll.insertOne(row);return {kind:'created',operation:row};}catch(e){if(!isMongoDuplicateKey(e))throw e;}
    const existing=await coll.findOne({portfolioId:row.portfolioId,idempotencyKeyHash:row.idempotencyKeyHash,ownerAccountId:owner});
    if(!existing)throw new PersistenceConflict();
    const same=parsePublishOperationRecord(existing);
    if(same.requestFingerprint!==row.requestFingerprint||same.draftRevision!==row.draftRevision)
      throw new PersistenceConflict();
    return {kind:'existing',operation:same};
  }
  async getOperation(actor:VerifiedActor,id:PortfolioId,keyHash:string):Promise<PublishOperationRecord|null>{
    const owner=verified(actor);
    if(!/^[a-f0-9]{64}$/.test(keyHash)||!await this.owned(actor,id))return null;
    const raw=await this.db.collection<PublishOperationRecord>('publishOperations').findOne({
      portfolioId:id,ownerAccountId:owner,idempotencyKeyHash:keyHash});
    return raw?parsePublishOperationRecord(raw):null;
  }
  /** Status/read/leases are private and require a server-verified actor; the web adapter also
   * checks the current authenticated session before calling any of these methods. */
  async byId(actor:VerifiedActor,id:PortfolioId,operationId:OperationId):Promise<PublishOperationRecord|null>{
    const owner=verified(actor);parseOperationId(operationId);
    if(!await this.owned(actor,id))return null;
    const row=await this.db.collection<PublishOperationRecord>('publishOperations').findOne({
      portfolioId:id,ownerAccountId:owner,operationId});
    return row?parsePublishOperationRecord(row):null;
  }
  /** Conditional, expiring, monotonically fenced lease: two serverless instances cannot both own
   * an active attempt. A stale owner cannot advance a stage or activate its release. */
  async claim(actor:VerifiedActor,id:PortfolioId,operationId:OperationId,ownerTag:string):Promise<
    {kind:'claimed';operation:PublishOperationRecord}|{kind:'busy'|'closed'|'missing';operation?:PublishOperationRecord}>{
    if(!/^[a-zA-Z0-9_-]{8,80}$/.test(ownerTag))throw new PersistenceConflict();
    const old=await this.byId(actor,id,operationId);
    if(!old)return {kind:'missing'};
    if(['completed','failed_terminal','activated','propagation_pending'].includes(old.stage))
      return {kind:'closed',operation:old};
    if(old.lease&&Date.parse(old.lease.until)>this.now().getTime())return {kind:'busy',operation:old};
    const until=new Date(this.now().getTime()+30000).toISOString();
    const updated=await this.db.collection<PublishOperationRecord>('publishOperations').findOneAndUpdate({
      operationId,portfolioId:id,ownerAccountId:actor.accountId,stage:old.stage,attemptCount:old.attemptCount},
      {$set:{stage:'validating',lease:{owner:ownerTag,until,fencingToken:old.attemptCount+1},
        updatedAt:this.now().toISOString()},$inc:{attemptCount:1}}, {returnDocument:'after'});
    return updated?{kind:'claimed',operation:parsePublishOperationRecord(updated)}:
      {kind:'busy',operation:await this.byId(actor,id,operationId)??old};
  }
  async advance(actor:VerifiedActor,id:PortfolioId,operationId:OperationId,
    ownerTag:string,token:number,stage:PublishOperationRecord['stage'],details:Partial<Pick<PublishOperationRecord,
    'errorCode'|'preparedReleaseId'|'activatedReleaseId'|'finishedAt'>>={}):Promise<PublishOperationRecord>{
    verified(actor);
    const releaseStage = ['failed_retryable','failed_terminal','propagation_pending','completed'].includes(stage);
    const updated=await this.db.collection<PublishOperationRecord>('publishOperations').findOneAndUpdate({
      operationId,portfolioId:id,ownerAccountId:actor.accountId,'lease.owner':ownerTag,
      'lease.fencingToken':token},
      {$set:{stage,updatedAt:this.now().toISOString(),...details,
        ...(releaseStage?{lease:{owner:ownerTag,until:this.now().toISOString(),fencingToken:token}}:{})}},
      {returnDocument:'after'});
    if(!updated)throw new PersistenceConflict();
    return parsePublishOperationRecord(updated);
  }
  /** After pointer success status updates are journal repair, not a second publication. */
  async repairActivated(actor:VerifiedActor,id:PortfolioId,operationId:OperationId,releaseId:ReleaseId):Promise<PublishOperationRecord|null>{
    const p=await this.owned(actor,id);if(!p||p.activeReleaseId!==releaseId||p.lastActivatedOperationId!==operationId)return null;
    const row=await this.byId(actor,id,operationId);
    if(!row)return null;
    if(row.stage==='completed'||row.stage==='propagation_pending')return row;
    const changed=await this.db.collection<PublishOperationRecord>('publishOperations').findOneAndUpdate({
      operationId,portfolioId:id,ownerAccountId:actor.accountId},
      {$set:{stage:'propagation_pending',activatedReleaseId:releaseId,updatedAt:this.now().toISOString()}},
      {returnDocument:'after'});
    return changed?parsePublishOperationRecord(changed):null;
  }
  async successfulReleases(actor:VerifiedActor,id:PortfolioId,limit=3):Promise<ReleaseRecord[]>{
    const p=await this.owned(actor,id);if(!p)return [];
    if(!Number.isSafeInteger(limit)||limit<1||limit>3)throw new PersistenceConflict();
    const rows=await this.db.collection<ReleaseRecord>('releases').find({portfolioId:id,
      sequence:{$lte:p.publishSequence}}).sort({sequence:-1}).limit(limit).toArray();
    return rows.map(parseReleaseRecord);
  }
  async release(actor:VerifiedActor,id:PortfolioId,releaseId:ReleaseId):Promise<ReleaseRecord|null>{
    parseReleaseId(releaseId);
    if(!(await this.successfulReleases(actor,id)).some(r=>r.releaseId===releaseId))return null;
    const row=await this.db.collection<ReleaseRecord>('releases').findOne({portfolioId:id,releaseId});
    return row?parseReleaseRecord(row):null;
  }
  /** Idempotent, conservative cleanup. No prepared record is counted as retained success;
   * never prune while an operation or restore may still refer to the record. */
  async prune(actor:VerifiedActor,id:PortfolioId,transactions:{execute<T>(fn:(session:unknown)=>Promise<T>):Promise<T>}):Promise<number>{
    verified(actor);
    return transactions.execute(async(session)=>{
      const p=await this.owned(actor,id);if(!p||!p.activeReleaseId)return 0;
      const all=await this.db.collection<ReleaseRecord>('releases').find({portfolioId:id,
        sequence:{$lte:p.publishSequence}}).sort({sequence:-1}).limit(100).toArray();
      const confirmed=all.map(parseReleaseRecord);
      const retained=confirmed.slice(0,PRODUCT_LIMITS.publishedReleasesRetained);
      if(!retained.some(r=>r.releaseId===p.activeReleaseId))throw new PersistenceUnavailable();
      const activeOps=await this.db.collection<PublishOperationRecord>('publishOperations').find({portfolioId:id,
        stage:{$in:['received','validating','preparing','prepared','activating','failed_retryable']}})
        .sort({updatedAt:-1}).limit(101).toArray();
      if(activeOps.length>100||activeOps.length)return 0;
      // Serialize with restore: both write the same portfolio maintenance fence in a transaction.
      const lock=await this.db.collection<PortfolioRecord>('portfolios').findOneAndUpdate({
        portfolioId:id,ownerAccountId:actor.accountId,publishSequence:p.publishSequence,
        activeReleaseId:p.activeReleaseId,releaseMaintenanceVersion:p.releaseMaintenanceVersion??0},
        {$inc:{releaseMaintenanceVersion:1}}, {session,returnDocument:'after'});
      // Compatibility: older records did not have the optional maintenance field.
      if(!lock){const legacy=await this.db.collection<PortfolioRecord>('portfolios').findOneAndUpdate({
        portfolioId:id,ownerAccountId:actor.accountId,publishSequence:p.publishSequence,
        activeReleaseId:p.activeReleaseId,releaseMaintenanceVersion:{$exists:false}},
        {$set:{releaseMaintenanceVersion:1}}, {session,returnDocument:'after'});
        if(!legacy)throw new PersistenceConflict();}
      let deleted=0;
      for(const release of confirmed.slice(PRODUCT_LIMITS.publishedReleasesRetained)){
        if(release.releaseId===p.activeReleaseId)throw new PersistenceUnavailable();
        const result=await this.db.collection<ReleaseRecord>('releases').deleteOne({portfolioId:id,
          releaseId:release.releaseId,sequence:release.sequence}, {session});deleted+=result.deletedCount;
      }
      return deleted;
    });
  }
  /** Reclaim only failed-terminal, NEVER-activated prepared records. A failed attempt can
   * otherwise hold the unique (portfolio,sequence) slot forever. The pointer and maintenance
   * fence share one transaction, so restore/activation cannot race this cleanup. */
  async cleanupTerminalPrepared(actor:VerifiedActor,id:PortfolioId,
    transactions:{execute<T>(fn:(session:unknown)=>Promise<T>):Promise<T>}):Promise<number>{
    verified(actor);
    return transactions.execute(async(session)=>{
      const pRaw=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:id,
        ownerAccountId:actor.accountId,status:{$in:['active','onboarding']}},{session});
      if(!pRaw)return 0;
      const p=parsePortfolioRecord(pRaw);
      const failed=await this.db.collection<PublishOperationRecord>('publishOperations').find({
        portfolioId:id,ownerAccountId:actor.accountId,stage:'failed_terminal'}, {session})
        .sort({attemptedAt:-1}).limit(30).toArray();
      const disposable:ReleaseRecord[]=[];
      for(const row of failed){
        const op=parsePublishOperationRecord(row);
        if(!op.preparedReleaseId||op.preparedReleaseId===p.activeReleaseId||op.activatedReleaseId)continue;
        const prepared=await this.db.collection<ReleaseRecord>('releases').findOne({
          portfolioId:id,releaseId:op.preparedReleaseId,publicationOperationId:op.operationId},{session});
        if(prepared)disposable.push(parseReleaseRecord(prepared));
      }
      if(!disposable.length)return 0;
      const common={portfolioId:id,ownerAccountId:actor.accountId,publishSequence:p.publishSequence,
        activeReleaseId:p.activeReleaseId};
      const locked=await this.db.collection<PortfolioRecord>('portfolios').findOneAndUpdate({
        ...common,releaseMaintenanceVersion:p.releaseMaintenanceVersion??0},
        {$inc:{releaseMaintenanceVersion:1}},{session,returnDocument:'after'});
      if(!locked){const legacy=await this.db.collection<PortfolioRecord>('portfolios').findOneAndUpdate({
        ...common,releaseMaintenanceVersion:{$exists:false}},{$set:{releaseMaintenanceVersion:1}},
        {session,returnDocument:'after'});
        if(!legacy)throw new PersistenceConflict();}
      let removed=0;
      for(const row of disposable){
        // Recheck active pointer in the same transaction after locking the control record.
        if(row.releaseId===p.activeReleaseId||row.sequence>p.publishSequence+1)continue;
        const result=await this.db.collection<ReleaseRecord>('releases').deleteOne({portfolioId:id,
          releaseId:row.releaseId,publicationOperationId:row.publicationOperationId,
          sequence:row.sequence},{session});
        removed+=result.deletedCount;
      }
      return removed;
    });
  }
  async insertPrepared(actor:VerifiedActor,release:ReleaseRecord):Promise<{kind:'created'|'existing'|'conflict';release?:ReleaseRecord}>{
    verified(actor);const safe=parseReleaseRecord(release);
    const portfolio=await this.owned(actor,safe.portfolioId);
    if(!portfolio||!['active','onboarding'].includes(portfolio.status)||safe.sequence!==portfolio.publishSequence+1)
      return {kind:'conflict'};
    const operation=await this.db.collection<PublishOperationRecord>('publishOperations').findOne({
      portfolioId:safe.portfolioId,ownerAccountId:actor.accountId,operationId:safe.publicationOperationId,
      stage:{$in:['received','validating','preparing','prepared','activating']}});
    if(!operation)return {kind:'conflict'};
    const parsed=parsePublishOperationRecord(operation);
    if(parsed.draftRevision!==safe.createdFromDraftRevision||
       parsed.expectedPreviousReleaseId!==portfolio.activeReleaseId)return {kind:'conflict'};
    try{await this.db.collection<ReleaseRecord>('releases').insertOne(safe);
      await this.db.collection<PublishOperationRecord>('publishOperations').updateOne({
        operationId:safe.publicationOperationId,portfolioId:safe.portfolioId,ownerAccountId:actor.accountId},
        {$set:{stage:'prepared',preparedReleaseId:safe.releaseId,updatedAt:this.now().toISOString()}});
      return {kind:'created',release:safe};}
    catch(e){if(!isMongoDuplicateKey(e))throw e;}
    const existing=await this.db.collection<ReleaseRecord>('releases').findOne({
      portfolioId:safe.portfolioId,releaseId:safe.releaseId});
    if(existing){const parsedRelease=parseReleaseRecord(existing);
      if(parsedRelease.publicationOperationId===safe.publicationOperationId&&parsedRelease.contentHash===safe.contentHash){
        await this.db.collection<PublishOperationRecord>('publishOperations').updateOne({
          operationId:safe.publicationOperationId,portfolioId:safe.portfolioId,ownerAccountId:actor.accountId},
          {$set:{stage:'prepared',preparedReleaseId:safe.releaseId,updatedAt:this.now().toISOString()}});
        return {kind:'existing',release:parsedRelease};
      }}
    return {kind:'conflict'}; // Prepared sequence occupied by another op: conservative blocking, never leak.
  }
  async activate(actor:VerifiedActor,p:{portfolioId:PortfolioId;operationId:OperationId;releaseId:ReleaseId;
    expectedActiveReleaseId:ReleaseId|null;expectedSecurityVersion:number;expectedPublishSequence:number;
    expectedDraftRevision?:number;leaseOwner?:string;fencingToken?:number;authenticatedActor?:AuthenticatedActor},session?:unknown):Promise<ActivateResult>{
    const owner=verified(actor);parseOperationId(p.operationId);parseReleaseId(p.releaseId);
    const portfolio=session?await this.db.collection<PortfolioRecord>('portfolios').findOne({
      portfolioId:p.portfolioId,ownerAccountId:owner},{session}):await this.owned(actor,p.portfolioId);
    if(!portfolio)return {kind:'not_found'};
    parsePortfolioRecord(portfolio);
    // Lost response after CAS: authoritative pointer/marker wins, never re-activate or duplicate release.
    if(portfolio.activeReleaseId===p.releaseId&&portfolio.lastActivatedOperationId===p.operationId)
      return {kind:'already_activated',portfolio};
    if(!['active','onboarding'].includes(portfolio.status)||portfolio.publishSequence!==p.expectedPublishSequence||
      portfolio.securityVersion!==p.expectedSecurityVersion||portfolio.activeReleaseId!==p.expectedActiveReleaseId)
      return {kind:'conflict'};
    const operationRaw=await this.db.collection<PublishOperationRecord>('publishOperations').findOne({
      operationId:p.operationId,portfolioId:p.portfolioId,ownerAccountId:owner},session?{session}:undefined);
    if(!operationRaw)return {kind:'not_ready'};
    const operation=parsePublishOperationRecord(operationRaw);
    if(!['prepared','activating'].includes(operation.stage)||operation.preparedReleaseId!==p.releaseId||
      operation.expectedPreviousReleaseId!==p.expectedActiveReleaseId||
      (p.leaseOwner!==undefined&&(operation.lease?.owner!==p.leaseOwner||
       operation.lease?.fencingToken!==p.fencingToken)))return {kind:'not_ready'};
    const releaseRaw=await this.db.collection<ReleaseRecord>('releases').findOne({
      portfolioId:p.portfolioId,releaseId:p.releaseId,publicationOperationId:p.operationId,
      sequence:p.expectedPublishSequence+1},session?{session}:undefined);
    if(!releaseRaw)return {kind:'not_ready'};
    const validRelease=parseReleaseRecord(releaseRaw); // reject invalid hash/unsupported serializer/version
    // The draft/media write fences, pointer write, and audit insert share ONE official transaction.
    // A concurrent autosave or privacy erase now creates a Mongo write conflict instead of a
    // TOCTOU window between revision/media validation and publication activation.
    if(session){
      if(p.expectedDraftRevision===undefined||!p.authenticatedActor||
        p.authenticatedActor.accountId!==actor.accountId||
        !Number.isSafeInteger(p.expectedDraftRevision)||p.expectedDraftRevision!==validRelease.createdFromDraftRevision)
        return {kind:'not_ready'};
      const auth=p.authenticatedActor,now=this.now();
      const account=await this.db.collection<import('../../domain/persistence/models.ts').AccountRecord>('accounts').findOne({
        accountId:auth.accountId,securityVersion:auth.securityVersion,status:'active'},{session});
      const activeSession=await this.db.collection<import('../../domain/persistence/models.ts').SessionRecord>('sessions').findOne({
        sessionId:auth.sessionId,sessionLookupId:auth.sessionLookupId,accountId:auth.accountId,
        securityVersion:auth.securityVersion,revokedAt:{$exists:false},expiresAt:{$gt:now},
        idleExpiresAt:{$gt:now},absoluteExpiresAt:{$gt:now}},{session});
      if(!account||!activeSession)return {kind:'conflict'};
      const draft=await this.db.collection<DraftRecord>('drafts').findOne({portfolioId:p.portfolioId,
        revision:p.expectedDraftRevision},{session});
      if(!draft)return {kind:'conflict'};
      parseDraftRecord(draft);
      const touched=await this.db.collection<DraftRecord>('drafts').updateOne({portfolioId:p.portfolioId,
        revision:p.expectedDraftRevision},{$inc:{publicationFence:1}},{session});
      if(touched.matchedCount!==1)throw new PersistenceConflict();
      for(const mediaId of validRelease.mediaRefs){
        const row=await this.db.collection<MediaRecord>('mediaAssets').findOne({portfolioId:p.portfolioId,
          mediaId,uploadedByAccountId:owner,state:'ready_public',privacyErasedAt:{$exists:false}},{session});
        if(!row||parseMediaRecord(row).state!=='ready_public')return {kind:'conflict'};
        const touchedMedia=await this.db.collection<MediaRecord>('mediaAssets').updateOne({portfolioId:p.portfolioId,
          mediaId,uploadedByAccountId:owner,state:'ready_public',privacyErasedAt:{$exists:false}},
          {$inc:{publicationFence:1}},{session});
        if(touchedMedia.matchedCount!==1)throw new PersistenceConflict();
      }
    }
    try{
      const moderations=await this.db.collection<ModerationPolicyRecord>('moderationPolicies').find({
        portfolioId:p.portfolioId,active:true},session?{session}:undefined).sort({issuedAt:-1}).limit(101).toArray();
      if(moderations.length>100)return {kind:'unavailable'};
      for(const m of moderations){const policy=parseModerationPolicyRecord(m);
        if(!policy.expiresAt||policy.expiresAt>this.now())return {kind:'conflict'};}
    }catch{return {kind:'unavailable'};}
    const raw=await this.db.collection<PortfolioRecord>('portfolios').findOneAndUpdate({
      portfolioId:p.portfolioId,ownerAccountId:owner,status:portfolio.status,
      activeReleaseId:p.expectedActiveReleaseId,securityVersion:p.expectedSecurityVersion,
      publishSequence:p.expectedPublishSequence},
      {$set:{activeReleaseId:p.releaseId,lastActivatedOperationId:p.operationId,status:'active',updatedAt:this.now().toISOString()},
       $inc:{publishSequence:1}}, {...(session?{session}:{}),returnDocument:'after'});
    if(!raw){const current=await this.owned(actor,p.portfolioId);
      if(current?.activeReleaseId===p.releaseId&&current.lastActivatedOperationId===p.operationId)
        return {kind:'already_activated',portfolio:current};
      return {kind:'conflict'};}
    // Stale AI knowledge is invalidated in the SAME transaction as the pointer. AI generation
    // is optional and not enabled here; no old ready context may remain eligible for a new
    // active release. The future Issue 16 reader still rechecks active release and approval.
    if(session){
      const old=await this.db.collection<AIContextRecord>('aiContexts').find({portfolioId:p.portfolioId,
        status:'ready'},{session}).sort({createdAt:-1}).limit(101).toArray();
      if(old.length>100)throw new PersistenceUnavailable();
      for(const context of old){
        if(context.releaseId===p.releaseId)continue;
        const changed=await this.db.collection<AIContextRecord>('aiContexts').updateOne({
          portfolioId:p.portfolioId,contextId:context.contextId,releaseId:context.releaseId,status:'ready'},
          {$set:{status:'invalidated'}},{session});
        if(changed.matchedCount!==1)throw new PersistenceConflict();
      }
    }
    // Operation status update is a recoverable journal side effect. NEVER roll back the pointer if it fails.
    try{await this.db.collection<PublishOperationRecord>('publishOperations').updateOne({
      operationId:p.operationId,portfolioId:p.portfolioId,ownerAccountId:owner},
      {$set:{stage:'activated',activatedReleaseId:p.releaseId,updatedAt:this.now().toISOString()}},
      session?{session}:undefined);}catch(e){if(session)throw e;}
    return {kind:'activated',portfolio:parsePortfolioRecord(raw)};
  }
}

export class MongoPrivacyRepository implements PrivacyRepositories {
  private readonly db:MongoDatabase;
  constructor(db:MongoDatabase){this.db=db;}
  private owner(actor:VerifiedActor,id:PortfolioId){return new MongoTenantRepository(this.db).getOwnedPortfolio(actor,id);}
  async listOwnedUnexpiredContact(actor:VerifiedActor,id:PortfolioId,now:Date,limit=20):Promise<ContactMessageRecord[]>{
    verified(actor);if(!this.safeLimit(limit,20)||!await this.owner(actor,id))return [];
    const rows=await this.db.collection<ContactMessageRecord>('contactMessages').find({
      portfolioId:id,expiresAt:{$gt:now},status:{$ne:'deleted'}})
      .sort({receivedAt:-1,messageId:1}).limit(limit).toArray();
    return rows.map(parseContactRecord).filter(r=>r.expiresAt>now);
  }
  async getOwnedUnexpiredContact(actor:VerifiedActor,id:PortfolioId,messageId:string,now:Date):Promise<ContactMessageRecord|null>{
    verified(actor);if(!await this.owner(actor,id)||!/^.{1,100}$/.test(messageId))return null;
    const row=await this.db.collection<ContactMessageRecord>('contactMessages').findOne({
      portfolioId:id,messageId,expiresAt:{$gt:now},status:{$ne:'deleted'}});
    if(!row)return null;const message=parseContactRecord(row);return message.expiresAt>now?message:null;
  }
  async readAggregate(actor:VerifiedActor,id:PortfolioId,day:string):Promise<AnalyticsDailyRecord[]>{
    verified(actor);if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!await this.owner(actor,id))return [];
    const raw=await this.db.collection<AnalyticsDailyRecord>('analyticsDaily').find({portfolioId:id,day})
      .sort({metricKey:1,targetId:1}).limit(50).toArray();
    return raw.map(parseAnalyticsRecord);
  }
  private safeLimit(n:number,max:number){if(!Number.isSafeInteger(n)||n<1||n>max)throw new PersistenceConflict();return true;}
}
