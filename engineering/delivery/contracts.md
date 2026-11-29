# GildedIn public delivery contracts - Issue 14

## Trust and data direction

```
Trusted edge Host -> validated slug/route -> current portfolio control and moderation
          -> activeReleaseId -> immutable release -> bounded public projection
          -> server semantic HTML / canonical metadata / search / OG / sitemap
```

Public services cannot read a draft, private owner account, inbox, editor selection state or old release as fallback. Request-local React `cache()` unifies metadata and page rendering for a single request; this is NOT a persistent authorization cache. Public route responses disable full HTML edge caching and check live policy for every new request. Only truly immutable release payloads may be cached separately, not authorization decisions. No privileged tenant-host APIs or account cookies are authorized.

## Rendering and routing

Canonical URLs are `https://aaroophan.dev/{slug}` with case-normalized path suffixes; verified `{slug}.aaroophan.dev` preserves its visitor navigation form but its metadata always canonicalizes to the apex path. Slug history redirects only to the current owner's safe URL. Pages include released Hero, visible authored sections, finite registered block components, responsive CSS/layout and the dark-blue technical design without requiring JavaScript, AI or WebGL for primary text. Projects expose `/projects` and `/projects/{projectSlug}`. Released experience and references expose landing pages; custom/other sections live in the composition. If no authored visual nodes exist, server-rendered fallback headings and approved item cards still make a readable page. Draft and unknown routes always deny.

Moderation content suppression must be applied to section records, repeater-generated item keys, detail routes, search and public media. A released source binding is not sufficient if current policy suppresses it. If a suppression cannot be reconciled with release source provenance, the policy/release reader denies instead of returning a partially unvetted view.

## Search and SEO

Publishing freezes a bounded `searchArtifact` and `seoArtifact` plus the immutable payload and exact manifest. Public search is re-derived from the same release's approved, visible fields (which also makes current item moderation straightforward), never from an owner draft, prior release, Mongo regex, arbitrary query filter or AI. Query length <=100 characters, maximum 8 bounded tokens and 20 results. Search result URLs must belong to the verified portfolio. The default is **noindex**; owner must explicitly opt into indexing on the private SEO editor, then **publish**. Current `public` visibility, active release and moderation always override indexing eligibility. Unlisted is not private; it is direct-link visible but excluded from sitemaps and indexing.

Each published public page generates bounded title/description, canonical, Open Graph/Twitter and escaped JSON-LD from its matching release. OG defaults are fixed SVG artwork generated at publish and rasterized to PNG when the reviewed `sharp` runtime is available. No user-supplied markup, iframe, executable CSS or remote fetching of images is permitted. Sitemap XML and robots are hostname-aware and dynamically live-policy checked, excluding unlisted/disabled/suppressed entries; tenant aliases are not indexed independently.

## Media and failure policy

Only verified `ready_public` **images** referenced by current release pass public media policy, and specific moderation/erasure revokes them. Public PDF remains blocked pending full scanning. Galleries use ordinary linked HTML images without JavaScript and a small optional native-dialog client island. A missing or unsuitable image shows a neutral unavailable state; it never reads draft media or arbitrary URLs. Server release/policy unavailability fails closed with no sensitive error disclosure. Missing, removed and disabled content responds 404; old stable slugs redirect via safe canonical target. A global 410 is optional and not promised.

## Verification contract

Source/fixture tests confirm stable release selection, cross-tenant denial, publication-only SEO, exact origin, live visibility, content-specific moderation, bounded search, markup escaping and original regression suite. They do NOT prove actual Next.js/React hydration, no-JS browser rendering, assistive technologies, live database transactions, CDN purge or provider eligibility. Those remain BLOCKED in Issue 14 report, Issue 19 provider gates and Issue 20 G-01..G-16 acceptance. No actual external integrations, paid services or production deployment are authorized.
