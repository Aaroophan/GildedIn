/** Owner-only publication workflow. Every durable side effect uses a fixed collection and
 * server-generated actor/operation identity. Nothing in this module serves public drafts.
 * Transactional activation requires the official Mongo transaction runner; no in-memory
 * fallback or external paid worker is selected in production. */
import {randomUUID,createHash,createHmac} from 'node:crypto';
import type {MongoDatabase} from './driver.ts';
import type {MongoTransactionRunner} from './audit.ts';
import {MongoDurableAuditStore} from './audit.ts';
import {MongoPublicationRepository,MongoTenantRepository} from './repositories.ts';
import {MongoContentRepository} from './content-repository.ts';
import {MongoGildenWorkspace} from './gilden-workspace.ts';
import {parseDraftRecord,parsePortfolioRecord,parseMediaRecord,parseReleaseRecord} from './validation.ts';
import {PersistenceConflict} from './driver.ts';
import type {AuthenticatedActor} from '../../domain/identity/contracts.ts';
import type {VerifiedActor} from '../../domain/persistence/ports.ts';
import type {PortfolioRecord,DraftRecord,ReleaseRecord,MediaRecord,PublishOperationRecord} from '../../domain/persistence/models.ts';
import type {PortfolioId,ReleaseId,OperationId,MediaId} from '../../shared/domain/identifiers.ts';
import {parsePortfolioId,parseReleaseId,parseOperationId} from '../../shared/domain/identifiers.ts';
import {canonicalJson} from '../../shared/domain/limits.ts';
import {compilePublishRelease,restorableContent} from '../../domain/publishing/compiler.ts';
import {parseSelectedArticles,parseGithubSnapshots} from '../../domain/integrations/feed.ts';
import type {PublishValidationReport} from '../../domain/publishing/compiler.ts';
import {PublicationDenied} from '../../domain/publishing/errors.ts';
import {ContentDenied} from '../../domain/content/errors.ts';
import {parseContentDraft} from '../../domain/content/model.ts';
import {COMPOSITION_COMPILER_VERSION,COMPONENT_REGISTRY_VERSION,COMPOSITION_SERIALIZER_VERSION} from '../../domain/composition/types.ts';

export interface PublishPropagationAdapter {
  /** Framework revalidation is best-effort, NOT proof all CDN edges have updated. */
  revalidate(paths:readonly string[]):Promise<{verified:boolean}>;
}
export type PublicationState='received'|'preparing'|'prepared'|'activated'|'propagation_pending'|
  'completed'|'failed_retryable'|'rejected';
export interface PublicationStatus {operationId:string;portfolioId:string;draftRevision:number;
  publicationState:PublicationState;releaseId:string|null;releaseSequence:number|null;
  activeReleaseId:string|null;publicUrl:string;statusUrl:string;retryAllowed:boolean;
  aiKnowledgeStatus:'unavailable'|'preparing'|'ready';errorCode?:string;}
export interface ReleaseSummary {releaseId:string;sequence:number;createdAt:string;
  draftRevision:number;active:boolean;mediaUnavailable:boolean;mediaCount:number;}
const validatedId=(raw:PortfolioId)=>{try{return parsePortfolioId(raw);}catch{throw new PublicationDenied('PUBLISH_NOT_FOUND');}};
const sha=(value:unknown)=>createHash('sha256').update(canonicalJson(value)).digest('hex');
const fingerprint=(revision:number)=>sha({command:'publish',draftRevision:revision});
const toVerified=(a:AuthenticatedActor):VerifiedActor=>({accountId:a.accountId,securityVersion:a.securityVersion,sessionVerified:true});
const state=(s:PublishOperationRecord['stage']):PublicationState=>
  s==='received'||s==='validating'?'received':s==='preparing'?'preparing':
  s==='prepared'||s==='activating'?'prepared':s==='activated'?'activated':
  s==='propagation_pending'?'propagation_pending':s==='completed'?'completed':
  s==='failed_terminal'?'rejected':'failed_retryable';
