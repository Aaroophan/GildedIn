/** Owner-scoped media workflow. One quota CAS admits bytes before private staging.
 * Metadata never grants a public URL: immutable release + live policy must authorize delivery.
 */
import {createHash,randomUUID} from 'node:crypto';
import {parsePortfolioId,parseMediaId} from '../../shared/domain/identifiers.ts';
import type {PortfolioId,MediaId} from '../../shared/domain/identifiers.ts';
import type {AuthenticatedActor} from '../../domain/identity/contracts.ts';
import {requireRecentAuthentication} from '../../domain/identity/contracts.ts';
import {MediaDenied,parseMediaIntent,parseImageSettings,
  reservedPhysicalBytes,safePrivateMediaKey,MEDIA_INTENT_TTL_MS} from '../../domain/media/contracts.ts';
import type {PrivateObjectStore,MediaProcessor,MediaIntent,ImageSettings} from '../../domain/media/contracts.ts';
import type {MongoDatabase} from './driver.ts';
import type {AccountRecord,SessionRecord,PortfolioRecord,MediaRecord,UploadReservationRecord,
  DraftRecord,ReleaseRecord} from '../../domain/persistence/models.ts';
import {parseMediaRecord,parseDraftRecord,parseReleaseRecord,parsePortfolioRecord,parseAccountRecord} from './validation.ts';
import {MongoMediaQuotaRepository} from './quota.ts';
import {mediaDigest,opaqueMediaUuid} from '../media/crypto.ts';
import type {MongoTransactionRunner} from './audit.ts';
import {MongoDurableAuditStore} from './audit.ts';
import type {VerifiedActor} from '../../domain/persistence/ports.ts';
const digest=(text:string)=>createHash('sha256').update(text).digest('hex');
const maxReferences=100;
const approvedStatuses=['onboarding','active'] as const;
const privateStates=['ready_private','ready_public'] as const;
export type MediaOwnerView={mediaId:MediaId;kind:MediaRecord['kind'];state:MediaRecord['state'];name:string;
  bytes:number;verifiedMime:string|null;createdAt:string;image?:MediaRecord['image'];altText:string;
  decorative:boolean;crop:NonNullable<MediaRecord['cropPreset']>;focal:{x:number;y:number};
  referencedByDraft:boolean;retainedReleaseReferences:number;privacyErased:boolean;
  reservationId?:string};
