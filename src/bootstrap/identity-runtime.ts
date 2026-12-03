/** Official MongoDB Node driver, loaded lazily after strict environment preflight.
 * No network in module initialization. NEVER called from test bootstrap or the browser.
 * A verified transaction-capable tier is required for security-critical multi-record writes.
 */
import {loadServerEnvironment} from '../server/config/server.ts';
import {ConfigurationDenied,approvedCloudMongoUri,assertLocalDevelopmentMongoConfiguration} from '../server/config/preflight.ts';
import {assertCloudDevelopmentDatabaseReady} from './cloud-development-guard.ts';
import type {MongoDatabase} from '../infrastructure/mongodb/driver.ts';
import type {MongoTransactionRunner} from '../infrastructure/mongodb/audit.ts';
import {MongoAuthRepository} from '../infrastructure/mongodb/auth-repository.ts';
import {MongoTenancyRepository} from '../infrastructure/mongodb/tenancy-repository.ts';
import {MongoContentRepository} from '../infrastructure/mongodb/content-repository.ts';
import {MongoMediaWorkspace} from '../infrastructure/mongodb/media-workspace.ts';
import {MongoPublicationWorkspace} from '../infrastructure/mongodb/publication-workspace.ts';
import {MongoGildenWorkspace} from '../infrastructure/mongodb/gilden-workspace.ts';
import {MongoAIContextRepository} from '../infrastructure/mongodb/ai-context.ts';
import {GroqGildenModel} from '../infrastructure/gilden/groq.ts';
import {RedisGildenQuota} from '../infrastructure/gilden/redis-quota.ts';
import {LocalPrivateObjectStore} from '../infrastructure/media/private-store.ts';
import {RestrictiveMediaProcessor} from '../infrastructure/media/processor.ts';
import {resolve} from 'node:path';
interface DriverClient {
  connect():Promise<unknown>;
  close():Promise<void>;
  db(name:string):MongoDatabase;
  startSession():{withTransaction<T>(cb:()=>Promise<T>,options?:Record<string,unknown>):Promise<T>;
    endSession():Promise<void>};
}
interface RuntimeRepositories {identity:MongoAuthRepository;tenancy:MongoTenancyRepository;content:MongoContentRepository;
  db:MongoDatabase;transactions:MongoTransactionRunner;}
let cached:Promise<RuntimeRepositories>|undefined;
async function start():Promise<RuntimeRepositories>{
  const env=loadServerEnvironment();
  if(env.APP_ENV==='test'||env.APP_ENV==='preview'||!env.MONGODB_URI)
    throw new ConfigurationDenied('identity-database-disabled');
  if(env.APP_ENV==='local')assertLocalDevelopmentMongoConfiguration(env);
  // The official driver is an explicit required dependency. Do not open a raw socket, bypass
  // the configured driver or silently use an in-memory database outside isolated tests.
  const {MongoClient}=await import('mongodb');
  const client:DriverClient=new MongoClient(env.MONGODB_URI,{maxPoolSize:5,minPoolSize:0,
    serverSelectionTimeoutMS:3000,connectTimeoutMS:3000,retryWrites:true}) as unknown as DriverClient;
  try{
    await client.connect();
    const db=client.db(env.MONGODB_DB);
    if(env.APP_ENV==='local'&&approvedCloudMongoUri(env.MONGODB_URI,env.MONGODB_DB))
      await assertCloudDevelopmentDatabaseReady(db,env.MEDIA_GLOBAL_SAFE_BYTES);
    const transactionRunner:MongoTransactionRunner={execute:async<T>(cb:(session:unknown)=>Promise<T>):Promise<T>=>{
      const session=client.startSession();
      try {
        return await session.withTransaction(()=>cb(session),{
          readConcern:{level:'snapshot'},writeConcern:{w:'majority'},maxCommitTimeMS:5000});
      }finally{await session.endSession();}
    }};
    return {identity:new MongoAuthRepository(db,transactionRunner),
      tenancy:new MongoTenancyRepository(db,transactionRunner),
      content:new MongoContentRepository(db,transactionRunner),db,transactions:transactionRunner};
  }catch(error){await client.close().catch(()=>{});throw error;}
}
async function loadRuntime():Promise<RuntimeRepositories>{
  cached??=start();
  try{return await cached;}catch(e){cached=undefined;throw e;}
}
export async function requireIdentityRepository():Promise<MongoAuthRepository>{
  return (await loadRuntime()).identity;
}
export async function requireTenancyRepository():Promise<MongoTenancyRepository>{
  return (await loadRuntime()).tenancy;
}


export async function requireContentRepository():Promise<MongoContentRepository>{
  return (await loadRuntime()).content;
}

/** Issue 12: local-only private filesystem until the provider's no-charge and privacy gates pass.
 * No production storage adapter is silently selected; no HTTP handler bootstraps a quota bucket. */
export async function requireMediaWorkspace():Promise<MongoMediaWorkspace>{
  const env=loadServerEnvironment();
  if(env.APP_EMERGENCY_DISABLE_UPLOADS==='true'||env.APP_ENV!=='local'||env.MEDIA_PROVIDER!=='filesystem'||env.FEATURE_UPLOADS_PLATFORM!=='on')
    throw new ConfigurationDenied('media-provider-unverified-or-disabled');
  const runtime=await loadRuntime();
  return new MongoMediaWorkspace(runtime.db,
    new LocalPrivateObjectStore(resolve(process.cwd(),'.gildedin-local-media')),
    new RestrictiveMediaProcessor(),runtime.transactions);
}

