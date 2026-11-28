/** Offline source-level safety gates; complements tests, NEVER substitutes for real provider proof. */
import {existsSync,readFileSync} from 'node:fs';
const read=file=>readFileSync(file,'utf8');
const core=[
  'src/domain/media/contracts.ts','src/infrastructure/mongodb/media-workspace.ts',
  'src/infrastructure/mongodb/quota.ts','src/infrastructure/media/private-store.ts',
  'src/infrastructure/media/processor.ts','src/server/media/http.ts',
  'src/ui/owner/media-library.tsx','src/app/(owner)/dashboard/tools/media/page.tsx',
  'src/app/api/v1/public/media/[slug]/[mediaId]/route.ts',
  'src/app/api/v1/portfolios/[portfolioId]/media/intents/[reservationId]/route.ts',
  'scripts/manage-local-media.mjs'];
const fail=(msg)=>{throw new Error(`Media contract: ${msg}`);};
for(const f of core)if(!existsSync(f))fail(`missing ${f}`);
const has=(f,terms)=>{const s=read(f);for(const term of terms)if(!s.includes(term))fail(`${f} lacks ${term}`);};
has('src/bootstrap/identity-runtime.ts',["env.APP_ENV!=='local'","env.MEDIA_PROVIDER!=='filesystem'",
  "env.FEATURE_UPLOADS_PLATFORM!=='on'",'new LocalPrivateObjectStore','new RestrictiveMediaProcessor']);
has('src/server/config/preflight.ts',["env.APP_ENV === 'production'",'FEATURE_UPLOADS_PLATFORM',"'approved-object-store'"]);
has('src/server/media/http.ts',['requireApexActor(req,true)',"requireApexActor(req,true,'binary')",
  'readBoundedBinary(req)','resolveServerPublicPage','safeMediaResponseHeaders']);
has('src/infrastructure/mongodb/media-workspace.ts',['this.owner(actor,id)','this.quota.reserve',
  'this.quota.finalize','this.quota.releaseCommitted','privacyErasedAt',"state:'deletion_pending'",
  'requireRecentAuthentication','media.erase','parseImageSettings','MEDIA_IN_USE']);
has('src/infrastructure/media/processor.ts',['limitInputPixels','.rotate().resize(','.webp(',
  'conservativePdfScreen','MEDIA_UNAVAILABLE']);
has('src/infrastructure/mongodb/manifest.ts',['uq_owner_media_intent','uq_quota_bucket',
  'privacyErasedAt','quotaReleasedAt']);
has('src/domain/media/contracts.ts',['15*60*1000','nosniff','no-store',
  "default-src 'none'; sandbox",'MEDIA_FILE_LIMIT']);
has('src/infrastructure/media/private-store.ts',['safePrivateMediaKey','private','lstat(path)']);
has('scripts/manage-local-media.mjs',['--approve-local-only','--quiesced',
  'mongodb://127.0.0.1:27017/gildedin_local']);
for(const f of ['src/ui/owner/media-library.tsx','src/domain/media/contracts.ts',
  'src/infrastructure/media/processor.ts']){
  if(/dangerouslySetInnerHTML|new Function\s*\(|\beval\s*\(/.test(read(f)))fail(`unsafe HTML execution in ${f}`);
}
const pkg=JSON.parse(read('package.json')),lock=JSON.parse(read('package-lock.json'));
if(pkg.dependencies.sharp!=='0.34.5'||lock.packages[''].dependencies.sharp!=='0.34.5'||
  lock.packages['node_modules/sharp']?.version!=='0.34.5'||
  !lock.packages['node_modules/sharp']?.integrity)fail('sharp not exactly locked');
console.log(`PASS: ${core.length} media modules, local provider denial, private routing, quarantine and locked normalization checked.`);