export class MongoMediaWorkspace {
  private readonly quota:MongoMediaQuotaRepository;
  private readonly db:MongoDatabase;private readonly store:PrivateObjectStore;
  private readonly processor:MediaProcessor;private readonly transactions:MongoTransactionRunner|null;
  private readonly now:()=>Date;
  constructor(db:MongoDatabase,store:PrivateObjectStore,processor:MediaProcessor,
    transactions:MongoTransactionRunner|null,now:()=>Date=()=>new Date()){
    this.db=db;this.store=store;this.processor=processor;this.transactions=transactions;this.now=now;
    this.quota=new MongoMediaQuotaRepository(db,now);
  }
  private adapt(actor:AuthenticatedActor):VerifiedActor {
    return {accountId:actor.accountId,sessionVerified:true,securityVersion:actor.securityVersion};
  }
  private async owner(actor:AuthenticatedActor,id:PortfolioId,allowDisabled=false):Promise<PortfolioRecord>{
    try{parsePortfolioId(id);}catch{throw new MediaDenied('MEDIA_NOT_FOUND');}
    if(!actor||typeof actor.accountId!=='string'||typeof actor.sessionId!=='string'||
      typeof actor.sessionLookupId!=='string'||!Number.isSafeInteger(actor.securityVersion))
      throw new MediaDenied('MEDIA_AUTH_REQUIRED');
    const account=await this.db.collection<AccountRecord>('accounts').findOne({accountId:actor.accountId,
      status:'active',securityVersion:actor.securityVersion});
    if(!account)throw new MediaDenied('MEDIA_AUTH_REQUIRED');parseAccountRecord(account);
    const now=this.now();
    const session=await this.db.collection<SessionRecord>('sessions').findOne({accountId:actor.accountId,
      sessionId:actor.sessionId,sessionLookupId:actor.sessionLookupId,securityVersion:actor.securityVersion,
      revokedAt:{$exists:false},expiresAt:{$gt:now},idleExpiresAt:{$gt:now},absoluteExpiresAt:{$gt:now}});
    if(!session)throw new MediaDenied('MEDIA_AUTH_REQUIRED');
    const port=await this.db.collection<PortfolioRecord>('portfolios').findOne({portfolioId:id,
      ownerAccountId:actor.accountId,status:{$in:allowDisabled?[...approvedStatuses,'owner_disabled']:[...approvedStatuses]}});
    if(!port)throw new MediaDenied('MEDIA_NOT_FOUND');return parsePortfolioRecord(port);
  }
  private async media(actor:AuthenticatedActor,id:PortfolioId,mediaId:MediaId,allowDisabled=false):Promise<MediaRecord>{
    await this.owner(actor,id,allowDisabled);
    try{parseMediaId(mediaId);}catch{throw new MediaDenied('MEDIA_NOT_FOUND');}
    const doc=await this.db.collection<MediaRecord>('mediaAssets').findOne({portfolioId:id,mediaId,
      uploadedByAccountId:actor.accountId});
    if(!doc)throw new MediaDenied('MEDIA_NOT_FOUND');return parseMediaRecord(doc);
  }
  private async reservation(actor:AuthenticatedActor,id:PortfolioId,reservationId:string):Promise<UploadReservationRecord>{
    if(!/^[0-9a-f-]{36}$/i.test(reservationId))throw new MediaDenied('MEDIA_NOT_FOUND');
    const doc=await this.db.collection<UploadReservationRecord>('uploadReservations').findOne({reservationId,
      portfolioId:id,accountId:actor.accountId});
    if(!doc)throw new MediaDenied('MEDIA_NOT_FOUND');return doc;
  }
  async intent(actor:AuthenticatedActor,id:PortfolioId,raw:unknown,idempotencyKey:string):Promise<{
    reservationId:string;mediaId:MediaId;bytes:number;expiresAt:string;state:string;uploadPath:string;}> {
    await this.owner(actor,id);
    const proposed=parseMediaIntent(raw);
    if(!/^[A-Za-z0-9_-]{8,96}$/.test(idempotencyKey))throw new MediaDenied('MEDIA_INVALID');
    const scope=`${actor.accountId}:${id}:${idempotencyKey}`;
    const reservationId=opaqueMediaUuid('reservation:'+scope);
    const mediaId=opaqueMediaUuid('media:'+scope);
    const idempotencyHash=digest('intent:'+scope);
    const current=await this.db.collection<MediaRecord>('mediaAssets').findOne({mediaId,portfolioId:id,
      uploadedByAccountId:actor.accountId});
    if(current){
      const known=parseMediaRecord(current);
      if(known.originalNameDisplay!==proposed.name||known.declaredMimeType!==proposed.mimeType||
        known.kind!==proposed.kind)throw new MediaDenied('MEDIA_CONFLICT');
      const existing=await this.reservation(actor,id,reservationId);
      if(existing.claimedBytes!==proposed.bytes||existing.idempotencyHash!==idempotencyHash)
        throw new MediaDenied('MEDIA_CONFLICT');
      return {reservationId,mediaId,bytes:proposed.bytes,expiresAt:existing.expiresAt.toISOString(),
        state:known.state,uploadPath:`/api/v1/portfolios/${id}/media/intents/${reservationId}/bytes`};
    }
    const expiration=new Date(this.now().getTime()+MEDIA_INTENT_TTL_MS);
    try{await this.quota.reserve(this.adapt(actor),{reservationId,idempotencyHash,portfolioId:id,
      mediaId,kind:proposed.kind,bytes:proposed.bytes,physicalBytes:reservedPhysicalBytes(proposed.kind,proposed.bytes),
      expiresAt:expiration.toISOString()});}
    catch(e){if(e&&typeof e==='object'&&'code' in e){
      if(e.code==='PERSISTENCE_CONFLICT')throw new MediaDenied('MEDIA_QUOTA');
      if(e.code==='PERSISTENCE_UNAVAILABLE')throw new MediaDenied('MEDIA_GLOBAL_CAP');}
      throw new MediaDenied('MEDIA_UNAVAILABLE');}
    const row:MediaRecord={mediaId,portfolioId:id,uploadedByAccountId:actor.accountId,
      state:'intent_issued',kind:proposed.kind,declaredMimeType:proposed.mimeType,
      originalNameDisplay:proposed.name,stagingKey:`staging/${reservationId}`,
      variants:[],createdAt:this.now().toISOString(),schemaVersion:1};
    try{await this.db.collection<MediaRecord>('mediaAssets').insertOne(row);}
    catch{
      const retry=await this.db.collection<MediaRecord>('mediaAssets').findOne({mediaId,portfolioId:id,
        uploadedByAccountId:actor.accountId});
      if(!retry||retry.declaredMimeType!==proposed.mimeType||retry.originalNameDisplay!==proposed.name)
        throw new MediaDenied('MEDIA_UNAVAILABLE');
    }
    return {reservationId,mediaId,bytes:proposed.bytes,expiresAt:expiration.toISOString(),
      state:'intent_issued',uploadPath:`/api/v1/portfolios/${id}/media/intents/${reservationId}/bytes`};
  }
  async upload(actor:AuthenticatedActor,id:PortfolioId,reservationId:string,bytes:Uint8Array):Promise<{status:string;mediaId:MediaId}>{
    await this.owner(actor,id);
    const r=await this.reservation(actor,id,reservationId),record=await this.media(actor,id,r.mediaId);
    if(r.expiresAt.getTime()<=this.now().getTime()||r.state==='finalizing'||
      ['deleted','rejected','deletion_pending'].includes(record.state))throw new MediaDenied('MEDIA_CONFLICT');
    if(bytes.byteLength!==r.claimedBytes||bytes.byteLength<1)throw new MediaDenied('MEDIA_FILE_LIMIT');
    if(r.state==='capability_issued')return {status:'already_uploaded',mediaId:r.mediaId};
    if(r.state!=='reserved'||record.state!=='intent_issued')throw new MediaDenied('MEDIA_CONFLICT');
    const changed=await this.db.collection<UploadReservationRecord>('uploadReservations').updateOne({reservationId,
      accountId:actor.accountId,portfolioId:id,state:'reserved'},{$set:{state:'finalizing'}});
    if(changed.matchedCount!==1)throw new MediaDenied('MEDIA_CONFLICT');
    try{
      await this.store.put(safePrivateMediaKey(record.stagingKey),bytes);
      const latest=await this.media(actor,id,r.mediaId);
      if(latest.state==='deletion_pending'||latest.privacyErasedAt)throw new MediaDenied('MEDIA_CONFLICT');
      await this.db.collection<UploadReservationRecord>('uploadReservations').updateOne({reservationId,
        accountId:actor.accountId,state:'finalizing'},{$set:{state:'capability_issued'}});
      return {status:'staged_private',mediaId:r.mediaId};
    }catch{
      try{await this.store.delete(safePrivateMediaKey(record.stagingKey));
        await this.db.collection<UploadReservationRecord>('uploadReservations').updateOne({reservationId,
          accountId:actor.accountId,state:'finalizing'},{$set:{state:'reserved'}});}
      catch{} // Unknown provider state: hold lease until reconcilable, not billable oversubscription.
      throw new MediaDenied('MEDIA_UNAVAILABLE');
    }
  }
  private objectKeys(m:MediaRecord):string[]{
    // Include deterministic output keys in case processing crashed before metadata was stored.
    const possible=['original','display','thumb','pdf'].map(variant=>`media/${m.mediaId}/${variant}`);
    const all=[m.stagingKey,m.verifiedOriginalKey,...m.variants.map(v=>v.objectKey),...possible]
      .filter((v):v is string=>!!v);
    return [...new Set(all)].map(safePrivateMediaKey);
  }
  async finalize(actor:AuthenticatedActor,id:PortfolioId,reservationId:string):Promise<MediaOwnerView>{
    await this.owner(actor,id);
    const r=await this.reservation(actor,id,reservationId);
    let m=await this.media(actor,id,r.mediaId);
    if(privateStates.includes(m.state as typeof privateStates[number]))return this.toView(m,false,0);
    if(!['capability_issued','finalizing','committed'].includes(r.state)||
      (r.state!=='committed'&&r.expiresAt.getTime()<=this.now().getTime()))
      throw new MediaDenied('MEDIA_CONFLICT');
    if(r.state==='capability_issued'){
      const claimed=await this.db.collection<UploadReservationRecord>('uploadReservations').updateOne({reservationId,
        portfolioId:id,accountId:actor.accountId,state:'capability_issued'},{$set:{state:'finalizing'}});
      if(claimed.matchedCount!==1)throw new MediaDenied('MEDIA_CONFLICT');
    }
    if(m.state==='intent_issued'){
      await this.db.collection<MediaRecord>('mediaAssets').updateOne({mediaId:m.mediaId,portfolioId:id,
        state:'intent_issued'},{$set:{state:'processing'}});
    }
    m=await this.media(actor,id,m.mediaId);
    if(m.state!=='processing')throw new MediaDenied('MEDIA_CONFLICT');
    const originalKey=`media/${m.mediaId}/original`;
    let original:Uint8Array|null=null;
    try{
      original=await this.store.get(safePrivateMediaKey(m.stagingKey),r.claimedBytes);
      original??=await this.store.get(originalKey,r.claimedBytes);
      if(!original||original.byteLength!==r.claimedBytes)throw new MediaDenied('MEDIA_UNSAFE');
      const verified=await this.processor.normalize(m.kind,m.declaredMimeType,original);
      if(verified.originalBytes!==original.byteLength||verified.variants.length<1||verified.variants.length>3)
        throw new MediaDenied('MEDIA_UNSAFE');
      const variants=verified.variants.map(v=>({kind:v.kind,
        objectKey:m.kind==='resume_pdf'?originalKey:`media/${m.mediaId}/${v.kind}`, 
        bytes:v.bytes.byteLength,sha256:mediaDigest(v.bytes)}));
      const physical=original.byteLength+variants.reduce((total,v)=>
        total+(v.objectKey===originalKey?0:v.bytes),0);
      // Include temporary staging duplicate before creating outputs; never exceed admission.
      if(physical+original.byteLength>r.quotaBytesReserved)throw new MediaDenied('MEDIA_UNSAFE');
      if((await this.media(actor,id,m.mediaId)).state!=='processing')throw new MediaDenied('MEDIA_CONFLICT');
      await this.store.put(originalKey,original);
      for(let i=0;i<verified.variants.length;i++)
        if(variants[i].objectKey!==originalKey)await this.store.put(variants[i].objectKey,verified.variants[i].bytes);
      await this.store.delete(safePrivateMediaKey(m.stagingKey));
      if((await this.media(actor,id,m.mediaId)).state!=='processing')throw new MediaDenied('MEDIA_CONFLICT');
      await this.quota.finalize(this.adapt(actor),reservationId,original.byteLength,physical);
      const updated=await this.db.collection<MediaRecord>('mediaAssets').findOneAndUpdate({
        mediaId:m.mediaId,portfolioId:id,uploadedByAccountId:actor.accountId,state:'processing'},{$set:{
        state:'ready_private',bytesOriginal:original.byteLength,verifiedMimeType:verified.verifiedMimeType,
        sha256:mediaDigest(original),verifiedOriginalKey:originalKey,variants,
        ...(verified.image?{image:verified.image}:{}),...(verified.pdf?{pdf:verified.pdf}:{}),
        verifiedAt:this.now().toISOString()}},{returnDocument:'after'});
      if(!updated)throw new MediaDenied('MEDIA_UNAVAILABLE');
      return this.toView(parseMediaRecord(updated),false,0);
    }catch(e){
      // A privacy erasure can race with decoding/physical writes. Its tombstone wins;
      // this finalizer owns the in-flight cleanup. Quota is released ONLY after verified deletion.
      const removed=await this.db.collection<MediaRecord>('mediaAssets').findOne({mediaId:m.mediaId,
        portfolioId:id,uploadedByAccountId:actor.accountId});
      if(removed?.state==='deletion_pending'&&removed.privacyErasedAt){
        try{
          for(const key of this.objectKeys(removed))await this.store.delete(key);
          const journal=await this.reservation(actor,id,reservationId);
          if(journal.state==='committed')await this.quota.releaseCommitted(this.adapt(actor),id,m.mediaId,
            journal.claimedBytes,journal.quotaBytesReserved,async()=>true);
          else await this.quota.release(this.adapt(actor),reservationId,async()=>true);
          await this.db.collection<MediaRecord>('mediaAssets').updateOne({portfolioId:id,
            mediaId:m.mediaId,state:'deletion_pending'},{$set:{state:'deleted',quotaReleasedAt:this.now().toISOString()}});
        }catch{/* Physically uncertain: retain tombstone and capacity until explicit reconciliation. */}
        throw new MediaDenied('MEDIA_CONFLICT');
      }
      // Unsafe input is cleaned immediately. Provider/DB failure holds reserved or committed capacity.
      if(e instanceof MediaDenied&&e.code==='MEDIA_UNSAFE'){
        const journal=await this.reservation(actor,id,reservationId);
        if(journal.state!=='committed'){
          try{
            for(const key of [m.stagingKey,originalKey,...['display','thumb','pdf'].map(x=>`media/${m.mediaId}/${x}`)])
              if(key)await this.store.delete(safePrivateMediaKey(key));
            await this.quota.release(this.adapt(actor),reservationId,async()=>true);
            await this.db.collection<MediaRecord>('mediaAssets').updateOne({mediaId:m.mediaId,portfolioId:id,
              state:'processing'},{$set:{state:'rejected',rejectionCode:'UNSAFE_FILE'}});
          }catch{throw new MediaDenied('MEDIA_UNAVAILABLE');}
        }
      }
      if(e instanceof MediaDenied)throw e;
      throw new MediaDenied('MEDIA_UNAVAILABLE');
    }
  }
  private toView(m:MediaRecord,draft:boolean,releases:number):MediaOwnerView {
    return {mediaId:m.mediaId,kind:m.kind,state:m.state,name:m.originalNameDisplay??'Untitled upload',
      ...(['intent_issued','rejected'].includes(m.state)&&m.stagingKey?.startsWith('staging/')?
        {reservationId:m.stagingKey.slice('staging/'.length)}:{}),
      bytes:m.bytesOriginal??0,verifiedMime:m.verifiedMimeType??null,createdAt:m.createdAt,
      ...(m.image?{image:m.image}:{}),altText:m.altText??'',decorative:m.decorative??false,
      crop:m.cropPreset??'none',focal:m.focal??{x:0.5,y:0.5},
      referencedByDraft:draft,retainedReleaseReferences:releases,privacyErased:Boolean(m.privacyErasedAt)};
  }
  private recursivelyReferences(value:unknown,mediaId:string,depth=0):boolean {
    if(depth>18||!value||typeof value!=='object')return false;
    if(Array.isArray(value))return value.some(v=>this.recursivelyReferences(v,mediaId,depth+1));
    const data=value as Record<string,unknown>;
    return data.mediaId===mediaId || Object.values(data).some(v=>this.recursivelyReferences(v,mediaId,depth+1));
  }
  private async references(id:PortfolioId,mediaId:MediaId):Promise<{draft:boolean;releases:number;releaseIds:string[]}>{
    const row=await this.db.collection<DraftRecord>('drafts').findOne({portfolioId:id});
    if(!row)throw new MediaDenied('MEDIA_UNAVAILABLE');
    const draft=parseDraftRecord(row);
    const isDraft=draft.mediaRefs.includes(mediaId)||this.recursivelyReferences({profile:draft.profile,
      sections:draft.sections,contentCollections:draft.contentCollections,nodes:draft.nodes},mediaId);
    const raw=await this.db.collection<ReleaseRecord>('releases').find({portfolioId:id})
      .sort({sequence:-1}).limit(maxReferences+1).toArray();
    if(raw.length>maxReferences)throw new MediaDenied('MEDIA_UNAVAILABLE');
    const releaseIds:string[]=[];for(const item of raw){const r=parseReleaseRecord(item);
      if(r.mediaRefs.includes(mediaId)||this.recursivelyReferences(r.payload,mediaId))releaseIds.push(r.releaseId);}
    if(releaseIds.length>3)throw new MediaDenied('MEDIA_UNAVAILABLE');
    return {draft:isDraft,releases:releaseIds.length,releaseIds};
  }
  async list(actor:AuthenticatedActor,id:PortfolioId):Promise<{items:MediaOwnerView[];quota:{usedBytes:number;
    reservedBytes:number;originalFileCount:number;reservedFiles:number;physicalBytes:number};limits:{originalBytes:number;originalFiles:number}}>{
    await this.owner(actor,id,true);
    const docs=await this.db.collection<MediaRecord>('mediaAssets').find({portfolioId:id,
      uploadedByAccountId:actor.accountId}).sort({createdAt:-1}).limit(101).toArray();
    if(docs.length>100)throw new MediaDenied('MEDIA_UNAVAILABLE');
    const items:MediaOwnerView[]=[];
    for(const raw of docs){const doc=parseMediaRecord(raw),refs=await this.references(id,doc.mediaId);
      items.push(this.toView(doc,refs.draft,refs.releases));}
    const u=await this.quota.currentUsage(this.adapt(actor),id);
    if(!u)throw new MediaDenied('MEDIA_UNAVAILABLE');
    return {items,quota:{usedBytes:u.committedBytes,reservedBytes:u.reservedBytes,
      originalFileCount:u.committedOriginalFiles,reservedFiles:u.reservedOriginalFiles,
      physicalBytes:u.committedPhysicalBytes},limits:{originalBytes:15*1048576,originalFiles:30}};
  }
  async approveImage(actor:AuthenticatedActor,id:PortfolioId,mediaId:MediaId,raw:unknown):Promise<MediaOwnerView>{
    const settings=parseImageSettings(raw);const m=await this.media(actor,id,mediaId);
    if(m.kind!=='image'||!privateStates.includes(m.state as typeof privateStates[number])||
      !m.variants.some(v=>v.kind==='display')||m.privacyErasedAt)
      throw new MediaDenied('MEDIA_CONFLICT');
    const updated=await this.db.collection<MediaRecord>('mediaAssets').findOneAndUpdate({portfolioId:id,
      uploadedByAccountId:actor.accountId,mediaId,state:m.state},{$set:{altText:settings.altText,
      decorative:settings.decorative,cropPreset:settings.crop,focal:settings.focal,
      state:'ready_public'}},{returnDocument:'after'});
    if(!updated)throw new MediaDenied('MEDIA_CONFLICT');
    return this.toView(parseMediaRecord(updated),false,0);
  }
  /** Purpose-limited cancel: no committed asset, processing write or unproven physical refund. */
  async cancelIntent(actor:AuthenticatedActor,id:PortfolioId,reservationId:string):Promise<{state:'canceled'}>{
    await this.owner(actor,id);const journal=await this.reservation(actor,id,reservationId);
    const m=await this.media(actor,id,journal.mediaId);
    if(m.state==='deleted'&&journal.state==='released')return {state:'canceled'};
    if(!['intent_issued','rejected','deletion_pending'].includes(m.state)||
      !['reserved','capability_issued','released'].includes(journal.state))
      throw new MediaDenied('MEDIA_CONFLICT');
    if(m.state!=='deletion_pending'){
      const updated=await this.db.collection<MediaRecord>('mediaAssets').updateOne({mediaId:m.mediaId,
        portfolioId:id,uploadedByAccountId:actor.accountId,state:m.state},{$set:{
        state:'deletion_pending',deleteRequestedAt:this.now().toISOString()}});
      if(!updated.matchedCount)throw new MediaDenied('MEDIA_CONFLICT');
    }
    try{
      for(const key of this.objectKeys(m))await this.store.delete(key);
      if(journal.state!=='released')await this.quota.release(this.adapt(actor),reservationId,async()=>true);
      await this.db.collection<MediaRecord>('mediaAssets').updateOne({mediaId:m.mediaId,
        portfolioId:id,state:'deletion_pending'},{$set:{state:'deleted',quotaReleasedAt:this.now().toISOString()}});
      return {state:'canceled'};
    }catch{throw new MediaDenied('MEDIA_UNAVAILABLE');}
  }
  /** Read only allowlisted normalized variants, not the staged or private original object. */
  async ownerBytes(actor:AuthenticatedActor,id:PortfolioId,mediaId:MediaId,variant:string):Promise<{bytes:Uint8Array;mime:string}>{
    const m=await this.media(actor,id,mediaId,true);
    if(!privateStates.includes(m.state as typeof privateStates[number])||m.privacyErasedAt)
      throw new MediaDenied('MEDIA_NOT_FOUND');
    if(variant!=='display'&&variant!=='thumb'&&variant!=='pdf')throw new MediaDenied('MEDIA_INVALID');
    const v=m.variants.find(x=>x.kind===variant);
    if(!v||(m.kind==='resume_pdf')!==(variant==='pdf'))throw new MediaDenied('MEDIA_NOT_FOUND');
    const bytes=await this.store.get(v.objectKey,3*1024*1024);
    if(!bytes||bytes.byteLength!==v.bytes||mediaDigest(bytes)!==v.sha256)throw new MediaDenied('MEDIA_UNAVAILABLE');
    return {bytes,mime:variant==='pdf'?'application/pdf':'image/webp'};
  }
  /** Called ONLY after resolver verifies current active release, live policy and exact portfolio. */
  async publicBytes(portfolioId:PortfolioId,mediaId:MediaId,release:ReleaseRecord,
    variant:string):Promise<{bytes:Uint8Array;mime:string}>{
    if(release.portfolioId!==portfolioId||!release.mediaRefs.includes(mediaId))throw new MediaDenied('MEDIA_NOT_FOUND');
    if(!['display','thumb','pdf'].includes(variant))throw new MediaDenied('MEDIA_INVALID');
    const raw=await this.db.collection<MediaRecord>('mediaAssets').findOne({portfolioId,mediaId,state:'ready_public'});
    if(!raw)throw new MediaDenied('MEDIA_NOT_FOUND');
    const m=parseMediaRecord(raw),v=m.variants.find(x=>x.kind===variant);
    // PDFs stay private until a verified independent scanner/normalizer is installed and approved.
    if(!v||m.privacyErasedAt||m.kind!=='image'||variant==='pdf')throw new MediaDenied('MEDIA_NOT_FOUND');
    const bytes=await this.store.get(v.objectKey,3*1024*1024);
    if(!bytes||bytes.byteLength!==v.bytes||mediaDigest(bytes)!==v.sha256)throw new MediaDenied('MEDIA_UNAVAILABLE');
    return {bytes,mime:'image/webp'};
  }
  async delete(actor:AuthenticatedActor,id:PortfolioId,mediaId:MediaId,privacyErase=false):Promise<{
    state:'deleted'|'deletion_pending';retainedReferences:number;draftReferences:boolean}>{
    const m=await this.media(actor,id,mediaId,true);
    if(privacyErase)requireRecentAuthentication(actor,this.now());
    if(m.state==='deleted')return {state:'deleted',retainedReferences:0,draftReferences:false};
    const refs=await this.references(id,mediaId);
    if(!privacyErase&&(refs.draft||refs.releases))throw new MediaDenied('MEDIA_IN_USE');
    if(!privacyErase&&['intent_issued','uploading','processing'].includes(m.state))
      throw new MediaDenied('MEDIA_CONFLICT');
    if(privacyErase&&!m.privacyErasedAt){
      if(!this.transactions)throw new MediaDenied('MEDIA_UNAVAILABLE');
      const at=this.now().toISOString(),audit=new MongoDurableAuditStore(this.db,this.transactions);
      await audit.runAtomically({eventId:`evt_${randomUUID().replaceAll('-','')}`,
        operationId:randomUUID() as never,kind:'media.erase',accountId:actor.accountId,
        portfolioId:id,createdAt:at,result:'accepted',reasonCode:'OWNER_PRIVACY_ERASED',
        expiresAt:new Date(this.now().getTime()+90*86400_000).toISOString()},async ctx=>{
        const row=await this.db.collection<MediaRecord>('mediaAssets').findOneAndUpdate({
          portfolioId:id,mediaId,uploadedByAccountId:actor.accountId,
          privacyErasedAt:{$exists:false},state:m.state},{$set:{privacyErasedAt:at,
          deleteRequestedAt:at,state:'deletion_pending',
          privacyErasureImpact:{releaseIds:refs.releaseIds,draftReferenced:refs.draft}}},
          {returnDocument:'after',session:ctx?.mongoSession});
        if(!row)throw new MediaDenied('MEDIA_CONFLICT');return true;
      });
    }else if(!privacyErase&&m.state!=='deletion_pending'){
      const changed=await this.db.collection<MediaRecord>('mediaAssets').updateOne({portfolioId:id,
        mediaId,uploadedByAccountId:actor.accountId,state:m.state},{$set:{state:'deletion_pending',
        deleteRequestedAt:this.now().toISOString()}});
      if(!changed.matchedCount)throw new MediaDenied('MEDIA_CONFLICT');
    }
    const current=await this.media(actor,id,mediaId,true);
    const pendingJournal=await this.db.collection<UploadReservationRecord>('uploadReservations').findOne({mediaId,
      portfolioId:id,accountId:actor.accountId});
    if(privacyErase&&!current.bytesOriginal&&pendingJournal?.state==='finalizing'){
      // The active writer must finish or abort before physical quota can be safely refunded.
      return {state:'deletion_pending',retainedReferences:refs.releases,draftReferences:refs.draft};
    }
    // A concurrent draft save or release activation might have introduced new refs since first read.
    const nowRefs=await this.references(id,mediaId);
    if(!privacyErase&&(nowRefs.draft||nowRefs.releases)){
      // Deny access while an uncertain concurrent mutation is reconciled; no physical deletion.
      throw new MediaDenied('MEDIA_IN_USE');
    }
    // Delete EXACT recorded server keys. Never accept filename/path from the caller.
    try{
      for(const key of this.objectKeys(current))await this.store.delete(key);
      const r=pendingJournal;
      if(current.bytesOriginal!==undefined){
        const actual=current.bytesOriginal+current.variants.reduce((sum,v)=>
          sum+(v.objectKey===current.verifiedOriginalKey?0:v.bytes),0);
        await this.quota.releaseCommitted(this.adapt(actor),id,mediaId,current.bytesOriginal,actual,async()=>true);
      }else if(r?.state==='committed'){
        // Metadata may be missing after an interrupted finalize: journal still records actual charge.
        await this.quota.releaseCommitted(this.adapt(actor),id,mediaId,r.claimedBytes,r.quotaBytesReserved,async()=>true);
      }else if(r){
        await this.quota.release(this.adapt(actor),r.reservationId,async()=>true);
      }
      await this.db.collection<MediaRecord>('mediaAssets').updateOne({portfolioId:id,mediaId,
        uploadedByAccountId:actor.accountId,state:'deletion_pending'},{$set:{
        state:'deleted',quotaReleasedAt:this.now().toISOString()}});
      return {state:'deleted',retainedReferences:refs.releases,draftReferences:refs.draft};
    }catch{return {state:'deletion_pending',retainedReferences:refs.releases,draftReferences:refs.draft};}
  }
}
