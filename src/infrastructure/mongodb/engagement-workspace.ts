/** Contact inbox + aggregate analytics. No visitor raw event documents or persistent IP.
 * Owner mutations recheck session/account/ownership at the DB boundary. */
import {createHash,createHmac,randomUUID} from 'node:crypto';
import type {MongoDatabase} from './driver.ts';
import {isMongoDuplicateKey} from './driver.ts';
import type {MongoTransactionRunner} from './audit.ts';
import {projectSecurityAudit} from '../../server/observability/audit.ts';
import {parsePortfolioId} from '../../shared/domain/identifiers.ts';
import type {PortfolioId} from '../../shared/domain/identifiers.ts';
import type {AuthenticatedActor} from '../../domain/identity/contracts.ts';
import type {PortfolioRecord,AccountRecord,SessionRecord,ContactMessageRecord,AnalyticsDailyRecord} from '../../domain/persistence/models.ts';
import {parseAccountRecord,parsePortfolioRecord,parseContactRecord,parseAnalyticsRecord} from './validation.ts';
import {CONTACT_CONSENT_VERSION,CONTACT_RETENTION_MS,CONTACT_MAX_ACTIVE,PUBLIC_STATS_THRESHOLD,
  publicMetricProjection,EngagementDenied} from '../../domain/engagement/contracts.ts';
import type {ContactSubmission,InteractionEvent,DirectoryQuery,PublicStatistic} from '../../domain/engagement/contracts.ts';
import {publicContentFromRelease} from '../../domain/delivery/public-artifacts.ts';
import {MongoPublicReleaseReader} from './repositories.ts';
import type {PublicRouteResult} from '../../domain/tenancy/ports.ts';

export type LiveEngagement=Extract<PublicRouteResult,{kind:'allowed'}>;
const D=EngagementDenied;
const MAX_COUNT=1000000;
function cleanRow(row:ContactMessageRecord){return {messageId:row.messageId,receivedAt:row.receivedAt,
  expiresAt:row.expiresAt.toISOString(),status:row.status,sender:row.sender,subject:row.subject??'',body:row.body};}
function finiteDay(day:string){return /^\d{4}-\d{2}-\d{2}$/.test(day)&&
  !Number.isNaN(Date.parse(`${day}T00:00:00.000Z`))&&new Date(`${day}T00:00:00.000Z`).toISOString().slice(0,10)===day;}
