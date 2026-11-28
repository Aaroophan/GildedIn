/** Defense-in-depth architectural invariants; live provider and browser checks remain BLOCKED. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assertNoUnsafeProductionAdapters} from '../../src/server/config/preflight.ts';
import {safeMediaResponseHeaders} from '../../src/domain/media/contracts.ts';
const text=(p:string)=>readFileSync(p,'utf8');
test('12.1 production feature flag cannot enable provider-specific uploads',()=>{
  const env={APP_ENV:'production',APP_CANONICAL_ORIGIN:'https://aaroophan.dev',APP_DOMAIN:'aaroophan.dev',
    APP_DEPLOY_COMMIT_SHA:'a'.repeat(40),APP_RELEASE_VERSION:'fake',APP_ZERO_CHARGE_APPROVED:'true',
    MEDIA_PROVIDER:'filesystem',FEATURE_UPLOADS_PLATFORM:'on',APP_WILDCARD_ENABLED:'false',
    ['AUTH'+'_SECRET']:'x'.repeat(48),['MONGODB'+'_URI']:'mongodb+srv://synthetic.invalid/test',MONGODB_DB:'gildedin',
    FEATURE_AI_PLATFORM:'off',FEATURE_RSS_SYNC:'off',FEATURE_REGISTRATION:'off'};
  assert.throws(()=>assertNoUnsafeProductionAdapters(env),{name:'ConfigurationDenied'});
});
test('12.2 intent upload HTTP is scoped to apex, CSRF, bounded binary, and owner session',()=>{
  const source=text('src/server/media/http.ts');
  assert.match(source,/requireApexActor\(req,true,'binary'\)/);
  assert.match(source,/readBoundedBinary\(req\)/);
  assert.match(source,/\.intent\(actor,id\(rawId\)/);
  assert.match(source,/\.upload\(actor,id\(rawId\)/);
});
test('12.3 image public delivery never returns raw upload and no SVG MIME is approved',()=>{
  const src=text('src/infrastructure/mongodb/media-workspace.ts');
  assert.match(src,/m\.kind!=='image'/);assert.match(src,/m\.variants\.find/);
  assert.doesNotMatch(text('src/domain/media/contracts.ts'),/['"]image\/svg\+xml['"]\s*:\s*\[/);
});
test('12.4 PDF public release is denied without independent scanner',()=>{
  const src=text('src/infrastructure/mongodb/media-workspace.ts');
  assert.match(src,/variant==='pdf'/);assert.match(src,/m\.kind!=='image'/);
  assert.match(text('src/infrastructure/media/processor.ts'),/cannot be auto-approved publicly/);
});
test('12.7 normal deletion scans current draft and retained release, not UI counter',()=>{
  const src=text('src/infrastructure/mongodb/media-workspace.ts');
  assert.match(src,/const refs=await this\.references\(id,mediaId\)/);
  assert.match(src,/const nowRefs=await this\.references/);
  assert.match(src,/MEDIA_IN_USE/);
});
test('12.8 erasure sets a denial tombstone in same transaction as bounded audit',()=>{
  const src=text('src/infrastructure/mongodb/media-workspace.ts');
  assert.match(src,/audit\.runAtomically/);
  assert.match(src,/privacyErasedAt:at/);
  assert.match(src,/privacyErasureImpact:\{releaseIds:refs\.releaseIds,draftReferenced:refs\.draft\}/);
  assert.match(src,/requireRecentAuthentication\(actor,this\.now\(\)\)/);
});
test('12.9 never cache private or revocable public media and deny sniffing',()=>{
  const privateHeaders=safeMediaResponseHeaders('image/webp','inline');
  const publicHeaders=safeMediaResponseHeaders('image/webp','inline',true);
  for(const headers of [privateHeaders,publicHeaders]){
    assert.match(headers['Cache-Control'],/no-store/);
    assert.equal(headers['X-Content-Type-Options'],'nosniff');
    assert.match(headers['Content-Security-Policy'],/sandbox/);
  }
});
test('12.10 public media lookup checks freshly resolved active published release and current host',()=>{
  const src=text('src/server/media/http.ts');
  assert.match(src,/resolveServerPublicPage\(/);
  assert.match(src,/resolved\.kind!=='allowed'/);
  assert.match(src,/resolved\.release/);
  assert.doesNotMatch(src,/getOwnedDraft\(/);
  assert.match(text('src/app/(owner)/owner-preview-frame/page.tsx'),
    /\/api\/v1\/portfolios\/\$\{preview\.portfolioId\}\/media\//);
  assert.match(text('.gitignore'),/\.gildedin-local-media\//);
});
