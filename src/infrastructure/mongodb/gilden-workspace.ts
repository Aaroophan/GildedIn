/** Owner AI policy with mandatory transactional audit; context artifacts are derived ONLY from
 * the exact active immutable release. A failed context build never changes publication. */
import {createHash,randomUUID} from 'node:crypto';
import type {MongoDatabase} from './driver.ts';
import type {MongoTransactionRunner} from './audit.ts';
import {MongoDurableAuditStore} from './audit.ts';
import {MongoContentRepository} from './content-repository.ts';
import {MongoTenantRepository} from './repositories.ts';
import type {AuthenticatedActor} from '../../domain/identity/contracts.ts';
import type {AccountRecord,SessionRecord,PortfolioRecord,ReleaseRecord,AIContextRecord,DraftRecord} from '../../domain/persistence/models.ts';
import type {PortfolioId} from '../../shared/domain/identifiers.ts';
import {parsePortfolioId} from '../../shared/domain/identifiers.ts';
import {parseAccountRecord,parsePortfolioRecord,parseReleaseRecord,parseAIContextRecord} from './validation.ts';
import {parseGildenSettings,parseGildenDraftApprovals,parseReleaseGildenSources,
  defaultGildenSettings,GildenDenied} from '../../domain/gilden/knowledge.ts';
import type {GildenSettings,KnowledgeSource} from '../../domain/gilden/knowledge.ts';
import {canonicalJson} from '../../shared/domain/limits.ts';

