/** Static regression boundaries for Issue 14. Not a browser, live DB, CDN or host proof. */
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const file=path=>{const absolute=resolve(root,path);if(!existsSync(absolute))throw Error(`Missing ${path}`);
  return readFileSync(absolute,'utf8');};
function must(path,...tokens){const s=file(path);for(const t of tokens)if(!s.includes(t))throw Error(`${path}: missing ${t}`);return s;}
function not(path,...tokens){const s=file(path);for(const t of tokens)if(s.includes(t))throw Error(`${path}: forbidden ${t}`);}
for(const [p,conditions] of Object.entries({
  'src/server/tenancy/page.tsx':['resolveServerPublicPage','publicContentFromRelease','SemanticComposition','publicPageMetadata','findInPublicSearch','IntroHeading','structuredData'],
  'src/server/tenancy/artifact-http.ts':['resolveServerPublicPage','publicContentFromRelease','findInPublicSearch','composeOgSvg','no-store'],
  'src/server/tenancy/crawler.ts':['classifyRequestHost','publicSitemap','no-store','sitemapXml','robotsText'],
  'src/domain/delivery/public-artifacts.ts':['publicContentFromRelease','compilePublicSearch','searchableFields','suppressed','blocked','redactPlan'],
  'src/domain/delivery/seo.ts':['parseCanonicalSlug','sitemapXml','robotsText'],
  'src/domain/delivery/seo-settings.ts':['parseOwnerSeo','readOwnerSeo','indexingEnabled:false'],
  'src/infrastructure/mongodb/publication-workspace.ts':['canonicalJson(previous.seoArtifact)','PUBLISH_NO_CHANGE','/sitemap.xml'],
  'src/infrastructure/mongodb/tenancy-repository.ts':['resolvePublic','publicSitemap','suppressedRoutes','seoArtifact.indexingEnabled'],
  'src/infrastructure/mongodb/repositories.ts':['suppressedContentIds','denied','policy_unavailable'],
  'src/server/delivery/seo-http.ts':['requireApexActor','requiredIfMatch','parseMutationToken','no-store'],
  'src/ui/owner/seo-settings.tsx':['ownerRequest','If-Match','X-Client-Mutation-Id'],
  'src/domain/publishing/compiler.ts':['compilePublicSearch','projectOg','indexingEnabled'],
  'src/ui/delivery/gallery-lightbox.tsx':['use client','showModal','method="dialog"','href={image.url}','onClose'],
  'src/app/robots.txt/route.ts':['dynamic','crawlerRobots'],
  'src/app/sitemap.xml/route.ts':['dynamic','crawlerSitemap'],
  'src/app/api/v1/public/[slug]/search/route.ts':['publicPortfolioSearch','force-dynamic'],
  'src/app/api/v1/public/og/[slug]/route.ts':['publicPortfolioOg','force-dynamic'],
  'src/app/api/v1/public/og/[slug]/[projectSlug]/route.ts':['publicPortfolioOg','force-dynamic'],
  'src/app/api/v1/portfolios/[portfolioId]/draft/seo/route.ts':['getOwnerSeo','putOwnerSeo'],
  'src/app/(public)/[slug]/page.tsx':['publicPage','force-dynamic'],
  'src/app/(public)/[slug]/[...rest]/page.tsx':['publicPage','force-dynamic'],
  'src/app/%5Ftenant/[slug]/page.tsx':['publicPage','force-dynamic'],
  'src/app/%5Ftenant/[slug]/[...rest]/page.tsx':['publicPage','force-dynamic'],
  'tests/unit/issue14-public-delivery.test.ts':['PRIVATE_REFERENCE_SENTINEL_DO_NOT_EXPOSE_14','14.7','14.8'],
  'tests/integration/issue14-delivery.test.ts':['content_item','publicSitemap','changePolicy']}))must(p,...conditions);
not('src/server/tenancy/page.tsx','getOwnedDraft','requireApexActor','ownerRequest','EditorWorkspace','renderToString');
not('src/server/tenancy/artifact-http.ts','getOwnedDraft','findOne(','aggregate(','$regex','rawQuery');
not('src/server/tenancy/crawler.ts','getOwnedDraft','getOwnedRelease','cachedPolicy');
not('src/domain/delivery/public-artifacts.ts','mongodb','next/','eval(','Function(','dangerouslySetInnerHTML');
not('src/server/delivery/seo-http.ts','activeReleaseId=','writePublicRelease');
not('src/infrastructure/mongodb/tenancy-repository.ts','publicSitemapNoPolicy');
if(existsSync(resolve(root,'src/app/robots.ts')))throw Error('Legacy static robots would shadow host-aware robots route.');
console.log('PASS: Issue 14 static public-delivery, privacy, route and owner-SEO boundaries (not live/browser proof).');
