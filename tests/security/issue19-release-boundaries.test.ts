import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assertNoUnsafeProductionAdapters} from '../../src/server/config/preflight.ts';
import {makeSecurityHeaders} from '../../src/server/http/headers.ts';
import {auditProductionRelease} from '../../scripts/check-deployment-contracts.mjs';
import {validateCandidateUrl} from '../../scripts/validate-deployment-url.mjs';
import {hostProbeTargets,validatePublicTenantLabel} from '../../scripts/probe-public-hosts.mjs';
const text=(p:string)=>readFileSync(p,'utf8');
const approvedFake=()=>({APP_ENV:'production',APP_CANONICAL_ORIGIN:'https://aaroophan.dev',APP_DOMAIN:'aaroophan.dev',
 APP_DEPLOY_COMMIT_SHA:'a'.repeat(40),APP_RELEASE_VERSION:'synthetic-check',APP_ZERO_CHARGE_APPROVED:'true',
 APP_HOST_ELIGIBILITY_VERIFIED:'true',APP_HOST_TRAINING_OPTOUT_VERIFIED:'true',
 APP_PROVIDER_NO_OVERAGE_VERIFIED:'true',APP_PRODUCTION_CONFIG_REVIEWED:'true',MEDIA_PROVIDER:'approved-object-store',
 ['AUTH'+'_SECRET']:'x'.repeat(50),['MONGODB'+'_URI']:'mongodb+srv://synthetic.invalid/gildedin',MONGODB_DB:'gildedin',
 FEATURE_AI_PLATFORM:'off',FEATURE_UPLOADS_PLATFORM:'off',FEATURE_REGISTRATION:'off',FEATURE_RSS_SYNC:'off'});
test('19.2 synthetic fully attested production-shaped input passes pure config only, no connections',()=>{
 assert.doesNotThrow(()=>assertNoUnsafeProductionAdapters(approvedFake()));
});
for(const flag of ['APP_ZERO_CHARGE_APPROVED','APP_HOST_ELIGIBILITY_VERIFIED','APP_HOST_TRAINING_OPTOUT_VERIFIED',
  'APP_PROVIDER_NO_OVERAGE_VERIFIED','APP_PRODUCTION_CONFIG_REVIEWED'] as const) test(`19.1/2 refuses missing ${flag}`,()=>{
 const env:any=approvedFake();delete env[flag];assert.throws(()=>assertNoUnsafeProductionAdapters(env),{name:'ConfigurationDenied'});
});
test('19.2 deployment source SHA must match trusted Vercel provenance when present',()=>{
 const env:any=approvedFake();env.VERCEL_GIT_COMMIT_SHA='b'.repeat(40);
 assert.throws(()=>assertNoUnsafeProductionAdapters(env),{name:'ConfigurationDenied'});
 env.VERCEL_GIT_COMMIT_SHA='a'.repeat(40);assert.doesNotThrow(()=>assertNoUnsafeProductionAdapters(env));
});
test('19.2 production cannot use filesystem, memory media, test DB or accidental preview provider',()=>{
 for(const change of [{MEDIA_PROVIDER:'filesystem'},{MEDIA_PROVIDER:'memory'},
   {MONGODB_DB:'gildedin_test_12345678'}, {APP_ENV:'preview'}]){
  assert.throws(()=>assertNoUnsafeProductionAdapters({...approvedFake(),...change}),{name:'ConfigurationDenied'});
 }
});
test('19.6 checked in release workflow blocks untrusted or unaudited promotions',()=>{
 const release=text('.github/workflows/release-production.yml'),ci=text('.github/workflows/verify.yml');
 assert.deepEqual(auditProductionRelease(release,ci),[]);
 for(const changed of [release.replace('workflow_dispatch:','push:'),
   release.replace('github.ref_protected == true','github.ref_protected == false'),
   release.replace('vercel deploy --prebuilt --prod --skip-domain','vercel deploy --prod'),
   release.replace('vercel promote "$CANDIDATE_URL"','vercel promote other-deployment'),
   release.replace('environment: production','environment: preview')])
  assert.ok(auditProductionRelease(changed,ci).length>0);
 assert.ok(auditProductionRelease(release,ci+'\n- run: echo ${{ secrets.FAKE_SECRET }}').length>0);
});
test('19.6 Vercel config explicitly disables all automatic Git deployments',()=>{
 assert.equal(JSON.parse(text('vercel.json')).git.deploymentEnabled,false);
});
test('19.6 allow only exact production-target provider staging URLs',()=>{
 assert.equal(validateCandidateUrl('https://my-preview-abcd.vercel.app'),'https://my-preview-abcd.vercel.app');
 for(const v of ['http://staged.vercel.app','https://evil.com','https://vercel.app',
  'https://staged.vercel.app.evil.com','https://x@staged.vercel.app','https://staged.vercel.app/path',
  'https://staged.vercel.app/?token=1','https://staged.vercel.app:8443','https://staged.vercel.app#x'])
  assert.throws(()=>validateCandidateUrl(v));
});
test('19.3 read-only host checker cannot probe an attacker domain or reserved tenant',()=>{
 const items=hostProbeTargets('dev-professional-2026','my-old-name');
 assert.deepEqual(items.map(x=>x.host),['aaroophan.dev','www.aaroophan.dev',
  'dev-professional-2026.aaroophan.dev','gildedin-unknown-tenant-19.aaroophan.dev','my-old-name.aaroophan.dev']);
 for(const name of ['api','admin','www','evil.com','-invalid','abc-','ab','a'.repeat(31),'../../evil',
  'a'.repeat(3)+'--'+'b'])assert.throws(()=>validatePublicTenantLabel(name));
});
test('19.4 TLS flags never activate HSTS before verified edge config',()=>{
 const nonce='AAAAAAAAAAAAAAAAAAAAAAAA';
 assert.equal(makeSecurityHeaders('public',{nonce}).hasOwnProperty('Strict-Transport-Security'),false);
 assert.equal(makeSecurityHeaders('public',{nonce,verifiedTls:true,hostReadyForSubdomains:false})['Strict-Transport-Security'],'max-age=300');
 assert.equal(makeSecurityHeaders('public',{nonce,verifiedTls:true,hostReadyForSubdomains:true})['Strict-Transport-Security'],'max-age=300; includeSubDomains');
});
test('19.7 no public cache or auth bypass is enabled in checked-in runtime',()=>{
 assert.match(text('src/proxy.ts'),/publicCacheApproved:false/);
 assert.match(text('next.config.ts'),/no-store/);
 assert.match(text('src/app/(public)/[slug]/page.tsx'),/force-dynamic/);
 assert.match(text('src/app/api/v1/public/media/[slug]/[mediaId]/route.ts'),/force-dynamic/);
});
test('19.8 runtime feature kill switches are wired in the actual consumer boundaries',()=>{
 assert.match(text('src/auth.ts'),/APP_EMERGENCY_DISABLE_REGISTRATION/);
 assert.match(text('src/bootstrap/identity-runtime.ts'),/APP_EMERGENCY_DISABLE_UPLOADS/);
 assert.match(text('src/bootstrap/identity-runtime.ts'),/APP_EMERGENCY_DISABLE_RSS/);
 assert.match(text('src/bootstrap/identity-runtime.ts'),/APP_EMERGENCY_DISABLE_AI/);
 assert.match(text('src/server/gilden/http.ts'),/APP_EMERGENCY_DISABLE_AI/);
 assert.match(text('src/server/tenancy/page.tsx'),/APP_EMERGENCY_DISABLE_CINEMATIC/);
});