const checksum=(v:unknown)=>createHash('sha256').update(canonicalJson(v)).digest('hex');
const sourceReady=(sources:KnowledgeSource[])=>sources.some(s=>s.sourceId==='hero:introduction'&&s.approvedText.length>=20);
export class MongoGildenWorkspace {
  readonly db:MongoDatabase;private readonly transactions:MongoTransactionRunner;
  private readonly content:MongoContentRepository;private readonly audit:MongoDurableAuditStore;
  private readonly now:()=>Date;
  constructor(db:MongoDatabase,transactions:MongoTransactionRunner|null,now:()=>Date=()=>new Date()){
    if(!transactions)throw new GildenDenied('UNAVAILABLE');
    this.db=db;this.transactions=transactions;this.content=new MongoContentRepository(db,transactions,now);
    this.audit=new MongoDurableAuditStore(db,transactions);this.now=now;
  }
  private async owned(actor:AuthenticatedActor,id:PortfolioId){
    try{
      const draft=await this.content.getOwnedDraft(actor,id);
      const p=await new MongoTenantRepository(this.db,this.now).getOwnedPortfolio({accountId:actor.accountId,
        sessionVerified:true,securityVersion:actor.securityVersion},id);
      if(!p)throw new GildenDenied('NOT_FOUND');return {portfolio:p,draft};
    }catch(e){if(e instanceof GildenDenied)throw e;throw new GildenDenied('FORBIDDEN');}
  }
  private async verifyInTransaction(actor:AuthenticatedActor,id:PortfolioId,session:unknown){
    const now=this.now();
    if(!actor?.accountId||!actor.sessionLookupId||!actor.sessionId)throw new GildenDenied('FORBIDDEN');
    const account=await this.db.collection<AccountRecord>('accounts').findOne({accountId:actor.accountId,
      status:'active',securityVersion:actor.securityVersion},{session});
    const login=await this.db.collection<SessionRecord>('sessions').findOne({accountId:actor.accountId,
      sessionId:actor.sessionId,sessionLookupId:actor.sessionLookupId,securityVersion:actor.securityVersion,
      revokedAt:{$exists:false},expiresAt:{$gt:now},idleExpiresAt:{$gt:now},absoluteExpiresAt:{$gt:now}},{session});
    const row=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:id,
      ownerAccountId:actor.accountId,status:{$in:['onboarding','active','owner_disabled']}},{session});
    if(!account||!login||!row)throw new GildenDenied('FORBIDDEN');
    parseAccountRecord(account);return parsePortfolioRecord(row);
  }
  private async releaseFor(p:PortfolioRecord,session?:unknown):Promise<{release:ReleaseRecord;sources:KnowledgeSource[]}>{
    if(!p.activeReleaseId)throw new GildenDenied('NOT_READY');
    const raw=await this.db.collection<ReleaseRecord>('releases').findOne({portfolioId:p.portfolioId,
      releaseId:p.activeReleaseId},session?{session}:undefined);
    if(!raw)throw new GildenDenied('NOT_READY');
    const release=parseReleaseRecord(raw),sources=parseReleaseGildenSources(release);
    if(!sourceReady(sources))throw new GildenDenied('NOT_READY');
    return {release,sources};
  }
  private context(p:PortfolioRecord,release:ReleaseRecord,sources:KnowledgeSource[]):AIContextRecord{
    return parseAIContextRecord({contextId:randomUUID(),portfolioId:p.portfolioId,releaseId:release.releaseId,
      approvalPolicyVersion:p.aiAccess.revocationVersion,contentHash:checksum(sources),compilerVersion:'gilden-v1',status:'ready',
      sources,createdAt:this.now().toISOString(),schemaVersion:1});
  }
  async ownerStatus(actor:AuthenticatedActor,id:PortfolioId){
    const {portfolio:p,draft}=await this.owned(actor,id);
    const approvals=parseGildenDraftApprovals(draft.aiApprovals);
    const sections=(draft.sections as {sectionId:string;type:string;title:string;visible:boolean;aiSectionApproved:boolean}[])
      .filter(s=>s.visible).map(s=>({sectionId:s.sectionId,type:s.type,title:s.title,approved:s.aiSectionApproved}));
    const definitions=draft.collectionDefinitions as {collectionId:string;sectionId?:string;fields:{fieldId:string;label:string;
      publicVisibility:string;aiVisibility:string}[]}[];
    const items=(draft.contentCollections as {collectionId:string;items:{contentId:string;fields:Record<string,unknown>;
      publicFieldIds:string[];aiApprovedFieldIds:string[];ownerVisibility:string}[]}[]).flatMap(c=>{
        const def=definitions.find(x=>x.collectionId===c.collectionId);
        return c.items.filter(i=>i.ownerVisibility==='public_candidate').map(i=>({contentId:i.contentId,
          sectionId:def?.sectionId,summary:typeof i.fields.title==='string'?i.fields.title.slice(0,120):'Published item',
          fields:(def?.fields??[]).filter(f=>i.publicFieldIds.includes(f.fieldId)&&
            f.publicVisibility==='owner_choice'&&f.aiVisibility==='requires_explicit_approval')
            .map(f=>({fieldId:f.fieldId,label:f.label,approved:i.aiApprovedFieldIds.includes(f.fieldId)}))}));
      });
    let released:KnowledgeSource[]=[];if(p.activeReleaseId)try{released=(await this.releaseFor(p)).sources;}catch{ /* no eligible snapshot */ }
    const ready=p.aiAccess.enabled&&released.length>0&&(await this.db.collection<AIContextRecord>('aiContexts').findOne({
      portfolioId:id,releaseId:p.activeReleaseId,approvalPolicyVersion:p.aiAccess.revocationVersion,
      status:'ready',contentHash:checksum(released)}))!==null;
    return {portfolioId:id,securityVersion:p.securityVersion,
      approvalPolicyVersion:p.aiAccess.revocationVersion,revision:draft.revision,enabled:p.aiAccess.enabled,
      agreementAccepted:!!p.aiAccess.agreementAt,settings:p.aiAccess.settings??defaultGildenSettings,
      deniedSourceIds:p.aiAccess.deniedSourceIds,activeReleaseId:p.activeReleaseId,
      knowledgeStatus:ready?'ready':'unavailable',sections,items,faqs:approvals.faqs,
      documents:approvals.documents,articleIds:approvals.articleIds,
      releasedSources:released.filter(s=>!p.aiAccess.deniedSourceIds.includes(s.sourceId))};
  }
  async draftApproval(actor:AuthenticatedActor,id:PortfolioId,command:unknown,revision:number,mutationId:string){
    try{
      const result=await this.content.putGildenApprovals(actor,id,command,revision,mutationId);
      if(result.kind==='conflict')throw new GildenDenied('CONFLICT');
      return {revision:result.draft.revision,status:result.kind};
    }catch(e){if(e instanceof GildenDenied)throw e;throw new GildenDenied('INVALID_INPUT');}
  }
  /** Consent + AI toggling is immediate: compare securityVersion in the same Mongo transaction
   * as a mandatory audit event and the new context write. Disabled state never needs a provider. */
  async configureByPolicyVersion(actor:AuthenticatedActor,id:PortfolioId,raw:unknown,expectedPolicyVersion:number){
    if(!Number.isSafeInteger(expectedPolicyVersion)||expectedPolicyVersion<0)
      throw new GildenDenied('INVALID_INPUT');
    const {portfolio:p}=await this.owned(actor,id);
    if(p.aiAccess.revocationVersion!==expectedPolicyVersion)throw new GildenDenied('CONFLICT');
    // Both current security generation and policy version are rechecked in configure's
    // mandatory audit transaction; a stale authorization cannot mutate a new policy.
    return this.configure(actor,id,raw,p.securityVersion);
  }
  /** Source 06 fast-path: disable or deny many real current-release sources in one
   * transactional generation bump; never acknowledge before mandatory audit. */
  async revoke(actor:AuthenticatedActor,id:PortfolioId,raw:unknown){
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||
      Object.keys(raw).some(k=>!['expectedPolicyVersion','disableAssistant','denyFieldIds','denySourceIds'].includes(k)))
      throw new GildenDenied('INVALID_INPUT');
    const input=raw as {expectedPolicyVersion?:unknown;disableAssistant?:unknown;
      denyFieldIds?:unknown;denySourceIds?:unknown};
    if(!Number.isSafeInteger(input.expectedPolicyVersion)||Number(input.expectedPolicyVersion)<0||
      typeof input.disableAssistant!=='boolean'||
      !Array.isArray(input.denySourceIds??[])||!Array.isArray(input.denyFieldIds??[])||
      (input.denySourceIds as unknown[]).length>32||(input.denyFieldIds as unknown[]).length>20)
      throw new GildenDenied('INVALID_INPUT');
    const sourceIds=input.denySourceIds as unknown[],fieldIds=input.denyFieldIds as unknown[];
    if([...sourceIds,...fieldIds].some(v=>typeof v!=='string'||v.length>160||
      !/^[A-Za-z0-9:_-]{3,160}$/.test(v))||
      new Set(sourceIds).size!==sourceIds.length||new Set(fieldIds).size!==fieldIds.length||
      (!input.disableAssistant&&!sourceIds.length&&!fieldIds.length))
      throw new GildenDenied('INVALID_INPUT');
    const {portfolio:p}=await this.owned(actor,id);
    if(p.aiAccess.revocationVersion!==input.expectedPolicyVersion)throw new GildenDenied('CONFLICT');
    const released=p.activeReleaseId?(await this.releaseFor(p)).sources:[];
    const approved=new Set(released.map(s=>s.sourceId));
    for(const sourceId of sourceIds)if(!approved.has(sourceId as string)&&
      !p.aiAccess.deniedSourceIds.includes(sourceId as string))throw new GildenDenied('INVALID_INPUT');
    const denied=new Set<string>(sourceIds as string[]);
    for(const fieldId of fieldIds){
      const matched=released.filter(s=>s.kind==='content_item'&&s.sourceId.endsWith(`:${fieldId}`));
      if(!matched.length)throw new GildenDenied('INVALID_INPUT');
      for(const m of matched)denied.add(m.sourceId);
    }
    const union=new Set([...p.aiAccess.deniedSourceIds,...denied]);
    if(union.size>100)throw new GildenDenied('INVALID_INPUT');
    const remaining=released.filter(s=>!union.has(s.sourceId));
    const enabled=!input.disableAssistant&&p.aiAccess.enabled&&sourceReady(remaining);
    const result=await this.configure(actor,id,{enabled,agreement:enabled,
      denySourceIds:[...denied]},p.securityVersion);
    return {enabled:result.enabled,approvalPolicyVersion:result.approvalPolicyVersion,
      revokedSourceCount:denied.size,effectiveForNewRequests:true,
      contextStatus:enabled?'ready':'invalidated'} as const;
  }
  async configure(actor:AuthenticatedActor,id:PortfolioId,raw:unknown,expected:number){
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||
      Object.keys(raw).some(k=>!['enabled','agreement','settings','denySourceId','denySourceIds'].includes(k)))
      throw new GildenDenied('INVALID_INPUT');
    const input=raw as {enabled?:unknown;agreement?:unknown;settings?:unknown;
      denySourceId?:unknown;denySourceIds?:unknown};
    if(typeof input.enabled!=='boolean'||!Number.isSafeInteger(expected)||expected<0||
      (input.agreement!==undefined&&typeof input.agreement!=='boolean'))throw new GildenDenied('INVALID_INPUT');
    const settings: GildenSettings|undefined=input.settings===undefined?undefined:parseGildenSettings(input.settings);
    const chosen=[...(input.denySourceId===undefined?[]:[input.denySourceId]),
      ...(Array.isArray(input.denySourceIds)?input.denySourceIds:[])];
    if(input.denySourceIds!==undefined&&!Array.isArray(input.denySourceIds)||chosen.length>32||
      chosen.some(v=>typeof v!=='string'||! /^[A-Za-z0-9:_-]{3,160}$/.test(v))||
      new Set(chosen).size!==chosen.length)throw new GildenDenied('INVALID_INPUT');
    // Fast public-safe validation produces a truthful denial for ordinary stale or
    // not-ready requests. The SAME predicates are checked again inside the audited
    // Mongo transaction; this preliminary read never grants authority by itself.
    const {portfolio:preflight}=await this.owned(actor,id);
    if(preflight.securityVersion!==expected)throw new GildenDenied('CONFLICT');
    if(input.enabled){
      if(input.agreement!==true||preflight.status!=='active')throw new GildenDenied('FORBIDDEN');
      await this.releaseFor(preflight);
    }
    const now=this.now(),date=now.toISOString();
    const result=await this.audit.runAtomically({eventId:`evt_${randomUUID().replace(/-/g,'')}`,
      operationId:randomUUID() as never,kind:'ai.approval.change',accountId:actor.accountId,portfolioId:id,
      createdAt:date,expiresAt:new Date(now.getTime()+90*86400000).toISOString(),
      result:'accepted',reasonCode:input.enabled?'AI_OPT_IN':'AI_PAUSED'},async context=>{
        const session=context?.mongoSession;
        if(!session)throw new GildenDenied('UNAVAILABLE');
        const old=await this.verifyInTransaction(actor,id,session);
        if(old.securityVersion!==expected)throw new GildenDenied('CONFLICT');
        const denied=[...old.aiAccess.deniedSourceIds];
        for(const sourceId of chosen as string[]){if(!denied.includes(sourceId)){
          if(denied.length>=100)throw new GildenDenied('INVALID_INPUT');denied.push(sourceId);
        }}
        const next:PortfolioRecord['aiAccess']={enabled:input.enabled===true,
          revocationVersion:old.aiAccess.revocationVersion+1,deniedSourceIds:denied,settings:settings??old.aiAccess.settings??defaultGildenSettings,
          ...(input.enabled?{agreementAt:input.agreement===true?date:old.aiAccess.agreementAt}:
            {disabledAt:date,...(old.aiAccess.agreementAt?{agreementAt:old.aiAccess.agreementAt}:{})})};
        if(input.enabled&&(input.agreement!==true||old.status!=='active'))throw new GildenDenied('FORBIDDEN');
        const effective={...old,aiAccess:next};
        let prepared:AIContextRecord|undefined;
        if(input.enabled){const {release,sources}=await this.releaseFor(old,session);
          const permitted=sources.filter(s=>!denied.includes(s.sourceId));
          if(!sourceReady(permitted))throw new GildenDenied('NOT_READY');
          prepared=this.context(effective,release,permitted);
        }
        const updated=await this.db.collection<PortfolioRecord>('portfolios').findOneAndUpdate({
          portfolioId:id,ownerAccountId:actor.accountId,securityVersion:expected,
          activeReleaseId:old.activeReleaseId,status:old.status},
          {$set:{aiAccess:next,updatedAt:date},$inc:{securityVersion:1}},
          {session,returnDocument:'after'});
        if(!updated)throw new GildenDenied('CONFLICT');
        if(prepared)await this.db.collection<AIContextRecord>('aiContexts').insertOne(prepared,{session});
        return parsePortfolioRecord(updated);
      });
    return {enabled:result.aiAccess.enabled,securityVersion:result.securityVersion,
      approvalPolicyVersion:result.aiAccess.revocationVersion,knowledgeStatus:result.aiAccess.enabled?'ready':'unavailable'};
  }
  /** Best-effort post-activation knowledge preparation. Never switches active release and
   * never falls back to an old context. A failed build leaves the portfolio readable. */
  async rebuild(actor:AuthenticatedActor,id:PortfolioId){
    const {portfolio:p}=await this.owned(actor,id);
    if(!p.aiAccess.enabled||p.status!=='active')return {status:'unavailable'} as const;
    const {release,sources}=await this.releaseFor(p);
    const eligible=sources.filter(s=>!p.aiAccess.deniedSourceIds.includes(s.sourceId));
    if(!sourceReady(eligible))return {status:'unavailable'} as const;
    const hash=checksum(eligible);
    const current=await this.db.collection<AIContextRecord>('aiContexts').findOne({portfolioId:id,
      releaseId:release.releaseId,approvalPolicyVersion:p.aiAccess.revocationVersion,status:'ready',contentHash:hash});
    if(current)return {status:'ready'} as const;
    const fresh=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:id,
      ownerAccountId:actor.accountId,activeReleaseId:release.releaseId,status:'active',
      'aiAccess.enabled':true,'aiAccess.revocationVersion':p.aiAccess.revocationVersion});
    if(!fresh)throw new GildenDenied('REVOKED');
    const existing=await this.db.collection<AIContextRecord>('aiContexts').findOne({portfolioId:id,
      releaseId:release.releaseId,approvalPolicyVersion:p.aiAccess.revocationVersion});
    if(existing)return {status:'unavailable'} as const; // corrupted/stale unique artifact is never overwritten
    try{await this.db.collection<AIContextRecord>('aiContexts').insertOne(this.context(p,release,eligible));}
    catch{return {status:'unavailable'} as const;}
    return {status:'ready'} as const;
  }
}
