/** Explicit operator-only Atlas development setup. Never called by tests or app startup.
 * --check uses ping/listCollections/findOne only. --initialize requires explicit exact-db
 * operator confirmation before connecting, and refuses foreign or partial collections.
 */
import {loadServerEnvironment} from '../src/server/config/server.ts';
import {approvedCloudMongoUri,ConfigurationDenied} from '../src/server/config/preflight.ts';
import {applyMongoSchemaAndIndexes,MONGO_COLLECTIONS} from '../src/infrastructure/mongodb/manifest.ts';
import {initializeLocalMediaQuota} from '../src/infrastructure/mongodb/quota.ts';
import {classifyCloudDatabaseInventory,confirmCloudDatabase,parseCloudMongoOperation} from './cloud-mongo-cli.mjs';

const usage='Usage: npm run db:cloud:check OR npm run db:cloud:init (interactive) OR npm run db:cloud:init -- --confirm-db=<exact-MONGODB_DB>';
let command,env;
try{
  command=parseCloudMongoOperation(process.argv.slice(2));
  env=loadServerEnvironment();
  if(env.APP_ENV!=='local'||env.APP_CANONICAL_ORIGIN!=='http://localhost:3000'||
    env.APP_LOCAL_CLOUD_MONGO_ALLOWED!=='true'||!env.MONGODB_URI||
    !approvedCloudMongoUri(env.MONGODB_URI,env.MONGODB_DB)||
    process.env.VERCEL_ENV||process.env.VERCEL||env.APP_ZERO_CHARGE_APPROVED==='true')
    throw new ConfigurationDenied('cloud-dev-operator-scope-required');
  if(command.mode==='initialize'){
    if(env.MEDIA_PROVIDER!=='filesystem'||env.FEATURE_UPLOADS_PLATFORM!=='on')
      throw new ConfigurationDenied('cloud-schema-requires-reviewed-private-local-media');
    if(command.confirmation===null){
      if(!process.stdin.isTTY||!process.stdout.isTTY)
        throw new ConfigurationDenied('cloud-schema-exact-db-confirmation-required');
      const {createInterface}=await import('node:readline/promises');
      const rl=createInterface({input:process.stdin,output:process.stdout});
      try{await confirmCloudDatabase(env.MONGODB_DB,null,{isTTY:true,
        ask:question=>rl.question(question)});}finally{rl.close();}
    }else await confirmCloudDatabase(env.MONGODB_DB,command.confirmation);
  }
}catch(e){
  console.error('BLOCKED: '+(e?.reason??e?.message??'invalid-configuration')+'. '+usage);
  process.exit(2);
}

// No connection is opened before preflight and (when initializing) exact operator consent.
const {MongoClient}=await import('mongodb');
const client=new MongoClient(env.MONGODB_URI,{maxPoolSize:2,minPoolSize:0,
  serverSelectionTimeoutMS:5000,connectTimeoutMS:5000,retryWrites:true});
try{
  await client.connect();
  const db=client.db(env.MONGODB_DB);
  await db.command({ping:1});
  const names=(await db.listCollections({}, {nameOnly:true}).toArray()).map(x=>x.name);
  const marker=names.includes('quotaBuckets')?
    await db.collection('quotaBuckets').findOne({bucketId:'global:media'}):null;
  const inventory=classifyCloudDatabaseInventory(names,MONGO_COLLECTIONS,marker,env.MEDIA_GLOBAL_SAFE_BYTES);
  if(command.mode==='check'){
    const blocked=!['initialized','empty-awaiting-init'].includes(inventory.readiness);
    console.log(JSON.stringify({status:blocked?'BLOCKED':'PASS',operation:'read-only-connection-check',
      connection:'PASS',database:env.MONGODB_DB,collectionCount:names.length,
      recognizedCollections:inventory.recognizedCount,unmanagedCollections:inventory.unmanagedCount,
      readiness:inventory.readiness,schemaInitialized:inventory.schemaInitialized,
      safeToInitialize:inventory.safeToInitialize,didWrite:false}));
    if(blocked)process.exitCode=2;
  }else{
    if(!inventory.safeToInitialize)
      throw new ConfigurationDenied(inventory.readiness==='foreign-collections'?
        'unrelated-collections-in-database':'unrecognized-or-partial-cloud-schema');
    const capacity=env.MEDIA_GLOBAL_SAFE_BYTES;
    if(!Number.isSafeInteger(capacity)||capacity<1024||capacity>15*1048576)
      throw new ConfigurationDenied('cloud-development-media-capacity-must-be-bounded');
    await applyMongoSchemaAndIndexes(db,true);
    await initializeLocalMediaQuota(db,capacity,true);
    console.log(JSON.stringify({status:'PASS',operation:'explicit-cloud-development-schema-init',
      database:env.MONGODB_DB,capacityBytes:capacity,approvedCollectionCount:MONGO_COLLECTIONS.length,
      noUnmanagedCollections:true}));
  }
}catch(e){
  console.error('BLOCKED: cloud database operation failed ('+
    (e instanceof ConfigurationDenied?e.reason:
      typeof e?.code==='number'?'mongodb-error-'+e.code:'connection-or-schema-error')+').');
  process.exitCode=2;
}finally{await client.close();}
