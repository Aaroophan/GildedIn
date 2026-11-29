/** Issue 18: admin/reporter trust boundary. All privileged writes and audit rows share
 * one verified Mongo transaction; reports NEVER confer any moderation privilege. */
import {randomUUID} from 'node:crypto';
import type {MongoDatabase} from './driver.ts';
import type {MongoTransactionRunner} from './audit.ts';
import type {AuthenticatedActor} from '../../domain/identity/contracts.ts';
import {requireRecentAuthentication,IdentityDenied} from '../../domain/identity/contracts.ts';
import {ModerationDenied,parseReportId,parseItemId} from '../../domain/moderation/contracts.ts';
import type {ModerationCommand,ReportReason} from '../../domain/moderation/contracts.ts';
import type {AccountRecord,PortfolioRecord,ReleaseRecord,ModerationPolicyRecord,AbuseReportRecord,DeletionOperationRecord} from '../../domain/persistence/models.ts';
import {parseAccountRecord,parsePortfolioRecord,parseReleaseRecord,parseModerationPolicyRecord,
  parseAbuseReportRecord,parseDeletionOperationRecord} from './validation.ts';
import {projectSecurityAudit} from '../../server/observability/audit.ts';
import type {SecurityAuditEvent,SecurityAuditKind} from '../../server/observability/audit.ts';
import {parsePortfolioId} from '../../shared/domain/identifiers.ts';
import type {PublicRouteResult} from '../../domain/tenancy/ports.ts';
import {parsePublicRoute} from '../../domain/tenancy/routing.ts';
const D=ModerationDenied;
const RETENTION=90*86400000;
export type ModerationCapability='reports'|'moderation'|'audit'|'status';
function auditRow(actor:AuthenticatedActor,kind:SecurityAuditKind,reasonCode:string,now:Date,portfolioId?:string){
 const safe=projectSecurityAudit({eventId:`evt_${randomUUID().replaceAll('-','')}`,
   operationId:randomUUID() as never,kind,accountId:actor.accountId,
   ...(portfolioId?{portfolioId:portfolioId as never}:{}),createdAt:now.toISOString(),
   expiresAt:new Date(now.getTime()+RETENTION).toISOString(),result:'accepted',reasonCode});
 return {...safe,createdAt:new Date(safe.createdAt),expiresAt:new Date(safe.expiresAt),schemaVersion:1};
}
export class MongoModerationWorkspace{
 private readonly db:MongoDatabase;private readonly tx:MongoTransactionRunner|null;private readonly now:()=>Date;
 constructor(db:MongoDatabase,tx:MongoTransactionRunner|null,now:()=>Date=()=>new Date()){
   this.db=db;this.tx=tx;this.now=now;
 }
 /** Must read server-side account status/role for EVERY admin entry, never actor.isAdmin from JSON. */
 async requireAdmin(actor:AuthenticatedActor,capability:ModerationCapability,mutating=false,session?:unknown){
   if(!['reports','moderation','audit','status'].includes(capability))throw new D('FORBIDDEN');
   if(mutating)try{requireRecentAuthentication(actor,this.now());}catch(e){
     if(e instanceof IdentityDenied)throw new D('REAUTH_REQUIRED');throw e;}
   const raw=await this.db.collection<AccountRecord>('accounts').findOne({accountId:actor.accountId,
     status:'active',securityVersion:actor.securityVersion},session?{session}:undefined);
   if(!raw||!parseAccountRecord(raw).platformRoles.includes('admin'))throw new D('FORBIDDEN');
   return actor;
 }
 private async auditRead(actor:AuthenticatedActor,reason:string){
   if(!this.tx)throw new D('UNAVAILABLE');
   await this.tx.execute(async session=>{
     await this.requireAdmin(actor,'reports',false,session);
     const inserted=await this.db.collection('auditEvents').insertOne(auditRow(actor,'admin.access',reason,this.now()),{session});
     if(!inserted.acknowledged)throw new D('UNAVAILABLE');
   });
 }
 async submitReport(live:Extract<PublicRouteResult,{kind:'allowed'}>,reasonCode:ReportReason,
   publicRoute:string,description?:string){
   if(!this.tx)throw new D('UNAVAILABLE');
   if(!parsePublicRoute(publicRoute)||!['impersonation','phishing','malware','harassment','other'].includes(reasonCode))
     throw new D('INVALID_INPUT');
   if(!live.release.manifest.enabledRoutes.includes(publicRoute)&&publicRoute!=='/')throw new D('NOT_FOUND');
   const now=this.now();
   return this.tx.execute(async session=>{
     const raw=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:live.portfolioId,
       status:'active',activeReleaseId:live.release.releaseId,securityVersion:live.securityVersion},{session});
     if(!raw||!parsePortfolioRecord(raw))throw new D('NOT_FOUND');
     const report:AbuseReportRecord={reportId:`report_${randomUUID().replaceAll('-','')}`,
       portfolioId:live.portfolioId,kind:'visitor',reasonCode,status:'new',publicRoute,
       ...(description?{description}:{}),createdAt:now.toISOString(),
       expiresAt:new Date(now.getTime()+RETENTION),schemaVersion:1};
     parseAbuseReportRecord(report);
     const inserted=await this.db.collection<AbuseReportRecord>('abuseReports').insertOne(report,{session});
     if(!inserted.acknowledged)throw new D('UNAVAILABLE');
     return {accepted:true}; // Do not disclose report IDs or the queue to anonymous visitors.
   });
 }
 async submitOwnerAppeal(actor:AuthenticatedActor,id:string,description:string){
   if(!this.tx)throw new D('UNAVAILABLE');const portfolioId=parsePortfolioId(id),now=this.now();
   return this.tx.execute(async session=>{
     const p=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId,
       ownerAccountId:actor.accountId,status:'suspended'},{session});
     if(!p)throw new D('NOT_FOUND');
     const already=await this.db.collection<AbuseReportRecord>('abuseReports').find({portfolioId,
       kind:'owner_appeal',status:{$in:['new','under_review']},expiresAt:{$gt:now}})
       .sort({createdAt:-1}).limit(1).toArray();
     if(already.length)return {accepted:true,alreadyPending:true};
     const report:AbuseReportRecord={reportId:`report_${randomUUID().replaceAll('-','')}`,
       portfolioId,kind:'owner_appeal',reasonCode:'review_requested',description,status:'new',
       publicRoute:'/',createdAt:now.toISOString(),expiresAt:new Date(now.getTime()+RETENTION),schemaVersion:1};
     parseAbuseReportRecord(report);
     const inserted=await this.db.collection<AbuseReportRecord>('abuseReports').insertOne(report,{session});
     if(!inserted.acknowledged)throw new D('UNAVAILABLE');
     return {accepted:true,alreadyPending:false};
   });
 }
 /** A limited queue: no arbitrary DB query, no owner draft access, no full report body in summary. */
 async listReports(actor:AuthenticatedActor,status:'new'|'under_review'|'resolved'|'dismissed',limit=20){
   await this.requireAdmin(actor,'reports');
   if(!['new','under_review','resolved','dismissed'].includes(status)||!Number.isInteger(limit)||limit<1||limit>30)
     throw new D('INVALID_INPUT');
   await this.auditRead(actor,'ADMIN_REPORT_QUEUE');
   const rows=await this.db.collection<AbuseReportRecord>('abuseReports')
     .find({status,expiresAt:{$gt:this.now()}}).sort({createdAt:-1}).limit(limit).toArray();
   return {items:rows.map(raw=>{const r=parseAbuseReportRecord(raw);return {reportId:r.reportId,
     kind:r.kind,reasonCode:r.reasonCode,portfolioId:r.portfolioId,createdAt:r.createdAt,status:r.status};}),
     hasMore:rows.length===limit};
 }
 async getReport(actor:AuthenticatedActor,reportId:string){
   await this.requireAdmin(actor,'reports');parseReportId(reportId);
   await this.auditRead(actor,'ADMIN_REPORT_DETAIL');
   const raw=await this.db.collection<AbuseReportRecord>('abuseReports').findOne({reportId,
     expiresAt:{$gt:this.now()}});
   if(!raw)throw new D('NOT_FOUND');const r=parseAbuseReportRecord(raw);
   return {reportId:r.reportId,portfolioId:r.portfolioId,kind:r.kind,reasonCode:r.reasonCode,
     publicRoute:r.publicRoute,description:r.description??'',status:r.status,createdAt:r.createdAt,
     reviewedAt:r.reviewedAt??null,resolutionCode:r.resolutionCode??null};
 }
 async resolveReport(actor:AuthenticatedActor,reportId:string,command:{
   action:'under_review'|'resolved'|'dismissed';expectedStatus:'new'|'under_review';reasonCode:string}){
   if(!this.tx)throw new D('UNAVAILABLE');parseReportId(reportId);
   return this.tx.execute(async session=>{
     await this.requireAdmin(actor,'reports',true,session);
     const now=this.now();
     const changed=await this.db.collection<AbuseReportRecord>('abuseReports').findOneAndUpdate({
       reportId,status:command.expectedStatus,expiresAt:{$gt:now}},{$set:{
         status:command.action,reviewedBy:actor.accountId,reviewedAt:now.toISOString(),
         resolutionCode:command.reasonCode}},{returnDocument:'after',session});
     if(!changed)throw new D('CONFLICT');const r=parseAbuseReportRecord(changed);
     const event=await this.db.collection('auditEvents').insertOne(auditRow(actor,'moderation.change',
       'REPORT_RESOLVED',now,r.portfolioId),{session});
     if(!event.acknowledged)throw new D('UNAVAILABLE');
     return {reportId:r.reportId,status:r.status,reviewedAt:r.reviewedAt};
   });
 }
 async moderate(actor:AuthenticatedActor,rawId:string,targetId:string|undefined,command:ModerationCommand){
   if(!this.tx)throw new D('UNAVAILABLE');const portfolioId=parsePortfolioId(rawId);
   if(command.scope==='content_item'&&(!targetId||parseItemId(targetId).length>160)||
     command.scope==='portfolio'&&targetId)throw new D('INVALID_INPUT');
   return this.tx.execute(async session=>{
     await this.requireAdmin(actor,'moderation',true,session);
     const now=this.now(),praw=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId},{session});
     if(!praw)throw new D('NOT_FOUND');const p=parsePortfolioRecord(praw);
     if(p.status==='deleting'||p.securityVersion!==command.expectedSecurityVersion)throw new D('CONFLICT');
     if(command.scope==='content_item'){
       if(!p.activeReleaseId)throw new D('NOT_FOUND');
       const raw=await this.db.collection<ReleaseRecord>('releases').findOne({portfolioId,releaseId:p.activeReleaseId},{session});
       if(!raw)throw new D('UNAVAILABLE');const release=parseReleaseRecord(raw);
       const ids=new Set<string>(),collections=release.payload.contentCollections;
       if(!Array.isArray(collections))throw new D('UNAVAILABLE');
       for(const c of collections)if(c&&typeof c==='object'&&Array.isArray(c.items))
         for(const item of c.items)if(item&&typeof item.contentId==='string')ids.add(item.contentId);
       // Blog source IDs are valid only while that released section is public.
       const sections=release.payload.sections;
       if(Array.isArray(sections)&&sections.some(s=>s&&typeof s==='object'&&s.type==='blog'&&s.visible===true)){
         const articles=release.payload.externalArticles;
         if(Array.isArray(articles))for(const article of articles)
           if(article&&typeof article==='object'&&article.visible===true&&typeof article.contentId==='string')ids.add(article.contentId);
       }
       if(!targetId||!ids.has(targetId))throw new D('NOT_FOUND');
     }
     const active=await this.db.collection<ModerationPolicyRecord>('moderationPolicies').find({portfolioId,
       scope:command.scope,active:true,...(targetId?{targetId}:{})}).sort({issuedAt:-1}).limit(2).toArray();
     if(active.length>1)throw new D('UNAVAILABLE');
     const existing=active[0]?parseModerationPolicyRecord(active[0]):null;
     if(command.action==='apply'&&existing||command.action==='lift'&&!existing)throw new D('CONFLICT');
     const status=command.scope==='portfolio'?(command.action==='apply'?'suspended':
       existing?.previousStatus??(p.activeReleaseId?'active':'onboarding')):p.status;
     if(command.action==='apply'&&command.scope==='portfolio'&&p.status==='suspended'||
       command.action==='lift'&&command.scope==='portfolio'&&p.status!=='suspended')throw new D('CONFLICT');
     const changed=await this.db.collection<PortfolioRecord>('portfolios').updateOne({portfolioId,
       securityVersion:command.expectedSecurityVersion,status:p.status},{$inc:{securityVersion:1},
       $set:{status,updatedAt:now.toISOString()}},{session});
     if(changed.matchedCount!==1)throw new D('CONFLICT');
     if(command.action==='apply'){
       const policy:ModerationPolicyRecord={policyId:`mod_${randomUUID().replaceAll('-','')}`,portfolioId,
         scope:command.scope,effect:command.effect,reasonCode:command.reasonCode,
         ...(targetId?{targetId}:{}),...(command.scope==='portfolio'?{previousStatus:p.status}:{}),
         issuedByAdminAccountId:actor.accountId,active:true,issuedAt:now.toISOString(),
         securityVersion:p.securityVersion+1,schemaVersion:1};
       parseModerationPolicyRecord(policy);
       const inserted=await this.db.collection<ModerationPolicyRecord>('moderationPolicies').insertOne(policy,{session});
       if(!inserted.acknowledged)throw new D('UNAVAILABLE');
     }else{
       const updated=await this.db.collection<ModerationPolicyRecord>('moderationPolicies').updateOne({
         policyId:existing!.policyId,portfolioId,active:true},{$set:{active:false,liftedAt:now.toISOString()}},{session});
       if(updated.matchedCount!==1)throw new D('CONFLICT');
     }
     const audit=await this.db.collection('auditEvents').insertOne(auditRow(actor,'moderation.change',
       command.action==='apply'?'MODERATION_APPLIED':'MODERATION_LIFTED',now,portfolioId),{session});
     if(!audit.acknowledged)throw new D('UNAVAILABLE');
     return {portfolioId,scope:command.scope,targetId:targetId??null,
       status,securityVersion:p.securityVersion+1,active:command.action==='apply'};
   });
 }
 async status(actor:AuthenticatedActor){
   await this.requireAdmin(actor,'status');await this.auditRead(actor,'ADMIN_STATUS_VIEW');
   const now=this.now();
   // A successful bounded Mongo read proves ONLY DB read availability. Do not infer provider health.
   const reports=await this.db.collection<AbuseReportRecord>('abuseReports').find({
     status:{$in:['new','under_review']},expiresAt:{$gt:now}}).sort({createdAt:-1}).limit(101).toArray();
   const pending=await this.db.collection('publishOperations').find({
     stage:{$in:['propagation_pending','failed_retryable']}}).sort({updatedAt:-1}).limit(101).toArray();
   const deletions=await this.db.collection('deletionOperations').find({
     stage:{$in:['requested','processing','failed_retryable']}}).sort({updatedAt:-1}).limit(101).toArray();
   return {generatedAt:now.toISOString(),components:[
     {name:'database',status:'healthy'},{name:'object_storage',status:'unknown'},
     {name:'quota_store',status:'unknown'},{name:'ai_provider',status:'unknown'},
     {name:'authentication',status:'unknown'}],
     publishing:{pendingOrRetryable:Math.min(pending.length,100),truncated:pending.length>100},
     security:{pendingReviewReports:Math.min(reports.length,100),truncated:reports.length>100},
     deletion:{pendingOrRetryable:Math.min(deletions.length,100),truncated:deletions.length>100}};
 }
 /** Current authoritative policy metadata is visible only to the administrator; never a draft read. */
 async moderationState(actor:AuthenticatedActor,rawId:string){
   const portfolioId=parsePortfolioId(rawId);
   await this.requireAdmin(actor,'moderation');await this.auditRead(actor,'ADMIN_POLICY_VIEW');
   const row=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId});
   if(!row)throw new D('NOT_FOUND');const p=parsePortfolioRecord(row);
   const policyRows=await this.db.collection<ModerationPolicyRecord>('moderationPolicies')
     .find({portfolioId,active:true}).sort({issuedAt:-1}).limit(50).toArray();
   const policies=policyRows.map(r=>{const v=parseModerationPolicyRecord(r);
     return {policyId:v.policyId,scope:v.scope,targetId:v.targetId??null,reasonCode:v.reasonCode,
       issuedAt:v.issuedAt,active:v.active};});
   const release=p.activeReleaseId?await this.db.collection<ReleaseRecord>('releases').findOne({
     portfolioId,releaseId:p.activeReleaseId}):null;
   const contentIds=release?parseReleaseRecord(release).manifest.sourceContentIds.slice(0,80):[];
   return {portfolioId:p.portfolioId,slug:p.slug,status:p.status,
     securityVersion:p.securityVersion,activeReleaseId:p.activeReleaseId,policies,contentIds};
 }
 /** Owner-only suspended portfolio lookup for the appeal screen; no admin report visibility. */
 async ownerSuspension(actor:AuthenticatedActor){
   const account=await this.db.collection<AccountRecord>('accounts').findOne({accountId:actor.accountId,
     status:'active',securityVersion:actor.securityVersion});
   if(!account)throw new D('FORBIDDEN');parseAccountRecord(account);
   const found=await this.db.collection<PortfolioRecord>('portfolios').find({ownerAccountId:actor.accountId,
     status:'suspended'}).sort({createdAt:-1}).limit(2).toArray();
   if(found.length>1)throw new D('UNAVAILABLE');
   return found[0]?{portfolioId:parsePortfolioRecord(found[0]).portfolioId,status:'suspended' as const}:null;
 }
 /** Compact deletion queue: operator needs an actionable ID to finish retries, never account payloads. */
 async pendingDeletions(actor:AuthenticatedActor){
   await this.requireAdmin(actor,'status');await this.auditRead(actor,'ADMIN_DELETION_QUEUE');
   const rows=await this.db.collection<DeletionOperationRecord>('deletionOperations')
     .find({stage:{$in:['requested','processing','failed_retryable']}})
     .sort({updatedAt:-1}).limit(31).toArray();
   return {items:rows.slice(0,30).map(raw=>{const op=parseDeletionOperationRecord(raw);
     return {operationId:op.operationId,stage:op.stage,checkpoint:op.checkpoint??'media',
       updatedAt:op.updatedAt,errorCode:op.lastErrorCode??null};}),truncated:rows.length>30};
 }
 async auditAdministrativeCleanup(actor:AuthenticatedActor){
   await this.requireAdmin(actor,'moderation',true);
   await this.auditRead(actor,'ADMIN_DELETION_RECONCILE');
 }
 async auditLog(actor:AuthenticatedActor,limit=30){
   await this.requireAdmin(actor,'audit');if(!Number.isInteger(limit)||limit<1||limit>50)throw new D('INVALID_INPUT');
   await this.auditRead(actor,'ADMIN_AUDIT_VIEW');
   const now=this.now(),rows=await this.db.collection<SecurityAuditEvent & {createdAt:Date;expiresAt:Date}>(
     'auditEvents').find({expiresAt:{$gt:now}}).sort({createdAt:-1}).limit(limit).toArray();
   return {items:rows.map(r=>({eventId:r.eventId,kind:r.kind,accountId:r.accountId,
     portfolioId:r.portfolioId??null,createdAt:r.createdAt.toISOString(),result:r.result,reasonCode:r.reasonCode}))};
 }
}
