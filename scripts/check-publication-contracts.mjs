/** Issue 13: static source-contract checks, supplemental to synthetic API/persistence tests.
 * These are NOT proof of actual MongoDB, CDN, browser, OAuth or policy deployments. */
import fs from 'node:fs';
const root=new URL('../',import.meta.url);
const get=(path)=>fs.readFileSync(new URL(path,root),'utf8');
const must=(path,patterns)=>{
  const s=get(path);for(const [pattern,meaning] of patterns)if(!pattern.test(s))throw new Error(`PUBLICATION_CONTRACT: ${path}: ${meaning}`);
  return s;
};
const routes={
 'publish/route.ts':'POST',
 'publish/validate/route.ts':'POST',
 'publications/[operationId]/route.ts':'GET',
 'publications/[operationId]/recheck/route.ts':'POST',
 'releases/route.ts':'GET',
 'releases/[releaseId]/route.ts':'GET',
 'releases/[releaseId]/restore-draft/route.ts':'POST'};
for(const [relative,verb] of Object.entries(routes))must(`src/app/api/v1/portfolios/[portfolioId]/${relative}`,
  [[new RegExp(`export async function ${verb}\\(`),`${verb} missing`],[/optionsDenied/,`OPTIONS must deny preflight`]]);
must('src/server/publication/http.ts',[[/requireApexActor\(req,true\)/,'CSRF + owner mutation guard'],
  [/requireApexActor\(req,false\)/,'owner read guard'],[/requiredIfMatch|expectedRevision\(req\)/,'revision precondition'],
  [/idempotency-key/,'idempotent publish header'],[/x-client-mutation-id/,'idempotent restore header'],
  [/no-store/,'private noncacheable APIs'],[/noindex/,'draft indexing denial']]);
must('src/infrastructure/mongodb/publication-workspace.ts',[[/cleanupTerminalPrepared/,'failed-prep recovery'],
  [/createHmac\('sha256'/,'hashed idempotency key'],[/compilePublishRelease/,'release compiler'],
  [/runAtomically/,'durable audited activation'],[/expectedDraftRevision/,'draft revision guard'],
  [/lastActivatedOperationId/,'lost-ack pointer repair'],[/prune\(/,'three-release cleanup'],
  [/restorableContent/,'release-only restoration'],[/confirmation!=='RESTORE_DRAFT'/,'explicit confirmation']]);
must('src/infrastructure/mongodb/repositories.ts',[[/releaseMaintenanceVersion/,'retention fence'],
  [/publicationFence/,'draft/media activation write fence'],[/moderationPolicies/,'live moderation'],
  [/aiContexts/,'stale AI context invalidation'],[/activeReleaseId:p\.releaseId/,'atomic pointer update']]);
must('src/domain/publishing/compiler.ts',[[/projectEligibleContent/,'public-positive projection'],
  [/compileComposition/,'semantic compilation'],[/utf8ByteCount\(canonicalJson\(payload\)\)/,'exact canonical bytes'],
  [/publishedReleaseBytes/,'100 KiB limit'],[/privacyErasedAt/,'erased media rejection'],
  [/ready_public/,'public media readiness'],[/restoreSource/,'release only restore source']]);
must('src/app/(owner)/dashboard/tools/[tool]/page.tsx',[[/PublicationManager/,'owner publication UI']]);
must('src/app/(owner)/dashboard/portfolios/[portfolioId]/releases/[releaseId]/page.tsx',
  [[/requireOwnerPage/,'historical owner gate'],[/force-no-store/,'no public cache'],[/index:false/,'no indexing']]);
const media=must('src/domain/publishing/compiler.ts',[[/m\.kind==='image'/,'image-only public media']]);
if(media.includes("m.kind==='resume_pdf'&&m.pdf?.parseOk"))throw new Error('PUBLICATION_CONTRACT: structurally screened PDF was promoted publicly');
const report=get('tests/integration/issue13-publication.test.ts');
for(const expected of ['13.1','13.2','13.3','13.4','13.5','13.6','13.7','13.9','13.10'])
  if(!report.includes(expected))throw new Error(`PUBLICATION_CONTRACT: missing ${expected} regression`);
console.log('PASS: Issue 13 static publication contract inventory (not live-provider evidence)');
