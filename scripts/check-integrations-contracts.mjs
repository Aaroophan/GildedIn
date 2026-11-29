/** Static Issue 15 proof. Does not assert successful live network/React/browser behavior. */
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
function read(path){const file=resolve(root,path);if(!existsSync(file))throw Error(`Missing ${path}`);
  return readFileSync(file,'utf8');}
function has(path,...tokens){const src=read(path);for(const item of tokens)if(!src.includes(item))
  throw Error(`${path} missing required boundary ${item}`);return src;}
function lacks(path,...tokens){const src=read(path);for(const item of tokens)if(src.includes(item))
  throw Error(`${path} contains forbidden boundary ${item}`);}
has('src/domain/integrations/feed.ts','parseFeedSource','parseSelectedArticles','parseGithubRepo','parseEmbed','safeExternalUrl');
has('src/domain/integrations/xml.ts','doctype','MAX_XML_BYTES','MAX_ELEMENTS','MAX_DEPTH','cleanPreviewText');
has('src/infrastructure/remote/safe-fetch.ts','dnsLookup','lookup:','secureConnect','approvedDns','isPublicAddress','MAX_REMOTE_BYTES','maxRedirects');
lacks('src/infrastructure/remote/safe-fetch.ts','globalThis.fetch(','redirect: \'follow\'','rejectUnauthorized:false');
has('src/infrastructure/mongodb/feed-workspace.ts','getOwnedEditableDraft','syncLeaseUntil','putExternalArticles',
  'putGithubPreviews','configuredSource:record.configuredSource','parseArticleFeed');
has('src/bootstrap/identity-runtime.ts','APP_PINNED_EGRESS_VERIFIED','FEATURE_RSS_SYNC','remoteEnabled');
has('src/domain/publishing/compiler.ts','externalArticles:publicArticles','githubPublicPreviews:githubPreviews',
  'parseSelectedArticles','searchArtifact.documents');
has('src/domain/delivery/public-artifacts.ts','payload.externalArticles','payload.githubPublicPreviews','blocked.has');
has('src/infrastructure/mongodb/publication-workspace.ts','externalArticles','githubPublicPreviews');
has('src/server/integrations/http.ts','requireApexActor(req,mutation)','feedIfMatch','requiredIfMatch',
  'readBoundedJson','private, no-store','X-Robots-Tag','newRequestId');
for(const [route,fn] of Object.entries({'route.ts':'getFeeds','sync/route.ts':'postSync',
  'articles/route.ts':'putReviewedArticles','github-preview/route.ts':'postGithubPreview',
  'github-selection/route.ts':'putGithubSelections'}))
  has(`src/app/api/v1/portfolios/[portfolioId]/feeds/${route}`,fn,"runtime='nodejs'");
has('src/ui/owner/feed-settings.tsx','ownerRequest','If-Match','X-Client-Mutation-Id','Manual entries',
  'source','githubPreview');
has('src/ui/delivery/consent-video-embed.tsx','use client','setConsent(true)','youtube-nocookie',
  'noopener noreferrer');
has('src/server/tenancy/page.tsx','publicContentFromRelease','model.articles','model.githubPreviews',
  'ConsentVideoEmbed');
for(const path of ['src/server/tenancy/page.tsx','src/domain/delivery/public-artifacts.ts',
  'src/domain/publishing/compiler.ts','src/ui/delivery/consent-video-embed.tsx'])
  lacks(path,'boundedRemoteGet','MongoFeedWorkspace','getOwnedDraft','eval(','new Function(');
if(existsSync(resolve(root,'src/app/robots.ts')))throw Error('Issue 14 route conflict: legacy robots.ts must not shadow host-aware endpoint.');
console.log('PASS: Issue 15 static feed-owner, SSRF, release and public-delivery contract checks.');