const retry=(s:PublishOperationRecord['stage'])=>!['failed_terminal','completed'].includes(s);
export class MongoPublicationWorkspace {
  readonly db:MongoDatabase;readonly transactions:MongoTransactionRunner;
  private readonly content:MongoContentRepository;
  private readonly repo:MongoPublicationRepository;
  private readonly audit:MongoDurableAuditStore;
  private readonly secret:string;private readonly origin:string;
  private readonly cache:PublishPropagationAdapter;
  private readonly now:()=>Date;
  constructor(db:MongoDatabase,transactions:MongoTransactionRunner|null,secret:string,origin:string,
    cache:PublishPropagationAdapter,now:()=>Date=()=>new Date()){
    if(!transactions||typeof secret!=='string'||secret.length<32||!/^https?:\/\//.test(origin))
      throw new PublicationDenied('PUBLISH_UNAVAILABLE');
    this.db=db;this.transactions=transactions;this.secret=secret;
    this.origin=origin.replace(/\/$/,'');this.cache=cache;this.now=now;
    this.content=new MongoContentRepository(db,transactions,now);
    this.repo=new MongoPublicationRepository(db,now);
    this.audit=new MongoDurableAuditStore(db,transactions);
  }
  private verified(a:AuthenticatedActor):VerifiedActor{
    if(!a||!a.accountId||!a.sessionId||!a.sessionLookupId||!Number.isSafeInteger(a.securityVersion))
      throw new PublicationDenied('PUBLISH_FORBIDDEN');return toVerified(a);
  }
  private async owned(a:AuthenticatedActor,id:PortfolioId):Promise<{draft:DraftRecord;portfolio:PortfolioRecord}>{
    this.verified(a);
    try{
      const draft=await this.content.getOwnedEditableDraft(a,id);
      const raw=await this.repoPortfolio(a,id);
      if(!raw||!['onboarding','active'].includes(raw.status))throw new PublicationDenied('PUBLISH_FORBIDDEN');
      return {draft,portfolio:raw};
    }catch(e){if(e instanceof PublicationDenied)throw e;
      if(e instanceof ContentDenied)throw new PublicationDenied(e.code==='CONTENT_NOT_FOUND'?'PUBLISH_NOT_FOUND':
        e.code==='CONTENT_NOT_AUTHORIZED'?'PUBLISH_FORBIDDEN':'PUBLISH_UNAVAILABLE');
      throw new PublicationDenied('PUBLISH_UNAVAILABLE');}
  }
  private async repoPortfolio(a:AuthenticatedActor,id:PortfolioId):Promise<PortfolioRecord|null>{
    return new MongoTenantRepository(this.db,this.now).getOwnedPortfolio(this.verified(a),id);
  }
  private async media(a:AuthenticatedActor,id:PortfolioId):Promise<MediaRecord[]>{
    const rows=await this.db.collection<MediaRecord>('mediaAssets').find({portfolioId:id,
      uploadedByAccountId:a.accountId}).sort({createdAt:-1}).limit(31).toArray();
    if(rows.length>30)throw new PublicationDenied('PUBLISH_UNAVAILABLE');
    return rows.map(parseMediaRecord);
  }
  private url(p:PortfolioRecord){return `${this.origin}/${p.slug}`;}
  private keyHash(a:AuthenticatedActor,id:PortfolioId,key:string):string{
    if(!/^[a-zA-Z0-9_-]{8,96}$|^[0-9a-f]{8}-[0-9a-f-]{27,44}$/.test(key))
      throw new PublicationDenied('PUBLISH_INVALID');
    return createHmac('sha256',this.secret).update(canonicalJson({accountId:a.accountId,
      portfolioId:id,command:'publish',idempotencyKey:key})).digest('hex');
  }
  private asStatus(op:PublishOperationRecord,p:PortfolioRecord):PublicationStatus{
    return {operationId:op.operationId,portfolioId:p.portfolioId,draftRevision:op.draftRevision,
      publicationState:state(op.stage),releaseId:op.activatedReleaseId??op.preparedReleaseId??null,
      releaseSequence:op.activatedReleaseId&&p.lastActivatedOperationId===op.operationId?p.publishSequence:null,activeReleaseId:p.activeReleaseId,
      publicUrl:this.url(p),statusUrl:`/api/v1/portfolios/${p.portfolioId}/publications/${op.operationId}`,
      retryAllowed:retry(op.stage),aiKnowledgeStatus:'unavailable',
      ...(op.errorCode?{errorCode:op.errorCode}:{})};
  }
  async preflight(a:AuthenticatedActor,rawId:PortfolioId):Promise<PublishValidationReport>{
    const id=validatedId(rawId),{draft,portfolio}=await this.owned(a,id);
    try{return this.resultReport(draft,await this.media(a,id),portfolio.slug);}
    catch(e){if(e instanceof PublicationDenied)throw e;
      throw new PublicationDenied('PUBLISH_UNAVAILABLE');}
  }
  private resultReport(draft:DraftRecord,media:MediaRecord[],slug:string):PublishValidationReport{
    const outcome=compilePublishRelease(draft,media,slug);
    return outcome.ok?outcome.prepared.report:outcome.report;
  }
  async publish(a:AuthenticatedActor,rawId:PortfolioId,revision:number,key:string):Promise<PublicationStatus>{
    const id=validatedId(rawId),actor=this.verified(a);
    if(!Number.isSafeInteger(revision)||revision<0||revision>999999999)
      throw new PublicationDenied('PUBLISH_INVALID');
    const hash=this.keyHash(a,id,key),existing=await this.repo.getOperation(actor,id,hash);
    if(existing){if(existing.requestFingerprint!==fingerprint(revision))
      throw new PublicationDenied('IDEMPOTENCY_KEY_REUSED');
      const p=await this.owned(a,id);
      return this.resume(a,id,existing,p.portfolio);
    }
    const {draft,portfolio}=await this.owned(a,id);
    // Terminal unactivated preparations never reserve a permanent sequence slot.
    await this.repo.cleanupTerminalPrepared(actor,id,this.transactions).catch(()=>undefined);
    if(draft.revision!==revision)throw new PublicationDenied('PUBLISH_REVISION_CONFLICT');
    const last=await this.db.collection<PublishOperationRecord>('publishOperations').find({portfolioId:id,
      ownerAccountId:a.accountId}).sort({attemptedAt:-1}).limit(30).toArray();
    const recent=last.filter(o=>Date.parse(o.attemptedAt)>this.now().getTime()-5*60000);
    if(recent.length>=5)throw new PublicationDenied('PUBLISH_RATE_LIMIT');
    const blocking=last.some(op=>['received','validating','preparing','prepared','activating','failed_retryable'].includes(op.stage));
    if(blocking)throw new PublicationDenied('PUBLISH_BUSY');
    const now=this.now().toISOString();
    const source:PublishOperationRecord={operationId:randomUUID() as OperationId,portfolioId:id,
      ownerAccountId:a.accountId,idempotencyKeyHash:hash,requestFingerprint:fingerprint(revision),
      draftRevision:revision,expectedPreviousReleaseId:portfolio.activeReleaseId,stage:'received',
      preparedReleaseId:randomUUID() as ReleaseId,attemptedAt:now,updatedAt:now,attemptCount:0,schemaVersion:1};
    let created;
    try{created=await this.repo.createOperation(actor,source);}catch(e){
      if(e instanceof PersistenceConflict)throw new PublicationDenied('IDEMPOTENCY_KEY_REUSED');
      throw e;
    }
    return this.resume(a,id,created.operation,portfolio);
  }
  private async resume(a:AuthenticatedActor,id:PortfolioId,source:PublishOperationRecord,
    portfolio:PortfolioRecord):Promise<PublicationStatus>{
    const actor=this.verified(a);
    const current=await this.repo.byId(actor,id,source.operationId);if(!current)throw new PublicationDenied('PUBLISH_NOT_FOUND');
    if(current.activatedReleaseId||portfolio.lastActivatedOperationId===current.operationId){
      if(portfolio.lastActivatedOperationId===current.operationId&&portfolio.activeReleaseId)
        return this.reconcile(a,id,current.operationId);
      return this.asStatus(current,portfolio);
    }
    if(current.stage==='failed_terminal')return this.asStatus(current,portfolio);
    const ownerTag=randomUUID().replace(/-/g,'');
    const claim=await this.repo.claim(actor,id,current.operationId,ownerTag);
    if(claim.kind!=='claimed')return this.asStatus(claim.operation??current,portfolio);
    const token=claim.operation.lease!.fencingToken;
    try{
      const {draft,portfolio:live}=await this.owned(a,id);
      if(draft.revision!==current.draftRevision||live.activeReleaseId!==current.expectedPreviousReleaseId||
        !['active','onboarding'].includes(live.status)){
        await this.repo.advance(actor,id,current.operationId,ownerTag,token,'failed_terminal',{errorCode:'STALE_DRAFT_OR_POINTER'});
        throw new PublicationDenied('PUBLISH_REVISION_CONFLICT');
      }
      const compiled=compilePublishRelease(draft,await this.media(a,id),live.slug);
      if(!compiled.ok){
        await this.repo.advance(actor,id,current.operationId,ownerTag,token,'failed_terminal',{errorCode:'PUBLISH_VALIDATION'});
        throw new PublicationDenied('PUBLISH_VALIDATION',compiled.report.blockers);
      }
      const already=live.activeReleaseId?await this.db.collection<ReleaseRecord>('releases').findOne({
        portfolioId:id,releaseId:live.activeReleaseId}):null;
      if(already){
        const previous=parseReleaseRecord(already);
        // Metadata and search are also immutable publication outputs. A changed
        // SEO title/indexing decision must not be rejected merely because the
        // semantic page payload has not changed.
        const unchanged=previous.contentHash===createHash('sha256').update(canonicalJson(compiled.prepared.payload)).digest('hex')&&
          canonicalJson(previous.seoArtifact)===canonicalJson(compiled.prepared.seoArtifact)&&
          canonicalJson(previous.searchArtifact)===canonicalJson(compiled.prepared.searchArtifact)&&
          canonicalJson(previous.manifest)===canonicalJson(compiled.prepared.manifest);
        if(unchanged){
          await this.repo.advance(actor,id,current.operationId,ownerTag,token,'failed_terminal',{errorCode:'NO_PUBLIC_CHANGES'});
          throw new PublicationDenied('PUBLISH_NO_CHANGE');
        }
      }
      await this.repo.advance(actor,id,current.operationId,ownerTag,token,'preparing');
      const release:ReleaseRecord=parseReleaseRecord({releaseId:current.preparedReleaseId!,
        portfolioId:id,sequence:live.publishSequence+1,publicationOperationId:current.operationId,
        createdFromDraftRevision:draft.revision,createdAt:current.attemptedAt,schemaVersion:1,
        rendererVersion:draft.rendererVersion,blockRegistryVersion:COMPONENT_REGISTRY_VERSION,
        serializerVersion:COMPOSITION_SERIALIZER_VERSION,
        contentHash:createHash('sha256').update(canonicalJson(compiled.prepared.payload)).digest('hex'),
        canonicalPayloadBytes:compiled.prepared.canonicalPayloadBytes,payload:compiled.prepared.payload,
        mediaRefs:compiled.prepared.mediaRefs,searchArtifact:compiled.prepared.searchArtifact,
        seoArtifact:compiled.prepared.seoArtifact,manifest:compiled.prepared.manifest});
      const inserted=await this.repo.insertPrepared(actor,release);
      if(inserted.kind==='conflict')throw new PublicationDenied('PUBLISH_CONFLICT');
      const before=await this.repo.byId(actor,id,current.operationId);
      if(!before||before.lease?.owner!==ownerTag||before.lease?.fencingToken!==token)
        throw new PublicationDenied('PUBLISH_BUSY');
      // Re-read authenticated session immediately before the atomic activation transaction.
      await this.content.getOwnedEditableDraft(a,id);
      const result=await this.audit.runAtomically({eventId:`evt_${randomUUID().replace(/-/g,'')}`,
        operationId:current.operationId,kind:'publication.activate',accountId:a.accountId,portfolioId:id,
        createdAt:this.now().toISOString(),result:'accepted',reasonCode:'PUBLICATION_ACTIVATED',
        expiresAt:new Date(this.now().getTime()+30*86400000).toISOString()},async(ctx)=>{
          const activated=await this.repo.activate(actor,{portfolioId:id,operationId:current.operationId,
            releaseId:release.releaseId,expectedActiveReleaseId:current.expectedPreviousReleaseId,
            expectedPublishSequence:live.publishSequence,expectedSecurityVersion:live.securityVersion,
            expectedDraftRevision:current.draftRevision,leaseOwner:ownerTag,fencingToken:token,
            authenticatedActor:a},ctx?.mongoSession);
          if(!['activated','already_activated'].includes(activated.kind))
            throw new PublicationDenied(activated.kind==='conflict'?'PUBLISH_CONFLICT':'PUBLISH_UNAVAILABLE');
          return activated;
        });
      if(!['activated','already_activated'].includes(result.kind))throw new PublicationDenied('PUBLISH_CONFLICT');
      // Committed release is independent of cache/AI. Failure here is never a failed publication.
      return await this.reconcile(a,id,current.operationId);
    }catch(e){
      if(e instanceof PublicationDenied&&['PUBLISH_VALIDATION','PUBLISH_REVISION_CONFLICT','PUBLISH_NO_CHANGE'].includes(e.code))throw e;
      // After ambiguous commit never overwrite status with a misleading failure.
      const pointer=await this.repoPortfolio(a,id).catch(()=>null);
      if(pointer&&pointer.activeReleaseId===current.preparedReleaseId&&pointer.lastActivatedOperationId===current.operationId)
        return this.reconcile(a,id,current.operationId);
      await this.repo.advance(actor,id,current.operationId,ownerTag,token,'failed_retryable',{errorCode:'PUBLISH_RETRY_REQUIRED'}).catch(()=>undefined);
      if(e instanceof PublicationDenied)throw e;
      throw new PublicationDenied('PUBLISH_UNAVAILABLE');
    }
  }
  /** Every status read is owner-scoped at the current session boundary. */
  async status(a:AuthenticatedActor,rawId:PortfolioId,opId:OperationId):Promise<PublicationStatus>{
    const id=validatedId(rawId),{portfolio}=await this.owned(a,id);
    let operationId:OperationId;try{operationId=parseOperationId(opId);}catch{throw new PublicationDenied('PUBLISH_NOT_FOUND');}
    const row=await this.repo.byId(this.verified(a),id,operationId);
    if(!row)throw new PublicationDenied('PUBLISH_NOT_FOUND');
    if(portfolio.lastActivatedOperationId===operationId&&portfolio.activeReleaseId)
      return this.asStatus(await this.repo.repairActivated(this.verified(a),id,operationId,portfolio.activeReleaseId)??row,portfolio);
    return this.asStatus(row,portfolio);
  }
  /** Idempotent targeted revalidation; cannot publish, recompile or switch the pointer. */
  async reconcile(a:AuthenticatedActor,rawId:PortfolioId,opId:OperationId):Promise<PublicationStatus>{
    const id=validatedId(rawId),{portfolio}=await this.owned(a,id),actor=this.verified(a);
    const op=await this.repo.byId(actor,id,parseOperationId(opId));
    if(!op)throw new PublicationDenied('PUBLISH_NOT_FOUND');
    if(portfolio.lastActivatedOperationId!==op.operationId||!portfolio.activeReleaseId||
      (op.activatedReleaseId!==undefined&&op.activatedReleaseId!==portfolio.activeReleaseId))
      return this.asStatus(op,portfolio);
    const current=await this.repo.repairActivated(actor,id,op.operationId,portfolio.activeReleaseId);
    if(!current)throw new PublicationDenied('PUBLISH_UNAVAILABLE');
    if(current.stage==='completed')return this.asStatus(current,portfolio);
    let verified=false;
    try{
      const release=await this.db.collection<ReleaseRecord>('releases').findOne({portfolioId:id,
        releaseId:portfolio.activeReleaseId});
      if(!release)throw new Error('RELEASE_MISSING');
      const safe=parseReleaseRecord(release);
      const result=await this.cache.revalidate([`/${portfolio.slug}`,...safe.manifest.enabledRoutes.map(x=>
        `/${portfolio.slug}${x==='/'?'':x}`),
        `/api/v1/public/og/${portfolio.slug}`,`/api/v1/public/${portfolio.slug}/search`,
        '/sitemap.xml','/robots.txt','/']);
      verified=result.verified;
    }catch{verified=false;}
    // A framework cache revalidation is NOT CDN confirmation, so runtime truthfully stays pending.
    if(verified){
      await this.db.collection<PublishOperationRecord>('publishOperations').updateOne({
        operationId:op.operationId,portfolioId:id,ownerAccountId:a.accountId,
        stage:{$in:['propagation_pending','activated']}},{$set:{stage:'completed',finishedAt:this.now().toISOString(),
          updatedAt:this.now().toISOString()}});
    }
    await this.repo.prune(actor,id,this.transactions).catch(()=>undefined);
    // Knowledge is downstream of public activation. Never fail/undo a successful publish
    // because the optional AI builder is unavailable, stale or rejected by policy.
    let aiKnowledgeStatus:PublicationStatus['aiKnowledgeStatus']='unavailable';
    try{const built=await new MongoGildenWorkspace(this.db,this.transactions,this.now).rebuild(a,id);
      if(built.status==='ready')aiKnowledgeStatus='ready';}
    catch{/* publication remains committed; current Gilden reads stay denied */}
    const latest=await this.repo.byId(actor,id,op.operationId);
    return {...this.asStatus(latest??current,await this.repoPortfolio(a,id)??portfolio),aiKnowledgeStatus};
  }
  async releases(a:AuthenticatedActor,rawId:PortfolioId):Promise<ReleaseSummary[]>{
    const id=validatedId(rawId),{portfolio}=await this.owned(a,id);
    const rows=await this.repo.successfulReleases(this.verified(a),id);
    const all=await this.media(a,id),available=new Set(all.filter(m=>m.state==='ready_public'&&!m.privacyErasedAt)
      .map(m=>m.mediaId));
    return rows.map(r=>({releaseId:r.releaseId,sequence:r.sequence,createdAt:r.createdAt,
      draftRevision:r.createdFromDraftRevision,active:portfolio.activeReleaseId===r.releaseId,
      mediaUnavailable:r.mediaRefs.some(x=>!available.has(x)),mediaCount:r.mediaRefs.length}));
  }
  async release(a:AuthenticatedActor,rawId:PortfolioId,rawReleaseId:ReleaseId):Promise<ReleaseRecord>{
    const id=validatedId(rawId);await this.owned(a,id);
    let releaseId:ReleaseId;try{releaseId=parseReleaseId(rawReleaseId);}catch{throw new PublicationDenied('PUBLISH_NOT_FOUND');}
    const row=await this.repo.release(this.verified(a),id,releaseId);
    if(!row)throw new PublicationDenied('PUBLISH_NOT_FOUND');return row;
  }
  /** Revision-CAS new draft, NOT a switch to the historical release. Transaction shares the
   * portfolio maintenance fence with retention pruning, and media fences with privacy erase. */
  async restore(a:AuthenticatedActor,rawId:PortfolioId,rawReleaseId:ReleaseId,
    expectedRevision:number,mutationId:string,confirmation:string):Promise<{revision:number;status:'restored'|'replayed';activeReleaseId:string|null}>{
    const id=validatedId(rawId),actor=this.verified(a);
    if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||
      !/^[a-zA-Z0-9_-]{8,96}$/.test(mutationId)||confirmation!=='RESTORE_DRAFT')
      throw new PublicationDenied('PUBLISH_INVALID');
    const {draft}=await this.owned(a,id);
    const release=await this.release(a,id,rawReleaseId);
    if(release.rendererVersion!==draft.rendererVersion||release.manifest.compilationVersion!==COMPOSITION_COMPILER_VERSION)
      throw new PublicationDenied('PUBLISH_VALIDATION');
    let restored;try{restored=restorableContent(release.payload);}catch{throw new PublicationDenied('PUBLISH_VALIDATION');}
    const finger=sha({action:'restore-draft',releaseId:release.releaseId,expectedRevision});
    const final=await this.transactions.execute(async(session)=>{
      const currentRaw=await this.db.collection<DraftRecord>('drafts').findOne({portfolioId:id},{session});
      const ownedPortfolio=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:id,
        ownerAccountId:a.accountId,status:{$in:['active','onboarding']}},{session});
      if(!currentRaw||!ownedPortfolio)throw new PublicationDenied('PUBLISH_NOT_FOUND');
      const current=parseDraftRecord(currentRaw),p=parsePortfolioRecord(ownedPortfolio);
      const previous=current.draftMutationLedger?.find(m=>m.clientMutationId===mutationId);
      if(previous||current.draftMutationId===mutationId){
        if((previous?.fingerprint??current.draftMutationFingerprint)!==finger)
          throw new PublicationDenied('IDEMPOTENCY_KEY_REUSED');
        return {revision:current.revision,status:'replayed' as const,activeReleaseId:p.activeReleaseId};
      }
      if(current.revision!==expectedRevision)throw new PublicationDenied('PUBLISH_REVISION_CONFLICT');
      const retained=await this.db.collection<ReleaseRecord>('releases').findOne({portfolioId:id,
        releaseId:release.releaseId},{session});
      if(!retained||parseReleaseRecord(retained).contentHash!==release.contentHash)
        throw new PublicationDenied('PUBLISH_NOT_FOUND');
      // Writer fence serializes this restore with concurrent pruning and activation.
      const maint=await this.db.collection<PortfolioRecord>('portfolios').findOneAndUpdate({
        portfolioId:id,ownerAccountId:a.accountId,status:p.status,activeReleaseId:p.activeReleaseId,
        publishSequence:p.publishSequence,releaseMaintenanceVersion:p.releaseMaintenanceVersion??0},
        {$inc:{releaseMaintenanceVersion:1}},{session,returnDocument:'after'});
      if(!maint){const legacy=await this.db.collection<PortfolioRecord>('portfolios').findOneAndUpdate({
        portfolioId:id,ownerAccountId:a.accountId,status:p.status,activeReleaseId:p.activeReleaseId,
        publishSequence:p.publishSequence,releaseMaintenanceVersion:{$exists:false}},
        {$set:{releaseMaintenanceVersion:1}},{session,returnDocument:'after'});
        if(!legacy)throw new PublicationDenied('PUBLISH_CONFLICT');}
      for(const mediaId of restored.mediaRefs){
        const m=await this.db.collection<MediaRecord>('mediaAssets').findOne({portfolioId:id,mediaId,
          uploadedByAccountId:a.accountId,state:'ready_public',privacyErasedAt:{$exists:false}},{session});
        if(!m||parseMediaRecord(m).state!=='ready_public')throw new PublicationDenied('PUBLISH_MEDIA_UNAVAILABLE');
        const fence=await this.db.collection<MediaRecord>('mediaAssets').updateOne({portfolioId:id,mediaId,
          uploadedByAccountId:a.accountId,state:'ready_public',privacyErasedAt:{$exists:false}},
          {$inc:{publicationFence:1}},{session});
        if(fence.matchedCount!==1)throw new PublicationDenied('PUBLISH_MEDIA_UNAVAILABLE');
      }
      const candidate:DraftRecord={...current,...restored,externalArticles:parseSelectedArticles(release.payload.externalArticles??[]),
        githubPublicPreviews:parseGithubSnapshots(release.payload.githubPublicPreviews??[]),
        theme:release.payload.theme as Record<string,unknown>,
        navigation:{},seo:{},aiApprovals:{},rendererVersion:release.rendererVersion,
        revision:current.revision+1,updatedAt:this.now().toISOString(),updatedBy:a.accountId,
        draftMutationId:mutationId,draftMutationFingerprint:finger,
        draftMutationLedger:[...(current.draftMutationLedger??[]),{clientMutationId:mutationId,fingerprint:finger,
          revision:current.revision+1}].slice(-16)};
      parseContentDraft(candidate);parseDraftRecord(candidate);
      const saved=await this.db.collection<DraftRecord>('drafts').findOneAndUpdate({portfolioId:id,
        revision:expectedRevision},{$set:{...candidate}},{session,returnDocument:'after'});
      if(!saved)throw new PublicationDenied('PUBLISH_REVISION_CONFLICT');
      return {revision:parseDraftRecord(saved).revision,status:'restored' as const,activeReleaseId:p.activeReleaseId};
    });
    return final;
  }
}