export class MongoEngagementWorkspace {
  readonly db:MongoDatabase;private readonly tx:MongoTransactionRunner|null;private readonly now:()=>Date;
  constructor(db:MongoDatabase,tx:MongoTransactionRunner|null,now:()=>Date=()=>new Date()){
    this.db=db;this.tx=tx;this.now=now;
  }
  private async owner(actor:AuthenticatedActor,id:PortfolioId,session?:unknown):Promise<PortfolioRecord>{
    if(!actor||!actor.sessionId||!actor.sessionLookupId||!Number.isInteger(actor.securityVersion))throw new D('NOT_AUTHORIZED');
    const opts=session?{session}:undefined,now=this.now();
    const a=await this.db.collection<AccountRecord>('accounts').findOne({accountId:actor.accountId,
      securityVersion:actor.securityVersion,status:'active'},opts);
    const s=await this.db.collection<SessionRecord>('sessions').findOne({accountId:actor.accountId,
      sessionId:actor.sessionId,sessionLookupId:actor.sessionLookupId,securityVersion:actor.securityVersion,
      revokedAt:{$exists:false},expiresAt:{$gt:now},idleExpiresAt:{$gt:now},absoluteExpiresAt:{$gt:now}},opts);
    if(!a||!s)throw new D('NOT_AUTHORIZED');parseAccountRecord(a);
    const p=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:id,
      ownerAccountId:actor.accountId,status:{$in:['active','owner_disabled','onboarding']}},opts);
    if(!p)throw new D('NOT_FOUND');return parsePortfolioRecord(p);
  }
  private async publicControl(live:LiveEngagement,session?:unknown):Promise<PortfolioRecord>{
    const raw=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:live.portfolioId,
      status:'active',activeReleaseId:live.release.releaseId,securityVersion:live.securityVersion},
      session?{session}:undefined);
    if(!raw)throw new D('UNAVAILABLE');
    const p=parsePortfolioRecord(raw);
    const current=await new MongoPublicReleaseReader(this.db,this.now)
      .getCurrentPublicRelease({portfolioId:live.portfolioId,hostResolutionVerified:true});
    if(current.kind!=='allowed'||current.activeReleaseId!==live.release.releaseId||
      current.securityVersion!==live.securityVersion||current.visibility!==live.visibility)
      throw new D('UNAVAILABLE');
    const same=(a:readonly string[],b:readonly string[])=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
    if(!same(current.suppressedRoutes,live.suppressedRoutes)||
      !same(current.suppressedContentIds,live.suppressedContentIds)||
      !same(current.suppressedMediaIds,live.suppressedMediaIds))throw new D('UNAVAILABLE');
    return p;
  }
  async settings(actor:AuthenticatedActor,rawId:string){const id=parsePortfolioId(rawId),p=await this.owner(actor,id);
    return {portfolioId:p.portfolioId,securityVersion:p.securityVersion,
      contactEnabled:p.contactEnabled===true,directoryEnabled:p.directoryEnabled===true,
      publicStatisticsEnabled:p.publicStatisticsEnabled===true,activeReleaseId:p.activeReleaseId};}
  async configure(actor:AuthenticatedActor,rawId:string,expected:number,patch:{
    contactEnabled:boolean;directoryEnabled:boolean;publicStatisticsEnabled:boolean}){
    const id=parsePortfolioId(rawId);
    if(!this.tx)throw new D('UNAVAILABLE');
    if(!Number.isSafeInteger(expected)||expected<0||Object.keys(patch).length!==3||
      Object.values(patch).some(x=>typeof x!=='boolean'))throw new D('INVALID_INPUT');
    const now=this.now(),audit=projectSecurityAudit({eventId:`evt_${randomUUID().replaceAll('-','')}`,
      operationId:randomUUID() as never,kind:'portfolio.engagement.change',accountId:actor.accountId,
      portfolioId:id,createdAt:now.toISOString(),expiresAt:new Date(now.getTime()+90*86400000).toISOString(),
      result:'accepted',reasonCode:'ENGAGEMENT_POLICY_CHANGED'});
    try{return await this.tx.execute(async session=>{
      const p=await this.owner(actor,id,session);
      if(p.securityVersion!==expected)throw new D('CONFLICT');
      const saved=await this.db.collection<PortfolioRecord>('portfolios').findOneAndUpdate({
        portfolioId:id,ownerAccountId:actor.accountId,status:p.status,securityVersion:expected},
        {$set:{...patch,updatedAt:now.toISOString()},$inc:{securityVersion:1}},
        {returnDocument:'after',session});
      if(!saved)throw new D('CONFLICT');
      const updated=parsePortfolioRecord(saved);
      const inserted=await this.db.collection('auditEvents').insertOne({...audit,
        createdAt:new Date(audit.createdAt),expiresAt:new Date(audit.expiresAt),schemaVersion:1},{session});
      if(!inserted.acknowledged)throw new D('UNAVAILABLE');
      return {portfolioId:id,securityVersion:updated.securityVersion,
        contactEnabled:updated.contactEnabled===true,directoryEnabled:updated.directoryEnabled===true,
        publicStatisticsEnabled:updated.publicStatisticsEnabled===true};
    });}catch(e){if(e instanceof EngagementDenied)throw e;throw new D('UNAVAILABLE');}
  }
  /** Anonymous submission: a token HMAC and fingerprint make uncertain retries idempotent.
   * Actual admission/quota is handled by a separate atomic short-lived store BEFORE this call. */
  async submit(live:LiveEngagement,fields:ContactSubmission,visitorToken:string,secret:string){
    if(!this.tx)throw new D('UNAVAILABLE');
    if(!/^[a-f0-9-]{36}$/i.test(visitorToken)||secret.length<24)throw new D('INVALID_INPUT');
    const id=live.portfolioId;
    const messageId=`contact_${createHmac('sha256',secret).update(`${id}:${visitorToken}`).digest('hex')}`;
    const fingerprint=createHash('sha256').update(JSON.stringify(fields)).digest('hex');
    // A repeated request never bypasses a live disable, suspension, or newly applied moderation.
    const current=await this.publicControl(live);
    if(current.contactEnabled!==true)throw new D('NOT_FOUND');
    const existing=await this.db.collection<ContactMessageRecord>('contactMessages').findOne({portfolioId:id,messageId});
    if(existing){const row=parseContactRecord(existing);if(row.submissionFingerprint!==fingerprint)throw new D('CONFLICT');
      return {accepted:true,duplicate:true};}
    const now=this.now();
    try{return await this.tx.execute(async session=>{
      const p=await this.publicControl(live,session);
      if(p.contactEnabled!==true)throw new D('NOT_FOUND');
      const current=await this.db.collection<ContactMessageRecord>('contactMessages').find({portfolioId:id,
        expiresAt:{$gt:now},status:{$ne:'deleted'}}).sort({receivedAt:-1}).limit(CONTACT_MAX_ACTIVE).toArray();
      if(current.length>=CONTACT_MAX_ACTIVE)throw new D('CAPACITY');
      const row:ContactMessageRecord={messageId,portfolioId:id,receivedAt:now.toISOString(),
        expiresAt:new Date(now.getTime()+CONTACT_RETENTION_MS),sender:{name:fields.name,email:fields.email,
        ...(fields.organization?{organization:fields.organization}:{})},
        ...(fields.subject?{subject:fields.subject}:{}),body:fields.message,
        consentNoticeVersion:CONTACT_CONSENT_VERSION,status:'new',
        antiAbuse:{decisionCode:'RATE_LIMIT_ADMITTED'},submissionFingerprint:fingerprint,schemaVersion:1};
      parseContactRecord(row);
      const inserted=await this.db.collection<ContactMessageRecord>('contactMessages').insertOne(row,{session});
      if(!inserted.acknowledged)throw new D('UNAVAILABLE');
      return {accepted:true,duplicate:false};
    });}catch(e){
      if(isMongoDuplicateKey(e)){
        const replay=await this.db.collection<ContactMessageRecord>('contactMessages').findOne({portfolioId:id,messageId});
        if(replay&&parseContactRecord(replay).submissionFingerprint===fingerprint)return {accepted:true,duplicate:true};
        throw new D('CONFLICT');
      }
      throw e;
    }
  }
  async inbox(actor:AuthenticatedActor,rawId:string,limit:number,cursor:string|null){
    const id=parsePortfolioId(rawId);await this.owner(actor,id);
    if(!Number.isInteger(limit)||limit<1||limit>20||cursor!==null&&!/^contact_[a-f0-9]{64}$/.test(cursor))throw new D('INVALID_INPUT');
    const rows=await this.db.collection<ContactMessageRecord>('contactMessages').find({portfolioId:id,
      expiresAt:{$gt:this.now()},status:{$ne:'deleted'}}).sort({receivedAt:-1,messageId:-1}).limit(CONTACT_MAX_ACTIVE).toArray();
    const records=rows.map(parseContactRecord).filter(r=>r.expiresAt>this.now());
    const index=cursor===null?0:records.findIndex(r=>r.messageId===cursor)+1;
    if(cursor!==null&&index===0)throw new D('INVALID_INPUT');
    const selected=records.slice(index,index+limit),next=records[index+limit];
    return {items:selected.map(r=>({messageId:r.messageId,receivedAt:r.receivedAt,
      expiresAt:r.expiresAt.toISOString(),status:r.status,name:r.sender.name,subject:r.subject??''})),
      nextCursor:next?selected.at(-1)?.messageId??null:null,retentionDays:30};
  }
  async inboxDetail(actor:AuthenticatedActor,rawId:string,messageId:string){
    const id=parsePortfolioId(rawId);await this.owner(actor,id);
    if(!/^contact_[a-f0-9]{64}$/.test(messageId))throw new D('NOT_FOUND');
    const row=await this.db.collection<ContactMessageRecord>('contactMessages').findOne({portfolioId:id,
      messageId,expiresAt:{$gt:this.now()},status:{$ne:'deleted'}});
    if(!row)throw new D('NOT_FOUND');const record=parseContactRecord(row);
    if(record.expiresAt<=this.now())throw new D('NOT_FOUND');return cleanRow(record);
  }
  async inboxRead(actor:AuthenticatedActor,rawId:string,messageId:string){
    const id=parsePortfolioId(rawId);await this.owner(actor,id);
    if(!/^contact_[a-f0-9]{64}$/.test(messageId))throw new D('NOT_FOUND');
    await this.db.collection<ContactMessageRecord>('contactMessages').updateOne({portfolioId:id,messageId,
      expiresAt:{$gt:this.now()},status:'new'},{$set:{status:'read'}});
    return this.inboxDetail(actor,rawId,messageId);
  }
  async inboxDelete(actor:AuthenticatedActor,rawId:string,messageId:string){
    const id=parsePortfolioId(rawId);await this.owner(actor,id);
    if(!/^contact_[a-f0-9]{64}$/.test(messageId))throw new D('INVALID_INPUT');
    await this.db.collection<ContactMessageRecord>('contactMessages').deleteOne({portfolioId:id,messageId});
    return {deleted:true};
  }
  /** Bounded purge helps TTL reconciliation; never an arbitrary delete-by-owner HTTP API. */
  async reconcileExpired(rawId:string,limit=100){
    const id=parsePortfolioId(rawId);if(!Number.isInteger(limit)||limit<1||limit>100)throw new D('INVALID_INPUT');
    const rows=await this.db.collection<ContactMessageRecord>('contactMessages').find({portfolioId:id,
      expiresAt:{$lte:this.now()}}).sort({receivedAt:1}).limit(limit).toArray();
    let deleted=0;for(const v of rows){const row=parseContactRecord(v);
      const result=await this.db.collection<ContactMessageRecord>('contactMessages').deleteOne({portfolioId:id,
        messageId:row.messageId,expiresAt:{$lte:this.now()}});deleted+=result.deletedCount;}
    return {deleted};
  }
  /** No per-visitor event storage. Event target is server-checked against the current released content. */
  async recordInteraction(live:LiveEngagement,input:InteractionEvent){
    await this.publicControl(live);
    if(input.releaseId&&input.releaseId!==live.release.releaseId)throw new D('CONFLICT');
    let model;try{model=publicContentFromRelease(live.release,{contentIds:live.suppressedContentIds,
      routes:live.suppressedRoutes,mediaIds:live.suppressedMediaIds});}catch{throw new D('UNAVAILABLE');}
    let metricKey:AnalyticsDailyRecord['metricKey']='page_view',targetId='';
    if(input.event==='project_open'){
      const item=model.items.find(p=>p.kind==='projects'&&p.contentId===input.target.contentId&&p.slug&&
        live.release.manifest.enabledRoutes.includes(`/projects/${p.slug}`));
      if(!item)throw new D('INVALID_INPUT');metricKey='project_click';targetId=item.contentId;
    } else if(input.event==='outbound_link_click'){
      const urls=new Set<string>();
      for(const item of model.items)for(const [key,value] of Object.entries(item.fields)){
        if((key.endsWith('_url')||key==='url')&&typeof value==='string')urls.add(value);
      }
      for(const article of model.articles)urls.add(article.canonicalUrl);
      for(const repo of model.githubPreviews)urls.add(repo.canonicalUrl);
      if(!urls.has(input.target.url))throw new D('INVALID_INPUT');
      metricKey='outbound_click';targetId=createHash('sha256').update(input.target.url).digest('hex').slice(0,32);
    }
    const now=this.now(),day=now.toISOString().slice(0,10),coll=this.db.collection<AnalyticsDailyRecord>('analyticsDaily');
    const filter={portfolioId:live.portfolioId,day,metricKey,targetId};
    const prior=await coll.findOne(filter);
    if(!prior){try{const initial:AnalyticsDailyRecord={...filter,count:1,updatedAt:now.toISOString(),schemaVersion:1};
      parseAnalyticsRecord(initial);await coll.insertOne(initial);return {accepted:true};
    }catch(e){if(!isMongoDuplicateKey(e))throw e;}}
    const updated=await coll.updateOne({...filter,count:{$lt:MAX_COUNT}},
      {$inc:{count:1},$set:{updatedAt:now.toISOString()}});
    if(updated.matchedCount!==1)throw new D('CAPACITY');
    return {accepted:true};
  }
  private async range(id:PortfolioId,days:number){
    const now=this.now();if(!Number.isInteger(days)||days<1||days>90)throw new D('INVALID_INPUT');
    const since=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()-days+1)).toISOString().slice(0,10);
    const until=now.toISOString().slice(0,10);
    const rows=await this.db.collection<AnalyticsDailyRecord>('analyticsDaily').find({portfolioId:id,
      day:{$gte:since,$lte:until}}).sort({day:1,metricKey:1}).limit(501).toArray();
    if(rows.length>500)throw new D('UNAVAILABLE');
    const totals:Record<string,number>={page_view:0,project_click:0,outbound_click:0},daily=new Map<string,Record<string,number>>();
    for(const row of rows){const r=parseAnalyticsRecord(row);if(!finiteDay(r.day)||r.count<0||r.count>MAX_COUNT)throw new D('UNAVAILABLE');
      if(!Object.hasOwn(totals,r.metricKey))continue;
      totals[r.metricKey]+=r.count;
      const entry=daily.get(r.day)??{page_view:0,project_click:0,outbound_click:0};
      entry[r.metricKey]+=r.count;daily.set(r.day,entry);
    }
    return {from:since,to:until,totals,daily:[...daily].map(([day,metrics])=>({day,...metrics}))};
  }
  async ownerAnalytics(actor:AuthenticatedActor,rawId:string,days:number){
    const id=parsePortfolioId(rawId);await this.owner(actor,id);
    return {...await this.range(id,days),approximate:true,days};
  }
  async publicStatistics(live:LiveEngagement,days=30){
    const control=await this.publicControl(live);
    if(control.publicStatisticsEnabled!==true)throw new D('NOT_FOUND');
    const s=live.release.payload.publicStats;
    if(!s||typeof s!=='object'||Array.isArray(s))throw new D('NOT_FOUND');
    const v=s as {enabled?:unknown;metrics?:unknown};
    if(v.enabled!==true||!Array.isArray(v.metrics)||v.metrics.length>3||
      v.metrics.some(x=>!['page_view','project_click','outbound_click'].includes(String(x))))throw new D('NOT_FOUND');
    const counts=await this.range(live.portfolioId,days);
    const metrics=publicMetricProjection(v.metrics as PublicStatistic[],counts.totals);
    return {from:counts.from,to:counts.to,approximate:true,metrics,
      minimumPublicCount:PUBLIC_STATS_THRESHOLD};
  }
}
