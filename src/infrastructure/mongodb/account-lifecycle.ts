/** Issue 18: owner-only bounded export, deletion suppression and reconciled cleanup.
 * No public temporary archives. Provider-less cleanup remains PENDING, never 'completed'. */
import {createHash,randomUUID} from 'node:crypto';
import type {MongoDatabase,MongoFilter} from './driver.ts';
import type {MongoTransactionRunner} from './audit.ts';
import type {PrivateObjectStore} from '../../domain/media/contracts.ts';
import {safePrivateMediaKey} from '../../domain/media/contracts.ts';
import type {AuthenticatedActor} from '../../domain/identity/contracts.ts';
import {requireRecentAuthentication,IdentityDenied} from '../../domain/identity/contracts.ts';
import type {AccountRecord,PortfolioRecord,DraftRecord,ReleaseRecord,MediaRecord,
  DeletionOperationRecord,MediaQuotaControlRecord} from '../../domain/persistence/models.ts';
import {parseAccountRecord,parsePortfolioRecord,parseDraftRecord,parseReleaseRecord,
  parseMediaRecord,parseDeletionOperationRecord} from './validation.ts';
import {writePortableZip,archiveJson,archiveSha256} from '../export-zip.ts';
import {projectSecurityAudit} from '../../server/observability/audit.ts';
import {AccountLifecycleDenied} from '../../domain/account/contracts.ts';
import {parseOperationId} from '../../shared/domain/identifiers.ts';
import type {PortfolioId,AccountId} from '../../shared/domain/identifiers.ts';
const D=AccountLifecycleDenied,RETENTION=90*86400000;
const sha=(x:string)=>createHash('sha256').update(x).digest('hex');
const maxArchive=20*1024*1024;
function audit(actor:AuthenticatedActor,kind:'account.export'|'account.delete',now:Date){
 const v=projectSecurityAudit({eventId:`evt_${randomUUID().replaceAll('-','')}`,
   operationId:randomUUID() as never,kind,accountId:actor.accountId,
   createdAt:now.toISOString(),expiresAt:new Date(now.getTime()+RETENTION).toISOString(),
   result:'accepted',reasonCode:kind==='account.export'?'OWNER_EXPORT_CREATED':'ACCOUNT_DELETE_ACCEPTED'});
 return {...v,createdAt:new Date(v.createdAt),expiresAt:new Date(v.expiresAt),schemaVersion:1};
}
function sensitive(actor:AuthenticatedActor,now:Date){try{requireRecentAuthentication(actor,now);}
  catch(e){if(e instanceof IdentityDenied)throw new D('REAUTH_REQUIRED');throw e;}}
function projectedDraft(d:DraftRecord){return {portfolioId:d.portfolioId,revision:d.revision,
  rendererVersion:d.rendererVersion,profile:d.profile,sections:d.sections,
  collectionDefinitions:d.collectionDefinitions,contentCollections:d.contentCollections,
  nodes:d.nodes,theme:d.theme,navigation:d.navigation,seo:d.seo,aiApprovals:d.aiApprovals,
  mediaRefs:d.mediaRefs,externalArticles:d.externalArticles??[],githubPublicPreviews:d.githubPublicPreviews??[]};}
function projectedRelease(r:ReleaseRecord){return {releaseId:r.releaseId,sequence:r.sequence,
  createdAt:r.createdAt,contentHash:r.contentHash,rendererVersion:r.rendererVersion,
  serializerVersion:r.serializerVersion,payload:r.payload};}
