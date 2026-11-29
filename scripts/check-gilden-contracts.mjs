/** Issue 16 static security surface inventory. This does NOT prove deployment/provider/browser safety. */
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
function read(path){const name=resolve(root,path);if(!existsSync(name))throw new Error(`Missing ${path}`);
  return readFileSync(name,'utf8');}
function has(path,...tokens){const body=read(path);
  for(const token of tokens)if(!body.includes(token))throw new Error(`Missing ${token} in ${path}`);
  return body;}
function lacks(path,...tokens){const body=read(path);
  for(const token of tokens)if(body.includes(token))throw new Error(`Forbidden ${token} in ${path}`);}
has('.env.example','FEATURE_AI_PLATFORM=off','APP_GROQ_ZERO_CHARGE_VERIFIED=false',
  'APP_GROQ_PRIVACY_VERIFIED=false','APP_REDIS_QUOTA_VERIFIED=false',
  'APP_TRUSTED_IP_HEADER_VERIFIED=false');
has('src/domain/gilden/knowledge.ts','parseGildenSettings','parseGildenDraftApprovals',
  'compileGildenSources','parseReleaseGildenSources','validCitationSources','approvedMedia','aiSectionApproved');
has('src/domain/publishing/compiler.ts','gildenSources','gildenFaqs',
  'compileGildenSources','PUBLIC_PDF_SCANNER_NOT_VERIFIED');
has('src/infrastructure/mongodb/ai-context.ts','getVerifiedCurrentApproved',
  'compilerVersion','timingSafeEqual','revocationVersion','deniedSourceIds','parseReleaseGildenSources');
has('src/infrastructure/mongodb/gilden-workspace.ts','configureByPolicyVersion','revoke(',
  'runAtomically','ai.approval.change','revocationVersion','approvalPolicyVersion',
  'getOwnedDraft','putGildenApprovals','contextId','rebuild(');
has('src/infrastructure/mongodb/content-repository.ts','putGildenApprovals','expectedRevision',
  'aiApprovedFieldIds','aiSectionApproved','readOwned');
has('src/infrastructure/mongodb/publication-workspace.ts','MongoGildenWorkspace','rebuild(');
has('src/infrastructure/gilden/redis-quota.ts','ADMIT_LUA','EVAL','visitorPerDay',
  'concurrent','maxSimultaneous','portfolioPerMonth','ttlMonth','ttlDay');
has('src/infrastructure/gilden/groq.ts','api.groq.com','max_tokens:350',
  "tool_choice:'none'",'AbortController','redirect:\'error\'', 'sourceIds');
has('src/domain/gilden/conversation.ts','quota.admit','this.mustMatch(current)','setInterval',
  'AbortSignal.any','validCitationSources','lease.release()');
has('src/server/gilden/http.ts','publicGildenSession','publicGildenChat','safeRemoteAddress',
  'checkSameOrigin','readGildenSession','sseEvent(\'meta\'','sseEvent(\'delta\'',
  "sseEvent('citations'","sseEvent('done'","sseEvent('error'",'stillAllowed()');
has('src/server/gilden/owner-http.ts','requireApexActor','getAiSettings','putAiSettings',
  'postAiRevoke','getAiKnowledgePreview','getAiUsage','readBoundedJson','policyVersion');
has('src/bootstrap/identity-runtime.ts','requireGildenRuntime','readVerifiedGildenContext',
  'APP_GROQ_ZERO_CHARGE_VERIFIED','APP_GROQ_PRIVACY_VERIFIED','APP_REDIS_QUOTA_VERIFIED',
  'APP_TRUSTED_IP_HEADER_VERIFIED');
has('src/proxy.ts','tenantGilden',"path==='/api/v1/public/gilden'",'tenantPublicMedia');
has('src/server/tenancy/page.tsx','publicGildenWidgetSettings','GildenWidget');
has('src/ui/gilden/widget.tsx','showModal()','aria-live','AbortController','safeCitation','credentials:\'same-origin\'');
lacks('src/ui/gilden/widget.tsx','localStorage.','sessionStorage.','dangerouslySetInnerHTML','innerHTML','EventSource(');
lacks('src/infrastructure/mongodb/gilden-workspace.ts','chatTranscript','visitorPrompt','conversationHistory');
for(const [name,method] of [
  ['src/app/api/v1/public/[slug]/gilden/route.ts','publicGildenChat'],
  ['src/app/api/v1/public/[slug]/gilden/session/route.ts','publicGildenSession'],
  ['src/app/api/v1/public/gilden/route.ts','publicGildenChat'],
  ['src/app/api/v1/public/gilden/session/route.ts','publicGildenSession'],
  ['src/app/api/v1/portfolios/[portfolioId]/ai-settings/route.ts','putAiSettings'],
  ['src/app/api/v1/portfolios/[portfolioId]/ai-settings/revoke/route.ts','postAiRevoke'],
  ['src/app/api/v1/portfolios/[portfolioId]/ai-knowledge-preview/route.ts','getAiKnowledgePreview'],
  ['src/app/api/v1/portfolios/[portfolioId]/ai-usage/route.ts','getAiUsage'],
  ['src/app/api/v1/portfolios/[portfolioId]/gilden/draft/route.ts','putGildenDraft']])
  has(name,method,"runtime='nodejs'");
if(existsSync(resolve(root,'src/app/robots.ts')))throw new Error('Legacy robots metadata route shadows dynamic handler');
console.log('PASS: Issue 16 default-off, release/approval, public/owner route, quota and privacy source contracts checked (not provider proof).');
