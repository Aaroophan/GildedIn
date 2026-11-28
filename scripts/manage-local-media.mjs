/** Operator-only local media quota setup and explicitly quiesced cleanup.
 * NEVER connect to arbitrary MongoDB hostnames or run this against customer data.
 */
import {resolve} from 'node:path';
import {initializeLocalMediaQuota,MongoMediaQuotaRepository} from '../src/infrastructure/mongodb/quota.ts';
import {applyMongoSchemaAndIndexes} from '../src/infrastructure/mongodb/manifest.ts';
import {LocalPrivateObjectStore} from '../src/infrastructure/media/private-store.ts';
const setup=process.argv.length===3&&process.argv[2]==='--approve-local-only';
const cleanup=process.argv.length===4&&process.argv[2]==='--reconcile-expired'&&process.argv[3]==='--quiesced';
const dbName='gildedin_local';
const uri='mongodb://127.0.0.1:27017/gildedin_local';
const env=process.env;
if((!setup&&!cleanup)||env.APP_ENV!=='local'||env.APP_CANONICAL_ORIGIN!=='http://localhost:3000'||
  env.MEDIA_PROVIDER!=='filesystem'||env.FEATURE_UPLOADS_PLATFORM!=='on'||env.MONGODB_URI!==uri||
  env.MONGODB_DB!==dbName||env.VERCEL_ENV||env.APP_ZERO_CHARGE_APPROVED==='true'){
  console.error('BLOCKED: explicitly approved local-only media operation, local URI, and no hosted deployment required.');
  process.exit(2);
}
const capacity=Number(env.MEDIA_GLOBAL_SAFE_BYTES??15*1048576);
if(!Number.isSafeInteger(capacity)||capacity<1024||capacity>15*1048576){
  console.error('BLOCKED: conservative local global quota must be 1 KiB to 15 MiB.');process.exit(2);
}
let MongoClient;try{({MongoClient}=await import('mongodb'));}catch{
  console.error('BLOCKED: official mongodb dependency is not installed.');process.exit(2);
}
const client=new MongoClient(uri,{directConnection:true,maxPoolSize:2,serverSelectionTimeoutMS:2500,
  connectTimeoutMS:2500,retryWrites:false});
try{
  await client.connect();const db=client.db(dbName);
  if(setup){await applyMongoSchemaAndIndexes(db,true);
    await initializeLocalMediaQuota(db,capacity,true);
    console.log(JSON.stringify({status:'PASS',scope:'local-only',operation:'initialize-quota',
      capacityBytes:capacity,provider:'local-private-filesystem',publicUploadsEnabled:false}));
  }else{
    const store=new LocalPrivateObjectStore(resolve(process.cwd(),'.gildedin-local-media'));
    const quota=new MongoMediaQuotaRepository(db);
    const cleaned=[];
    // Explicit quiescence is mandatory: in-progress writes cannot race this maintenance path.
    const count=await quota.reconcileExpired(new Date(),async reservationId=>{
      const ledger=await db.collection('quotaBuckets').findOne({bucketId:'global:media'});
      const lease=ledger?.leases?.[reservationId];if(!lease||lease.state!=='reserved')return false;
      const journal=await db.collection('uploadReservations').findOne({reservationId});
      if(!journal||!['reserved','capability_issued'].includes(journal.state))return false;
      const asset=await db.collection('mediaAssets').findOne({mediaId:lease.mediaId,portfolioId:lease.portfolioId});
      if(asset&&['processing','ready_private','ready_public'].includes(asset.state))return false;
      const keys=[`staging/${reservationId}`,...['original','display','thumb','pdf'].map(x=>`media/${lease.mediaId}/${x}`)];
      try{for(const key of keys)await store.delete(key);cleaned.push({reservationId,mediaId:lease.mediaId,
        portfolioId:lease.portfolioId});return true;}catch{return false;}
    });
    for(const entry of cleaned){await db.collection('mediaAssets').updateOne({
      mediaId:entry.mediaId,portfolioId:entry.portfolioId,state:{$in:['intent_issued','rejected','deletion_pending']}},
      {$set:{state:'deleted',quotaReleasedAt:new Date().toISOString()}});}
    console.log(JSON.stringify({status:'PASS',scope:'local-only',operation:'reconcile-expired',
      releasedReservations:count,physicalCleanupAttempted:cleaned.length,otherLeasesHeldSafely:true}));
  }
}catch(e){console.error(`BLOCKED: local media operation failed (${e?.code??e?.name??'provider-unavailable'}).`);
  process.exitCode=2;
}finally{await client.close();}