/** An injected Next revalidation call is a hint, not a CDN propagation proof. */
export async function requireFeedWorkspace():Promise<import('../infrastructure/mongodb/feed-workspace.ts').MongoFeedWorkspace>{
  const env=loadServerEnvironment(),runtime=await loadRuntime();
  const {MongoFeedWorkspace}=await import('../infrastructure/mongodb/feed-workspace.ts');
  // On production this may only be enabled after egress proof on that exact host.
  // Without it the safe manual metadata path remains usable, never a raw fetch fallback.
  return new MongoFeedWorkspace(runtime.db,runtime.content,{remoteEnabled:
    env.FEATURE_RSS_SYNC==='on'&&env.APP_EMERGENCY_DISABLE_RSS!=='true'&&env.APP_PINNED_EGRESS_VERIFIED==='true'&&
    (env.APP_ENV==='local'||env.APP_ENV==='production')});
}
export async function requirePublicationWorkspace():Promise<MongoPublicationWorkspace>{
  const env=loadServerEnvironment();
  if(!env.AUTH_SECRET)throw new ConfigurationDenied('publication-requires-auth-secret');
  const runtime=await loadRuntime();
  return new MongoPublicationWorkspace(runtime.db,runtime.transactions,env.AUTH_SECRET,
    env.APP_CANONICAL_ORIGIN,{revalidate:async paths=>{
      const {revalidatePath}=await import('next/cache');
      for(const path of [...new Set(paths)].slice(0,60))revalidatePath(path);
      return {verified:false}; // CDN edge, wildcard DNS and external caches remain unproven.
    }});
}

/** Owner settings available even while provider is disabled. Never constructs a provider client. */
export async function requireGildenWorkspace():Promise<MongoGildenWorkspace>{
  const runtime=await loadRuntime();
  return new MongoGildenWorkspace(runtime.db,runtime.transactions);
}
/** Strong no-charge, privacy, proxy and quota checks before ANY provider or Redis request. */
export async function requireGildenRuntime(){
  const env=loadServerEnvironment();
  if(env.APP_EMERGENCY_DISABLE_AI==='true'||env.FEATURE_AI_PLATFORM!=='on'||env.APP_ZERO_CHARGE_APPROVED!=='true'||
    env.APP_GROQ_ZERO_CHARGE_VERIFIED!=='true'||env.APP_GROQ_PRIVACY_VERIFIED!=='true'||
    env.APP_REDIS_QUOTA_VERIFIED!=='true'||env.APP_TRUSTED_IP_HEADER_VERIFIED!=='true'||
    !env.GROQ_API_KEY||!env.GROQ_MODEL_ID||!env.REDIS_REST_URL||!env.REDIS_REST_TOKEN)
    throw new ConfigurationDenied('gilden-provider-unverified-or-disabled');
  return {quota:new RedisGildenQuota(env.REDIS_REST_URL,env.REDIS_REST_TOKEN),
    model:new GroqGildenModel(env.GROQ_API_KEY,env.GROQ_MODEL_ID)};
}

/** Public server services may not import Mongo adapters directly. Reader enforces current
 * policy, active immutable release, content checksum and approval generation. */
export async function readVerifiedGildenContext(
  identity:import('../domain/persistence/ports.ts').VerifiedPublicPortfolio,
  release:import('../domain/persistence/models.ts').ReleaseRecord){
  const runtime=await loadRuntime();
  return new MongoAIContextRepository(runtime.db).getVerifiedCurrentApproved(identity,release);
}

/** Issue 17. Never infer provider readiness from an environment variable being present.
 * Anonymous submit/ingest is withheld until the operator verifies trusted IP headers,
 * Redis atomic admission, zero-charge limits and privacy requirements on the actual host. */
export async function requireEngagementWorkspace(){
  const runtime=await loadRuntime();
  const {MongoEngagementWorkspace}=await import('../infrastructure/mongodb/engagement-workspace.ts');
  return new MongoEngagementWorkspace(runtime.db,runtime.transactions);
}
export async function requireEngagementAdmission(){
  const env=loadServerEnvironment();
  if(env.APP_ZERO_CHARGE_APPROVED!=='true'||env.APP_REDIS_QUOTA_VERIFIED!=='true'||
    env.APP_TRUSTED_IP_HEADER_VERIFIED!=='true'||!env.REDIS_REST_URL||!env.REDIS_REST_TOKEN||!env.AUTH_SECRET)
    throw new ConfigurationDenied('engagement-admission-unverified');
  const {RedisEngagementAdmission}=await import('../infrastructure/engagement/redis-admission.ts');
  return new RedisEngagementAdmission(env.REDIS_REST_URL,env.REDIS_REST_TOKEN,env.AUTH_SECRET);
}

/** Issue 18 live privileged actions. No HTTP handler imports raw Mongo collections. */
export async function requireModerationWorkspace(){
  const runtime=await loadRuntime();
  const {MongoModerationWorkspace}=await import('../infrastructure/mongodb/moderation-workspace.ts');
  return new MongoModerationWorkspace(runtime.db,runtime.transactions);
}

/** Export is in-memory, session-authorized and never staged publicly. Production original
 * media byte export/physical deletion remains blocked until a reviewed private provider exists. */
export async function requireAccountLifecycle(){
  const env=loadServerEnvironment(),runtime=await loadRuntime();
  const {MongoAccountLifecycle}=await import('../infrastructure/mongodb/account-lifecycle.ts');
  const objects=env.APP_ENV==='local'&&env.MEDIA_PROVIDER==='filesystem'?
    new LocalPrivateObjectStore(resolve(process.cwd(),'.gildedin-local-media')):null;
  return new MongoAccountLifecycle(runtime.db,runtime.transactions,objects);
}
