/** Dependency-free environment gate. MUST run before Zod, providers or network adapters. */
export type AppEnvironment = 'local' | 'test' | 'preview' | 'production';
export type EnvironmentFields = Readonly<Record<string, string | undefined>>;
export class ConfigurationDenied extends Error {
  readonly code = 'UNSAFE_CONFIGURATION';
  readonly reason:string;
  constructor(reason: string) { super(`Unsafe configuration: ${reason}`); this.reason=reason; this.name = 'ConfigurationDenied'; }
}
const sensitivePublicName = /(?:SECRET|PRIVATE|PASSWORD|TOKEN|API[_-]?KEY|CREDENTIAL|MONGODB|DATABASE|GROQ|REDIS|AUTH_)/i;
const forbiddenTestKeys = [
  'AUTH_SECRET','AUTH_GOOGLE_SECRET','AUTH_GITHUB_SECRET','GROQ_API_KEY',
  'REDIS_REST_TOKEN','REDIS_REST_URL','BLOB_READ_WRITE_TOKEN','MEDIA_SECRET_KEY',
  'AWS_ACCESS_KEY_ID','AWS_SECRET_ACCESS_KEY','VERCEL_TOKEN','TURBO_TOKEN',
  'TURNSTILE_SECRET_KEY','PRODUCTION_MONGODB_URI','PRODUCTION_MONGODB_DB',
  'PRODUCTION_STORAGE_KEY','PRODUCTION_GROQ_API_KEY',
];
const forbiddenTestSubstrings = /(?:^|[_-])(prod|production|live|customer|tenantdata|realdata)(?:[_-]|$)/i;
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
const testDatabase = /^gildedin_test_[a-z0-9]{8,50}$/;

const allowedFeatures=new Set(['FEATURE_AI_PLATFORM','FEATURE_UPLOADS_PLATFORM','FEATURE_RSS_SYNC',
  'FEATURE_REGISTRATION','FEATURE_ANALYTICS_PLATFORM']);
export function assertNoPublicSecrets(env: EnvironmentFields): void {
  for (const [name, value] of Object.entries(env)) {
    if (name.startsWith('FEATURE_') && value !== undefined && !allowedFeatures.has(name)) throw new ConfigurationDenied('unknown-feature-flag');
    if (name.startsWith('NEXT_PUBLIC_') && value !== undefined && sensitivePublicName.test(name) && name !== 'NEXT_PUBLIC_TURNSTILE_SITE_KEY') {
      throw new ConfigurationDenied('secret-named-public-build-variable');
    }
  }
}

/** Explicit local MongoDB only. No mongodb+srv, external DNS, alternate socket schemes or credentials. */
export function assertLocalTestMongoUri(uri: string | undefined, databaseName: string | undefined): void {
  if (!databaseName || !testDatabase.test(databaseName) || /(?:prod|production|live)/i.test(databaseName)) {
    throw new ConfigurationDenied('test-database-name');
  }
  if (!uri) return; // in-memory adapters have no Mongo socket
  if (!uri.startsWith('mongodb://') || /[\s,?]/.test(uri.split('/')[2] ?? '')) {
    throw new ConfigurationDenied('test-mongo-scheme-or-multiple-hosts');
  }
  let url: URL;
  try { url = new URL(uri); } catch { throw new ConfigurationDenied('test-mongo-uri'); }
  if (!loopbackHosts.has(url.hostname) || url.username || url.password || !/^\d{2,5}$/.test(url.port) ||
      url.pathname !== `/${databaseName}` || url.search || url.hash) {
    throw new ConfigurationDenied('test-mongo-must-use-isolated-loopback-database');
  }
}

/** Local development may point at a specifically approved TLS-enabled MongoDB Atlas cluster.
 * This grants NO permission in test/preview, and does not authorize production hosting.
 * We never expose the URI in exceptions, logs or frontend properties.
 */
