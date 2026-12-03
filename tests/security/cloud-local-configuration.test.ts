import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {approvedCloudMongoUri,approvedLocalMongoUri,assertLocalDevelopmentMongoConfiguration,
  assertNoUnsafeProductionAdapters,assertIsolatedTestEnvironment} from '../../src/server/config/preflight.ts';

// Every URI and credential in this test is invented and is NEVER used to contact a network.
const replica='mongodb://synthetic:example@shard-00-00.dev.mongodb.net:27017,'+
  'shard-00-01.dev.mongodb.net:27017,shard-00-02.dev.mongodb.net:27017/?ssl=true&replicaSet=rs0';
const srv='mongodb+srv://synthetic:example@cluster.dev.mongodb.net/?retryWrites=true';
const loopback='mongodb://127.0.0.1:27017/gildedin_local';
const local={APP_ENV:'local',APP_CANONICAL_ORIGIN:'http://localhost:3000',APP_DOMAIN:'localhost',
  MONGODB_URI:replica,MONGODB_DB:'User',APP_LOCAL_CLOUD_MONGO_ALLOWED:'true',
  FEATURE_REGISTRATION:'on',FEATURE_UPLOADS_PLATFORM:'on',FEATURE_RSS_SYNC:'on',
  FEATURE_AI_PLATFORM:'on',FEATURE_ANALYTICS_PLATFORM:'on'};

test('local development explicitly accepts the supplied-style multi-host TLS Atlas URI and matching database name',()=>{
  assert.equal(approvedCloudMongoUri(replica,'User'),true);
  assert.equal(approvedCloudMongoUri(srv,'gildedin_dev'),true);
  assert.doesNotThrow(()=>assertLocalDevelopmentMongoConfiguration(local));
  assert.doesNotThrow(()=>assertNoUnsafeProductionAdapters(local));
});
test('local cloud URI must be separately operator-authorized and cannot be inferred from NODE_ENV',()=>{
  for(const consent of [undefined,'false','yes'])assert.throws(()=>assertLocalDevelopmentMongoConfiguration({
    ...local,APP_LOCAL_CLOUD_MONGO_ALLOWED:consent}));
  assert.throws(()=>assertLocalDevelopmentMongoConfiguration({...local,
    MONGODB_URI:replica.replace('/?ssl=true','/User?ssl=true'),MONGODB_DB:'another_database'}));
  assert.throws(()=>assertNoUnsafeProductionAdapters({...local,APP_ENV:'preview'}));
});
test('Atlas verification rejects DNS spoofing, credential URLs outside approved TLS hosts and production DB indicators',()=>{
  const tampered=[
    replica.replace('.mongodb.net','.mongodb.net.evil.com'),
    replica.replace('ssl=true','ssl=false'),
    replica.replace('ssl=true','ssl=true&tlsAllowInvalidCertificates=true'),
    replica.replace('ssl=true','ssl=true&tlsAllowInvalidHostnames=true'),
    replica.replace('ssl=true','ssl=true&tlsInsecure=true'),
    replica.replace('ssl=true','ssl=true&directConnection=true'),
    replica.replace('ssl=true','tls=false'),
    replica.replace('ssl=true',''),
    replica.replace('mongodb://','http://'),
    replica.replace('shard-00-01.dev.mongodb.net','127.0.0.1'),
    replica.replace('shard-00-01.dev.mongodb.net','shard-00-01.dev.mongodb.net:27018'),
    replica.replace('/?ssl=true','/other?ssl=true'),
    'mongodb://synthetic:example@localhost:27017/User?ssl=true',
    'mongodb+srv://synthetic:example@cluster.dev.mongodb.net/?tls=false',
    'mongodb+srv://synthetic:example@cluster.dev.mongodb.net:27017/',
  ];
  for(const uri of tampered)assert.equal(approvedCloudMongoUri(uri,'User'),false,uri.replace(/synthetic:example/,'<synthetic>'));
  for(const db of ['production','gildedin_prod','admin','test','customer_db',''])
    assert.equal(approvedCloudMongoUri(replica,db),false);
});
test('isolated test mode and production cannot acquire local cloud permission',()=>{
  const isolation={APP_ENV:'test',APP_CANONICAL_ORIGIN:'http://localhost:3000',APP_DOMAIN:'localhost',
    MEDIA_PROVIDER:'memory',MONGODB_DB:'gildedin_test_12345678',APP_LOCAL_CLOUD_MONGO_ALLOWED:'true'};
  assert.throws(()=>assertIsolatedTestEnvironment(isolation));
  assert.throws(()=>assertNoUnsafeProductionAdapters({...local,APP_ENV:'production'}));
  assert.equal(approvedLocalMongoUri(loopback,'gildedin_local'),true);
  assert.doesNotThrow(()=>assertLocalDevelopmentMongoConfiguration({
    ...local,MONGODB_URI:loopback,MONGODB_DB:'gildedin_local',
    APP_LOCAL_CLOUD_MONGO_ALLOWED:'false'}));
});
test('analytics enabled is recognized while unreviewed feature variable names remain denied',()=>{
  assert.doesNotThrow(()=>assertNoUnsafeProductionAdapters(local));
  assert.throws(()=>assertNoUnsafeProductionAdapters({...local,FEATURE_UNREVIEWED:'on'}));
});
test('Next.js has one /robots.txt handler, without a conflicting metadata robots route',()=>{
  assert.equal(existsSync('src/app/robots.ts'),false);
  assert.equal(existsSync('src/app/robots.txt/route.ts'),true);
  assert.match(readFileSync('src/app/robots.txt/route.ts','utf8'),/crawlerRobots/);
});
test('cloud operator CLI requires an exact database name for writes and has read-only probe mode',()=>{
  const script=readFileSync('scripts/manage-cloud-mongodb.mjs','utf8');
  assert.match(script,/confirmCloudDatabase\(env\.MONGODB_DB/);
  assert.match(script,/db\.command\(\{ping:1\}\)/);
  assert.match(script,/unrelated-collections-in-database/);
  assert.match(script,/if\(command.mode==='check'\)/);
});

test('runtime refuses absent, foreign, or partial cloud schema before serving owner writes',async()=>{
  const {assertCloudDevelopmentDatabaseReady}=await import('../../src/bootstrap/cloud-development-guard.ts');
  const {MONGO_COLLECTIONS}=await import('../../src/infrastructure/mongodb/manifest.ts');
  const fake=(names:string[],marker:unknown)=>({
    listCollections:()=>({toArray:async()=>names.map(name=>({name}))}),
    collection:()=>({findOne:async()=>marker}),
  });
  const quota={bucketId:'global:media',schemaVersion:1,capacityBytes:15728640};
  await assert.rejects(()=>assertCloudDevelopmentDatabaseReady(fake([],null) as never,15728640));
  await assert.rejects(()=>assertCloudDevelopmentDatabaseReady(fake([...MONGO_COLLECTIONS,'unrelated'],quota) as never,15728640));
  await assert.rejects(()=>assertCloudDevelopmentDatabaseReady(fake([...MONGO_COLLECTIONS],null) as never,15728640));
  await assert.rejects(()=>assertCloudDevelopmentDatabaseReady(fake([...MONGO_COLLECTIONS],quota) as never,15728641));
  await assert.doesNotReject(()=>assertCloudDevelopmentDatabaseReady(fake([...MONGO_COLLECTIONS],quota) as never,15728640));
});