export class MongoAccountLifecycle{
 private readonly db:MongoDatabase;private readonly tx:MongoTransactionRunner|null;
 private readonly objects:PrivateObjectStore|null;private readonly now:()=>Date;
 constructor(db:MongoDatabase,tx:MongoTransactionRunner|null,objects:PrivateObjectStore|null=null,
   now:()=>Date=()=>new Date()){
   this.db=db;this.tx=tx;this.objects=objects;this.now=now;
 }
 private async active(actor:AuthenticatedActor,session?:unknown){
   const row=await this.db.collection<AccountRecord>('accounts').findOne({accountId:actor.accountId,
     securityVersion:actor.securityVersion,status:'active'},session?{session}:undefined);
   if(!row)throw new D('NOT_FOUND');return parseAccountRecord(row);
 }
 async exportOwned(actor:AuthenticatedActor):Promise<Uint8Array>{
   sensitive(actor,this.now());if(!this.tx)throw new D('UNAVAILABLE');
   const account=await this.active(actor);
   const owned=await this.db.collection<PortfolioRecord>('portfolios').find({ownerAccountId:actor.accountId})
     .sort({createdAt:1}).limit(2).toArray();
   if(owned.length>1)throw new D('UNAVAILABLE');
   const p=owned[0]?parsePortfolioRecord(owned[0]):null;
   if(p&&p.status==='deleting')throw new D('CONFLICT'); // Privacy export remains available to suspended owners.
   const now=this.now(),files:{path:string;bytes:Uint8Array}[]=[],manifestFiles:{path:string;sha256:string;bytes:number}[]=[];
   const add=(path:string,bytes:Uint8Array)=>{if(files.reduce((n,f)=>n+f.bytes.byteLength,0)+bytes.byteLength>maxArchive)
     throw new D('EXPORT_LIMIT');files.push({path,bytes});manifestFiles.push({path,sha256:archiveSha256(bytes),bytes:bytes.length});};
   const missing:{mediaId:string;reason:string}[]=[],mediaManifest:{mediaId:string;kind:string;size:number|null;available:boolean}[]=[];
   let d:DraftRecord|null=null,releases:ReleaseRecord[]=[];
   if(p){
     const raw=await this.db.collection<DraftRecord>('drafts').findOne({portfolioId:p.portfolioId});
     if(raw)d=parseDraftRecord(raw);
     const recent=await this.db.collection<ReleaseRecord>('releases').find({portfolioId:p.portfolioId,
       sequence:{$lte:p.publishSequence}}).sort({sequence:-1}).limit(3).toArray();
     releases=recent.map(parseReleaseRecord);
     if(d){add('content/draft.json',archiveJson(projectedDraft(d)));
       add('content/schemas.json',archiveJson(d.collectionDefinitions));
       add('content/layout.json',archiveJson({nodes:d.nodes,theme:d.theme,navigation:d.navigation}));
       add('content/seo.json',archiveJson(d.seo));}
     for(const r of releases)add(`content/release-${r.sequence}.json`,archiveJson(projectedRelease(r)));
     const rows=await this.db.collection<MediaRecord>('mediaAssets').find({portfolioId:p.portfolioId,
       uploadedByAccountId:actor.accountId}).sort({createdAt:1}).limit(31).toArray();
     if(rows.length>30)throw new D('EXPORT_LIMIT');
     for(const rawMedia of rows){
       const m=parseMediaRecord(rawMedia);let available=false;
       if(m.verifiedOriginalKey&&this.objects&&['ready_private','ready_public'].includes(m.state)&&
         typeof m.bytesOriginal==='number'&&Number.isSafeInteger(m.bytesOriginal)&&m.bytesOriginal<=2*1024*1024){
         const bytes=await this.objects.get(safePrivateMediaKey(m.verifiedOriginalKey),2*1024*1024);
         if(bytes&&bytes.byteLength===m.bytesOriginal&&archiveSha256(bytes)===m.sha256){
           const ext=m.kind==='resume_pdf'?'pdf':m.verifiedMimeType==='image/png'?'png':
             m.verifiedMimeType==='image/jpeg'?'jpg':m.verifiedMimeType==='image/webp'?'webp':null;
           if(ext){add(`media/${m.mediaId}.${ext}`,bytes);available=true;}
         }
       }
       if(!available)missing.push({mediaId:m.mediaId,reason:m.privacyErasedAt?'privacy_erased':
         !this.objects?'provider_not_available':'original_not_verified'});
       mediaManifest.push({mediaId:m.mediaId,kind:m.kind,size:m.bytesOriginal??null,available});
     }
   }
   const manifest={format:'gildedin-portfolio-export',formatVersion:1,exportedAt:now.toISOString(),
     owner:{displayName:account.displayName},portfolio:p?{portfolioId:p.portfolioId,slug:p.slug,
       draftRevision:d?.revision??null,activeReleaseId:p.activeReleaseId,securityVersion:p.securityVersion}:null,
     versions:{contentSchemaVersion:1,rendererVersion:d?.rendererVersion??'unavailable'},
     files:manifestFiles,media:mediaManifest,missingMedia:missing,
     limitations:['Snapshot, not a restore guarantee','Contact inbox excluded; export individual unexpired messages separately',
       'Provider-managed backups and third-party caches are not included','Original media missing where unavailable or erased']};
   const manifestBytes=archiveJson(manifest);files.unshift({path:'manifest.json',bytes:manifestBytes});
   const bytes=writePortableZip(files);
   if(bytes.byteLength>maxArchive)throw new D('EXPORT_LIMIT');
   // Revalidate at delivery after every potential slow object read; deny stale snapshot or deletion race.
   await this.active(actor);
   if(p){const current=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:p.portfolioId,
     ownerAccountId:actor.accountId,status:p.status,securityVersion:p.securityVersion,
     activeReleaseId:p.activeReleaseId});
     const fresh=await this.db.collection<DraftRecord>('drafts').findOne({portfolioId:p.portfolioId});
     if(!current||(d&&fresh?.revision!==d.revision)||(!d&&fresh))throw new D('CONFLICT');}
   await this.tx.execute(async session=>{
     await this.active(actor,session);
     const auditResult=await this.db.collection('auditEvents').insertOne(audit(actor,'account.export',this.now()),{session});
     if(!auditResult.acknowledged)throw new D('UNAVAILABLE');
   });
   return bytes;
 }
 /** Synchronously commit the account and portfolio denial with one audit record. No cleanup is
  * necessary to make public/AI requests fail; they MUST check the live status. */
 async beginDeletion(actor:AuthenticatedActor,rawKey:string){
   sensitive(actor,this.now());if(!this.tx)throw new D('UNAVAILABLE');
   if(!/^[a-f0-9]{8}-[a-f0-9-]{27,28}$/i.test(rawKey))throw new D('INVALID_INPUT');
   const idempotencyHash=sha(`${actor.accountId}:${rawKey}`),coll=this.db.collection<DeletionOperationRecord>('deletionOperations');
   const earlier=await coll.findOne({accountId:actor.accountId});
   if(earlier){const op=parseDeletionOperationRecord(earlier);
     if(op.idempotencyHash!==idempotencyHash)throw new D('CONFLICT');
     return {operationId:op.operationId,stage:op.stage,publicSuppressed:true,replayed:true};}
   return this.tx.execute(async session=>{
     const account=await this.active(actor,session),now=this.now();
     const portfolios=await this.db.collection<PortfolioRecord>('portfolios').find({ownerAccountId:actor.accountId})
       .sort({createdAt:1}).limit(2).toArray();
     if(portfolios.length>1)throw new D('UNAVAILABLE');
     const portfolio=portfolios[0]?parsePortfolioRecord(portfolios[0]):null;
     const next=await this.db.collection<AccountRecord>('accounts').updateOne({accountId:actor.accountId,
       status:'active',securityVersion:account.securityVersion},{$set:{status:'deleting',deletingAt:now.toISOString(),
       updatedAt:now.toISOString()},$inc:{securityVersion:1}},{session});
     if(next.matchedCount!==1)throw new D('CONFLICT');
     if(portfolio){const p=await this.db.collection<PortfolioRecord>('portfolios').updateOne({
       portfolioId:portfolio.portfolioId,ownerAccountId:actor.accountId,status:portfolio.status,
       securityVersion:portfolio.securityVersion},{$set:{status:'deleting',
       updatedAt:now.toISOString(),contactEnabled:false,directoryEnabled:false,
       publicStatisticsEnabled:false,aiAccess:{...portfolio.aiAccess,enabled:false,
         revocationVersion:portfolio.aiAccess.revocationVersion+1,disabledAt:now.toISOString()}},
       $inc:{securityVersion:1}},{session});if(p.matchedCount!==1)throw new D('CONFLICT');}
     const op:DeletionOperationRecord={operationId:randomUUID() as never,accountId:actor.accountId,
       idempotencyHash,stage:'requested',attemptCount:0,createdAt:now.toISOString(),
       updatedAt:now.toISOString(),...(portfolio?{portfolioId:portfolio.portfolioId}:{}),schemaVersion:1};
     const saved=await coll.insertOne(op,{session});if(!saved.acknowledged)throw new D('UNAVAILABLE');
     const event=await this.db.collection('auditEvents').insertOne(audit(actor,'account.delete',now),{session});
     if(!event.acknowledged)throw new D('UNAVAILABLE');
     return {operationId:op.operationId,stage:'requested' as const,publicSuppressed:true,replayed:false};
   });
 }
 /** Safe reconciliation is a separate, explicitly invoked bounded operation. No background
  * promise is made; retries can be run by authenticated operator after a crash/outage. */
 async reconcile(operationId:string,maxSteps=4){
   parseOperationId(operationId as never);
   if(!Number.isInteger(maxSteps)||maxSteps<1||maxSteps>8)throw new D('INVALID_INPUT');
   if(!this.tx)throw new D('UNAVAILABLE');
   let result:{operationId:string;stage:string;checkpoint?:string}={operationId,stage:'requested'};
   const stages=['media','quota','content','secondary','identity','slugs','account','done'] as const;
   for(let attempt=0;attempt<maxSteps;attempt++){
     const raw=await this.db.collection<DeletionOperationRecord>('deletionOperations').findOne({operationId});
     if(!raw)throw new D('NOT_FOUND');const operation=parseDeletionOperationRecord(raw);
     if(operation.stage==='completed')return {operationId,stage:'completed',checkpoint:'done'};
     const current=operation.checkpoint??stages[0];let step=stages.indexOf(current as typeof stages[number]);
     if(step<0)throw new D('UNAVAILABLE');
     if(step===stages.length-1)throw new D('UNAVAILABLE'); // A checkpoint is not durable completion.
     try{
       result=await this.tx.execute(async session=>{
         const latest=await this.db.collection<DeletionOperationRecord>('deletionOperations').findOne({
           operationId,checkpoint:operation.checkpoint??{$exists:false},stage:operation.stage},{session});
         if(!latest)throw new D('CONFLICT');
         // The first authoritative marker must remain in deleting state until its final removal.
         const account=await this.db.collection<AccountRecord>('accounts').findOne({accountId:operation.accountId},{session});
         if(account&&account.status!=='deleting')throw new D('UNAVAILABLE');
         const p=operation.portfolioId?await this.db.collection<PortfolioRecord>('portfolios').findOne({
           portfolioId:operation.portfolioId},{session}):null;
         if(p&&p.status!=='deleting')throw new D('UNAVAILABLE');
         const portfolioId=operation.portfolioId;
         if(current==='media'){
           if(portfolioId){const rows=await this.db.collection<MediaRecord>('mediaAssets').find({portfolioId})
             .sort({createdAt:1}).limit(31).toArray();
             if(rows.length>30)throw new D('UNAVAILABLE');
             for(const rawMedia of rows){const m=parseMediaRecord(rawMedia);
               const keys=[m.stagingKey,m.verifiedOriginalKey,...m.variants.map(v=>v.objectKey)].filter(Boolean) as string[];
               if(keys.length&&!this.objects)throw new D('UNAVAILABLE');
               for(const key of [...new Set(keys)]){
                 const safe=safePrivateMediaKey(key);
                 await this.objects!.delete(safe);
                 // Do not accept a successful API call as proof if the object can still be read.
                 if(await this.objects!.get(safe,20*1024*1024)!==null)throw new D('UNAVAILABLE');
               }
             }
           }
         }else if(current==='quota'){
           if(portfolioId){
             const rawQuota=await this.db.collection<MediaQuotaControlRecord>('quotaBuckets').findOne({bucketId:'global:media'},{session});
             if(rawQuota){
               const usage=rawQuota.portfolios[portfolioId];
               if(usage){
                 const global={...rawQuota.global};
                 for(const key of Object.keys(usage) as (keyof typeof usage)[]){
                   if(!Number.isSafeInteger(global[key])||!Number.isSafeInteger(usage[key])||global[key]<usage[key])throw new D('UNAVAILABLE');
                   global[key]-=usage[key];
                 }
                 const portfolios={...rawQuota.portfolios};delete portfolios[portfolioId];
                 const leases={...rawQuota.leases};
                 for(const [key,value] of Object.entries(leases))if(value.portfolioId===portfolioId)delete leases[key];
                 const updated=await this.db.collection<MediaQuotaControlRecord>('quotaBuckets').updateOne({
                   bucketId:'global:media',revision:rawQuota.revision},{$set:{global,portfolios,leases,
                     updatedAt:this.now().toISOString()},$inc:{revision:1}},{session});
                 if(updated.matchedCount!==1)throw new D('CONFLICT');
               }
             }
           }
         }else if(current==='content'&&portfolioId){
           for(const name of ['drafts','releases','publishOperations','aiContexts','externalFeeds','mediaAssets','uploadReservations'] as const)
             await this.erase(name,{portfolioId},session);
         }else if(current==='secondary'&&portfolioId){
           for(const name of ['contactMessages','analyticsDaily','moderationPolicies','abuseReports','renameOperations'] as const)
             await this.erase(name,{portfolioId},session);
         }else if(current==='identity'){
           for(const name of ['authLinkIntents','authOAuthExchanges','sessions','providerIdentities'] as const)
             await this.erase(name,{accountId:operation.accountId},session);
         }else if(current==='slugs'&&portfolioId){
           const claims=await this.db.collection<{slugNormalized:string;portfolioId:PortfolioId;kind:string}>
             ('slugClaims').find({portfolioId}).sort({claimedAt:1}).limit(35).toArray();
           for(const claim of claims){
             // Keep reserved tombstones; never allow a new owner to inherit the deleted reputation.
             await this.db.collection('slugClaims').updateOne({portfolioId,slugNormalized:claim.slugNormalized},
               {$set:{kind:'reserved',retiredAt:this.now().toISOString()}},{session});
           }
         }else if(current==='account'){
           if(portfolioId)await this.db.collection('portfolios').deleteOne({portfolioId,
             ownerAccountId:operation.accountId,status:'deleting'},{session});
           await this.db.collection('accounts').deleteOne({accountId:operation.accountId,status:'deleting'},{session});
         }
         const nextStage=stages[step+1],now=this.now().toISOString();
         const updated=await this.db.collection<DeletionOperationRecord>('deletionOperations').updateOne({
           operationId,stage:operation.stage,...(operation.checkpoint?{checkpoint:operation.checkpoint}:{checkpoint:{$exists:false}})},
           {$set:{checkpoint:nextStage,stage:nextStage==='done'?'completed':'processing',
             updatedAt:now,...(nextStage==='done'?{finishedAt:now}:{})},$inc:{attemptCount:1}},{session});
         if(updated.matchedCount!==1)throw new D('CONFLICT');
         return {operationId,stage:nextStage==='done'?'completed':'processing',checkpoint:nextStage};
       });
     }catch(e){
       if(e instanceof D&&e.code==='CONFLICT')throw e;
       try{await this.db.collection<DeletionOperationRecord>('deletionOperations').updateOne({
         operationId,stage:{$ne:'completed'}},{$set:{stage:'failed_retryable',
           lastErrorCode:'CLEANUP_DEPENDENCY_UNAVAILABLE',updatedAt:this.now().toISOString()},$inc:{attemptCount:1}});}catch{}
       return {operationId,stage:'failed_retryable',checkpoint:current};
     }
   }
   return result;
 }
 private async erase(name:'drafts'|'releases'|'publishOperations'|'aiContexts'|'externalFeeds'|
   'mediaAssets'|'uploadReservations'|'contactMessages'|'analyticsDaily'|'moderationPolicies'|
   'abuseReports'|'renameOperations'|'authLinkIntents'|'authOAuthExchanges'|'sessions'|'providerIdentities',
   filter:MongoFilter,session:unknown){
   const coll=this.db.collection<Record<string,unknown>>(name);
   const found=await coll.find(filter).sort({_id:1}).limit(501).toArray();
   if(found.length>500)throw new D('UNAVAILABLE'); // No premature completed status.
   for(const row of found){
     if(!row._id)throw new D('UNAVAILABLE');
     const deleted=await coll.deleteOne({...filter,_id:row._id},{session});
     if(deleted.deletedCount!==1)throw new D('CONFLICT');
   }
 }
}
