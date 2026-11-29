/** Issue 18 static contract gates. Not a live Mongo/provider, browser or legal compliance proof. */
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
function file(path){const full=resolve(root,path);
  if(!existsSync(full))throw Error(`Missing Issue 18 artifact: ${path}`);
  return readFileSync(full,'utf8');}
function needs(path,...needles){const source=file(path);
  for(const needle of needles)if(!source.includes(needle))throw Error(`Issue 18 missing '${needle}' in ${path}`);
}
function forbids(path,...needles){const source=file(path);
  for(const needle of needles)if(source.includes(needle))throw Error(`Issue 18 unsafe '${needle}' in ${path}`);}
needs('src/domain/moderation/contracts.ts','parseAbuseReport','parseAppeal','parseModerationCommand','parseReportResolution','INVALID_INPUT');
forbids('src/domain/moderation/contracts.ts','MongoClient','localStorage','any);');
needs('src/infrastructure/mongodb/moderation-workspace.ts','requireAdmin','requireRecentAuthentication',
  "collection('auditEvents').insertOne",'this.tx.execute','moderate','submitReport','submitOwnerAppeal',
  'listReports','getReport','resolveReport','auditRead','pendingDeletions','moderationState');
needs('src/infrastructure/mongodb/account-lifecycle.ts','beginDeletion','exportOwned','reconcile','writePortableZip',
  'safePrivateMediaKey','this.tx.execute','securityVersion','session','privacy',"collection('auditEvents').insertOne",
  'this.objects.get','this.objects!.delete');
forbids('src/infrastructure/mongodb/account-lifecycle.ts','setInterval(','setTimeout(','NEXT_PUBLIC_');
needs('src/infrastructure/export-zip.ts','writePortableZip','archiveSha256','archiveJson','crc32');
needs('src/server/moderation/http.ts','sameOrigin','turnstile','siteverify','requireApexActor',
  'readBoundedJson','requireEngagementAdmission','publicReport','adminModerate','adminAudit');
needs('src/server/account/lifecycle-http.ts','requireApexActor','clearSessionCookie',
  'exportOwned','beginDeletion','reconcileDeletion','attachment; filename','private, no-store');
needs('src/infrastructure/engagement/redis-admission.ts',"'report'",'EVAL','THROTTLED');
needs('src/proxy.ts','tenantEngagement','/api/v1/public/report');
needs('src/server/http/headers.ts','turnstileHostVerified','challenges.cloudflare.com');
needs('src/proxy.ts','APP_TURNSTILE_HOST_VERIFIED');
needs('src/app/(platform)/admin/page.tsx','AdminConsole');
needs('src/ui/admin/console.tsx','moderate','loadReports','reconcile');
needs('src/ui/owner/appeal.tsx','ownerRequest');
needs('src/ui/owner/export-deletion.tsx','DELETE MY ACCOUNT','confirmDelete','Download private export ZIP');
needs('src/ui/delivery/report-portfolio.tsx','Report this portfolio','turnstile');
forbids('src/ui/owner/export-deletion.tsx','localStorage','sessionStorage','dangerouslySetInnerHTML');
forbids('src/ui/admin/console.tsx','dangerouslySetInnerHTML','innerHTML');
for(const [path,method] of Object.entries({
  'src/app/api/v1/public/[slug]/report/route.ts':'publicReport',
  'src/app/api/v1/public/report/route.ts':'publicReport',
  'src/app/api/v1/portfolios/[portfolioId]/appeals/route.ts':'ownerAppeal',
  'src/app/api/v1/admin/status/route.ts':'adminStatus',
  'src/app/api/v1/admin/audit/route.ts':'adminAudit',
  'src/app/api/v1/admin/reports/route.ts':'adminReports',
  'src/app/api/v1/admin/reports/[reportId]/route.ts':'adminReportDetail',
  'src/app/api/v1/admin/reports/[reportId]/resolve/route.ts':'adminResolve',
  'src/app/api/v1/admin/portfolios/[portfolioId]/moderation/route.ts':'adminModerate',
  'src/app/api/v1/admin/portfolios/[portfolioId]/content/[contentId]/moderation/route.ts':'adminModerate',
  'src/app/api/v1/accounts/me/export/route.ts':'exportAccount',
  'src/app/api/v1/accounts/me/delete/route.ts':'deleteAccount',
  'src/app/api/v1/admin/deletions/[operationId]/reconcile/route.ts':'reconcileDeletion',
  'src/app/api/v1/admin/deletions/route.ts':'adminDeletions',
}))needs(path,method,"runtime='nodejs'");
needs('tests/unit/issue18-moderation-export.test.ts','18.1','18.8');
needs('tests/integration/issue18-governance.test.ts','18.1','18.9');
for(const s of ['01','02','03','04','05','06','07','08','09','10','11','12']){
  if(!existsSync(resolve(root,'docs/specifications',`${s}-`))) {
    const {readdirSync}=await import('node:fs');
    if(!readdirSync(resolve(root,'docs/specifications')).some(n=>n.startsWith(`${s}-`)))throw Error(`Missing normative source ${s}`);
  }
}
if(existsSync(resolve(root,'src/app/robots.ts')))throw Error('Legacy robots router conflict');
console.log('PASS: Issue 18 static moderation, report, export, suppression and deletion boundaries (not live proof).');