export function approvedLocalMongoUri(uri:string,databaseName:string):boolean {
  return /^mongodb:\/\/(?:127\.0\.0\.1|localhost):27017\/[a-z][a-z0-9_]{2,60}$/.test(uri) &&
    uri.endsWith('/'+databaseName) && !/(?:prod|live|tenant|customer)/i.test(databaseName);
}
export function approvedCloudMongoUri(uri:string,databaseName:string):boolean {
  if(!/^[A-Za-z][A-Za-z0-9_-]{0,99}$/.test(databaseName)||
      /^(?:admin|local|config|test|production)$/i.test(databaseName)||
      /(?:^|[_-])(?:prod|production|live|customer)(?:$|[_-])/i.test(databaseName)||
      !/^[\x21-\x7e]+$/.test(uri)||uri.includes('\\')||uri.includes('#'))return false;
  const srv=uri.startsWith('mongodb+srv://');
  if(!srv&&!uri.startsWith('mongodb://'))return false;
  const authorityStart=srv?'mongodb+srv://'.length:'mongodb://'.length;
  const slash=uri.indexOf('/',authorityStart);
  if(slash<0)return false;
  const authority=uri.slice(authorityStart,slash),at=authority.lastIndexOf('@');
  if(at<=0||at===authority.length-1)return false;
  const credentials=authority.slice(0,at);
  if(!/^[^:@/?#]+:[^@/?#]+$/.test(credentials))return false;
  const hosts=authority.slice(at+1).split(',');
  if(!hosts.length||hosts.length>10||(srv&&hosts.length!==1))return false;
  for(const host of hosts){
    const match=/^([a-z0-9][a-z0-9.-]*\.mongodb\.net)(?::([0-9]{2,5}))?$/i.exec(host);
    if(!match||match[1].includes('..')||match[1].includes('--.')||
        (srv&&match[2])||(!srv&&match[2]!=='27017'))return false;
  }
  const pathAndQuery=uri.slice(slash+1);
  const question=pathAndQuery.indexOf('?');
  const uriDb=(question<0?pathAndQuery:pathAndQuery.slice(0,question));
  if(uriDb&&uriDb!==databaseName)return false;
  const query=question<0?'':pathAndQuery.slice(question+1);
  const params=new URLSearchParams(query);
  for(const [key,val] of params){
    const k=key.toLowerCase();
    if(['tlsinsecure','tlsallowinvalidcertificates','tlsallowinvalidhostnames'].includes(k)&&val.toLowerCase()==='true')return false;
    if(['tls','ssl'].includes(k)&&val.toLowerCase()!=='true')return false;
    if(k==='directconnection'&&val.toLowerCase()==='true')return false;
  }
  if(!srv&&!([...params].some(([key,val])=>['tls','ssl'].includes(key.toLowerCase())&&val.toLowerCase()==='true')))return false;
  return true;
}
export function assertLocalDevelopmentMongoConfiguration(env:Readonly<{APP_ENV?:string;
  MONGODB_URI?:string;MONGODB_DB?:string;APP_LOCAL_CLOUD_MONGO_ALLOWED?:string}>):void{
  if(env.APP_ENV!=='local')throw new ConfigurationDenied('local-mongo-check-requires-local-app');
  if(!env.MONGODB_URI)return;
  if(approvedLocalMongoUri(env.MONGODB_URI,env.MONGODB_DB??''))return;
  if(env.APP_LOCAL_CLOUD_MONGO_ALLOWED!=='true'||
     !approvedCloudMongoUri(env.MONGODB_URI,env.MONGODB_DB??''))
    throw new ConfigurationDenied('cloud-mongo-requires-explicit-local-atlas-approval');
}

/** OAuth origins are exact and credentials must be complete pairs; never infer callback host
 * from a forwarded header or fall back to a library's auto-generated secret.
 */
export function assertOAuthConfiguration(env:EnvironmentFields):void {
  const google=Boolean(env.AUTH_GOOGLE_ID),googleSecret=Boolean(env.AUTH_GOOGLE_SECRET);
  const github=Boolean(env.AUTH_GITHUB_ID),githubSecret=Boolean(env.AUTH_GITHUB_SECRET);
  if(google!==googleSecret||github!==githubSecret)throw new ConfigurationDenied('oauth-provider-pair-required');
  const active=google||github;
  if(env.AUTH_URL && env.AUTH_URL!==env.APP_CANONICAL_ORIGIN)
    throw new ConfigurationDenied('oauth-auth-url-must-match-canonical-origin');
  if(active){
    if(!['local','production'].includes(env.APP_ENV??''))throw new ConfigurationDenied('oauth-not-allowed-in-nonlive-env');
    if(!env.AUTH_SECRET||env.AUTH_SECRET.length<43)throw new ConfigurationDenied('oauth-secret-required');
    if(!env.AUTH_URL||env.AUTH_URL!==env.APP_CANONICAL_ORIGIN)
      throw new ConfigurationDenied('oauth-explicit-callback-origin-required');
    if(!env.MONGODB_URI)throw new ConfigurationDenied('oauth-persistence-required');
  }
}

/** No test can open a provider connection by accident, even when NODE_ENV is changed. */
export function assertIsolatedTestEnvironment(env: EnvironmentFields): void {
  assertNoPublicSecrets(env);
  if (env.APP_ENV !== 'test') throw new ConfigurationDenied('test-mode-requires-explicit-APP_ENV-test');
  if (env.NODE_ENV === 'production' || env.VERCEL === '1' || env.VERCEL_ENV === 'production' || env.GI_ALLOW_PRODUCTION_TESTS) {
    throw new ConfigurationDenied('production-runtime-or-override-in-test');
  }
  if (env.AUTH_URL) throw new ConfigurationDenied('oauth-callback-disabled-in-test');
  if (forbiddenTestKeys.some(name => Boolean(env[name])) || Object.keys(env).some(key =>
      /^(PROD_|PRODUCTION_|LIVE_)/i.test(key) && Boolean(env[key]))) {
    throw new ConfigurationDenied('provider-secret-present-in-test');
  }
  if (env.APP_LOCAL_CLOUD_MONGO_ALLOWED === 'true') throw new ConfigurationDenied('cloud-mongo-disabled-in-tests');
  if (env.MEDIA_PROVIDER && env.MEDIA_PROVIDER !== 'memory') throw new ConfigurationDenied('test-media-must-be-memory');
  if (env.APP_CANONICAL_ORIGIN && env.APP_CANONICAL_ORIGIN !== 'http://localhost:3000') {
    throw new ConfigurationDenied('test-origin-must-be-loopback');
  }
  for (const name of ['FEATURE_AI_PLATFORM','FEATURE_UPLOADS_PLATFORM','FEATURE_RSS_SYNC','FEATURE_REGISTRATION','APP_WILDCARD_ENABLED']) {
    if (env[name] && !['off','false'].includes(env[name])) throw new ConfigurationDenied(`test-feature-must-be-disabled-${name}`);
  }
  assertLocalTestMongoUri(env.MONGODB_URI, env.MONGODB_DB);
}

export function assertNoUnsafeProductionAdapters(env: EnvironmentFields): void {
  assertNoPublicSecrets(env);
  assertOAuthConfiguration(env);
  if (!['local','test','preview','production'].includes(env.APP_ENV ?? '')) throw new ConfigurationDenied('explicit-app-environment-required');
  if (env.APP_ENV === 'test') { assertIsolatedTestEnvironment(env); return; }
  if (env.APP_ENV === 'local') assertLocalDevelopmentMongoConfiguration(env);
  else if (env.APP_LOCAL_CLOUD_MONGO_ALLOWED === 'true')
    throw new ConfigurationDenied('local-cloud-mongo-approval-outside-local');
  if (env.APP_ENV === 'preview' && (
    env.AUTH_SECRET || env.AUTH_GOOGLE_SECRET || env.AUTH_GITHUB_SECRET || env.GROQ_API_KEY || env.MONGODB_URI ||
    env.REDIS_REST_TOKEN || env.BLOB_READ_WRITE_TOKEN || env.APP_WILDCARD_ENABLED === 'true')) {
    throw new ConfigurationDenied('preview-must-have-no-production-connections');
  }
  if (env.APP_ENV === 'production') {
    if (env.APP_CANONICAL_ORIGIN !== 'https://aaroophan.dev' || env.APP_DOMAIN !== 'aaroophan.dev')
      throw new ConfigurationDenied('production-canonical-host');
    if (!env.AUTH_SECRET || env.AUTH_SECRET.length < 43 || !env.MONGODB_URI?.startsWith('mongodb+srv://') ||
        !env.MONGODB_DB || /(?:^test$|^gildedin_test_|prod-test)/i.test(env.MONGODB_DB)) {
      throw new ConfigurationDenied('production-auth-and-database-identity');
    }
    if (!/^[a-f0-9]{40}$/i.test(env.APP_DEPLOY_COMMIT_SHA ?? ''))
      throw new ConfigurationDenied('production-deploy-commit-provenance');
    if (!env.APP_RELEASE_VERSION) throw new ConfigurationDenied('production-release-version');
    if (!env.APP_ZERO_CHARGE_APPROVED || env.APP_ZERO_CHARGE_APPROVED !== 'true')
      throw new ConfigurationDenied('zero-charge-approval-not-recorded');
    // These require human review AND the protected release evidence manifest; booleans alone
    // are not evidence of a provider contract or account control.
    for (const name of ['APP_HOST_ELIGIBILITY_VERIFIED','APP_HOST_TRAINING_OPTOUT_VERIFIED',
      'APP_PROVIDER_NO_OVERAGE_VERIFIED','APP_PRODUCTION_CONFIG_REVIEWED']) {
      if (env[name] !== 'true') throw new ConfigurationDenied('missing-production-provider-approval');
    }
    if (env.VERCEL_GIT_COMMIT_SHA && env.VERCEL_GIT_COMMIT_SHA !== env.APP_DEPLOY_COMMIT_SHA)
      throw new ConfigurationDenied('runtime-commit-mismatch');
    if (env.MEDIA_PROVIDER !== 'approved-object-store') throw new ConfigurationDenied('production-must-not-use-fake-media');
    if (env.APP_WILDCARD_ENABLED === 'true' && env.APP_WILDCARD_TLS_VERIFIED !== 'true')
      throw new ConfigurationDenied('wildcard-not-verified');
    // Provider implementation still refuses to enable optional features until actual gates pass.
    for (const key of ['FEATURE_AI_PLATFORM','FEATURE_UPLOADS_PLATFORM','FEATURE_RSS_SYNC','FEATURE_REGISTRATION']) {
      if (env[key] !== 'off') throw new ConfigurationDenied('production-features-not-yet-authorized');
    }
  }
}
