/** Issue 17 source-level contract gate. Not provider, E2E browser, or production evidence. */
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
function file(path){const full=resolve(root,path);
  if(!existsSync(full))throw Error(`Missing Issue 17 source: ${path}`);
  return readFileSync(full,'utf8');}
function has(path,...needles){const s=file(path);
  for(const needle of needles)if(!s.includes(needle))throw Error(`Issue 17 missing '${needle}' in ${path}`);
  return s;}
function forbids(path,...needles){const s=file(path);
  for(const needle of needles)if(s.includes(needle))throw Error(`Issue 17 forbidden '${needle}' in ${path}`);}
has('.env.example','FEATURE_ANALYTICS_PLATFORM=off','APP_ANALYTICS_PRIVACY_VERIFIED=false',
  'APP_TURNSTILE_HOST_VERIFIED=false','APP_REDIS_QUOTA_VERIFIED=false',
  'APP_TRUSTED_IP_HEADER_VERIFIED=false','APP_ZERO_CHARGE_APPROVED=false');
has('src/domain/engagement/contracts.ts','CONTACT_CONSENT_VERSION','CONTACT_RETENTION_MS',
  'parseContactSubmission','parseInteraction','parseDirectoryQuery','publicMetricProjection',
  'PUBLIC_STATS_THRESHOLD');
forbids('src/domain/engagement/contracts.ts','MongoClient','fetch(','localStorage','chatTranscript');
has('src/infrastructure/mongodb/engagement-workspace.ts','getCurrentPublicRelease',
  'contactEnabled','directoryEnabled','publicStatisticsEnabled','this.tx.execute',
  "collection('auditEvents').insertOne",'submissionFingerprint',
  'expiresAt:{$gt:this.now()}','reconcileExpired','recordInteraction','ownerAnalytics',
  'publicStatistics','PUBLIC_STATS_THRESHOLD');
forbids('src/infrastructure/mongodb/engagement-workspace.ts','rawIp','visitorId','sessionReplay','chatTranscript','console.log(');
has('src/infrastructure/engagement/redis-admission.ts','EVAL','createHmac','EXPIRE',
  'contact','analytics','THROTTLED');
forbids('src/infrastructure/engagement/redis-admission.ts','localStorage','visitorEmail:','chatTranscript');
has('src/server/engagement/http.ts','resolveServerPublicPage','sameOrigin','turnstile',
  'siteverify','requireApexActor','readBoundedJson','requireEngagementAdmission',
  'trustedCoarseAddress','CONSENT','publicStats','ownerInbox','ownerAnalytics');
has('src/server/engagement/directory-http.ts','classifyRequestHost','parseDirectoryQuery',
  'searchDirectory','no-store');
has('src/infrastructure/mongodb/tenancy-repository.ts','searchDirectory','directoryEnabled:true',
  'robots','index','resolvePublic','getCurrentPublicRelease');
has('src/domain/publishing/compiler.ts','publicStats','publicStatsMetrics','directoryTags');
has('src/domain/delivery/seo-settings.ts','parsePublicMetrics','parseDirectoryTags',
  'readOwnerSeo');
has('src/server/tenancy/page.tsx','ContactForm','InteractionTracker','publicStatistics',
  'result.contactEnabled','result.publicStatisticsEnabled');
has('src/app/(platform)/page.tsx','searchDirectory(env.APP_CANONICAL_ORIGIN');
has('src/app/(platform)/directory/page.tsx','searchDirectory','parseDirectoryQuery',
  'No eligible','Unlisted');
has('src/ui/delivery/contact-form.tsx','consentAcknowledged','Idempotency-Key',
  'credentials:\'omit\'','Send to owner inbox','turnstile','30 days');
forbids('src/ui/delivery/contact-form.tsx','GildenWidget','chatTranscript','localStorage.',
  'dangerouslySetInnerHTML','innerHTML','sendBeacon');
has('src/ui/delivery/interaction-tracker.tsx','doNotTrack','globalPrivacyControl',
  'credentials:\'omit\'','page_view','project_open','outbound_link_click');
forbids('src/ui/delivery/interaction-tracker.tsx','localStorage.','sessionStorage.','cookie=',
  'fingerprint(', 'sendBeacon','chatTranscript');
has('src/ui/owner/inbox.tsx','EngagementSettings','ownerRequest','DELETE',
  'Export selected message','selected.body','30 days');
forbids('src/ui/owner/inbox.tsx','dangerouslySetInnerHTML','innerHTML');
has('src/ui/owner/analytics.tsx','EngagementSettings','publicStatsMetrics',
  'If-Match','ownerRequest','approximate');
has('src/proxy.ts','tenantEngagement','/api/v1/public/contact',
  '/api/v1/public/interaction','/api/v1/public/statistics');
for(const [path,method] of Object.entries({
  'src/app/api/v1/public/[slug]/contact/route.ts':'postContact',
  'src/app/api/v1/public/contact/route.ts':'postContact',
  'src/app/api/v1/public/[slug]/interaction/route.ts':'postInteraction',
  'src/app/api/v1/public/interaction/route.ts':'postInteraction',
  'src/app/api/v1/public/[slug]/statistics/route.ts':'publicStats',
  'src/app/api/v1/public/statistics/route.ts':'publicStats',
  'src/app/api/v1/portfolios/[portfolioId]/engagement/route.ts':'ownerEngagementSettings',
  'src/app/api/v1/portfolios/[portfolioId]/inbox/route.ts':'ownerInbox',
  'src/app/api/v1/portfolios/[portfolioId]/inbox/[messageId]/route.ts':'ownerInboxDetail',
  'src/app/api/v1/portfolios/[portfolioId]/inbox/[messageId]/export/route.ts':'ownerInboxExport',
  'src/app/api/v1/portfolios/[portfolioId]/analytics/route.ts':'ownerAnalytics',
  'src/app/api/v1/directory/route.ts':'getDirectory',
  'src/app/api/v1/public/directory/route.ts':'getDirectory',
}))has(path,method,"runtime='nodejs'");
has('tests/unit/issue17-engagement.test.ts','17.1','17.5','17.8');
has('tests/integration/issue17-engagement.test.ts','17.1','17.2','17.3','17.4','17.5','17.6','17.7','17.8');
if(existsSync(resolve(root,'src/app/robots.ts')))throw Error('Legacy robots conflicts with the existing host-specific router');
console.log('PASS: Issue 17 static contact, consent, rate, retention, analytics, directory and separation gates (not live/provider proof).');
