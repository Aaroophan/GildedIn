# Issue 14 - source implementation and observed verification evidence

**Date:** 2026-11-29. **Source:** user-supplied `GildedIn.zip` (sanitized extraction); `13-implementation-plan.md`. **Authority:** unchanged docs 01-12. **Decision: NO-GO** for production. This report is an implementation/test handoff, not proof of full Issue 14 closure.

## What was observed

- Before Issue 14, the known Issue 13 project had 478 passing synthetic/regression tests. The new source uses existing modules rather than introducing a new deployment/service.
- Run: `npm run verify:issue14:offline` -> **PASS 492 tests; 0 failures; 0 skips** (478 prior regressions + 8 new unit + 6 fake-Mongo integration checks). Requirements inventory, module-import restrictions, source secret checks, license/supply-chain/CI static policies and public-delivery contract checks passed. `npm run typecheck:domain` passed. TypeScript syntax parsing found **218 TS/TSX source files and 0 syntax errors**.
- A synthetic two-owner database established no publication before explicit Publish, stable active release in public read decisions, and denial of cross-tenant SEO draft writes. A published/approved project could be resolved at its canonical detail route, while the same unapproved item and a forged cross-tenant route remained inaccessible.
- SEO metadata changes were private until republished. A metadata-only Publish correctly creates a new immutable release when search/SEO changes even if content/layout bytes are unchanged. An unlisted transition removed sitemap eligibility without rewriting the release. A warmed public read stopped serving once owner disable was active.
- Synthetic item-level moderation removed an already published project from detail, cards and search without deleting or mutating the immutable release. Pure public projection/unit tests included a private sentinel, prohibited search fields, bounded hostile queries, OG/XML escaping, invalid paths and unknown future renderer version.
- Public server source contains the composition renderer, canonical metadata, escaped JSON-LD, public SEO/OG/search endpoints, host-specific robots/sitemaps, and an optional native-gallery client island. These server components have passed syntax and static boundary checks, **not** an actual browser/Next.js SSR execution. No secrets or customer records used; the inherited private `.env` and original personal media were excluded from the deliverable.

## Sub-issue matrix

| Sub-issue | Implemented source behavior | Local evidence | Blocked / partial acceptance |
| --- | --- | --- | --- |
| 14.1 | Release-only server first home, Hero fallback and semantic composition; one request-local release | Synthetic live-read/SSR static | Real Next SSR, no-JS and host deployment |
| 14.2 | Released section anchors/nav; finite registry, responsive sections and grouped cards | Static composer, previous component tests | Browser keyboard/screen-reader/custom block interactions |
| 14.3 | Shareable project detail, case-study rich text, released images and native dialog with no-JS link | Fake Mongo project/slug, safe media static | Real image service, dialog focus, 400% zoom, mobile galleries |
| 14.4 | Released experience/reference landing pages and other published sections, item-level consent/moderation | Private sentinel/moderation tests | Real browser; no independent experience/reference item URL introduced |
| 14.5 | Owner private SEO editor; explicit indexing; published canonical, JSON-LD, Twitter/OG default art | SEO-only publication and output escaping | Actual raster/Next metadata, approved custom OG media override not implemented |
| 14.6 | Host-aware live robots and sitemap, current visibility and moderation, noindex aliases | XML/host and live policy fake tests | Actual CDN, wildcard DNS/TLS and crawler acceptance |
| 14.7 | Bounded, release-derived search and public JSON endpoint with field search opt-out | Private sentinel, hostile query and moderation checks | Real throughput/browser/index eligibility checks |
| 14.8 | Safe alias redirect, 404 for unknown/unpublished/removed/disabled, live revocation | Tenant/policy regression and warm-cache tests | Real edge and cache propagation; optional 410 not implemented |
| 14.9 | Semantically meaningful HTML, deferred scene, lightweight optional gallery/client interaction and CSS fallback | Static isolation and previously verified source tests | Actual Lighthouse LCP/INP/CLS, JavaScript-off, GPU-off and manual a11y |
| 14.10 | New cross-tenant security and SEO tests plus existing threat regressions | 492 passing local tests | Real Chrome/Firefox/mobile, server HTML/cookies/CSP and CDN warm revocation |

All sub-issues have implementation source artifacts, but **none is marked fully release-closed** while mandatory browser, database, edge, provider or accessibility evidence is unavailable. Plan 14.4, 14.5, 14.9 and 14.10 remain explicitly PARTIAL at local source/evidence level where called out in the status ledger. The exact requirements and tests per sub-issue are carried in `issue-14-status.json`.

## Unresolved security and release gates

1. **BLOCKED:** Real Next 16/React 19 build, hydration, CSP nonce propagation, social image raster, install/lock review of package dependencies, full app typecheck, no-JS HTML and browser accessibility. Several referenced runtime integrations (MongoDB, Auth.js, optional visual libraries) were never installed/locked in previous issues and were not fabricated in this update.
2. **BLOCKED:** Real MongoDB transaction/write atomicity and stale revision concurrency; real OAuth callback, cookie host scope and sibling-subdomain CSRF; both actual hostnames on DNS/TLS; host/CDN cache revocation and propagation after mutable visibility or moderation changes.
3. **BLOCKED:** Managed image storage under the absolute zero-charge rule, full public PDF scanning/authorization, provider content/data processing and AI training opt-out evidence, licensing audit and live operational/legal review. AI remains default-off and not required for the public renderer.
4. **BLOCKED:** Browser keyboard/focus/zoom, mobile and screen reader, no-WebGL, slow device, layout shifts, performance budgets (Lighthouse and LCP/INP/CLS), SEO crawler observability, external OG images, full host alias redirect proof. None of those are claimed PASS.
5. **OPEN SPEC-CONFLICT-001:** source 02 draft 409 revision conflict versus conditional-header 412 in source 06/ADR-032. Issue 14 does not redefine this contract; owner SEO operations use the already existing 409 typed domain-conflict behavior. No source spec edited.
6. **Explicit boundaries:** 410 is optional per Issue 14.8 and absent; per-experience/per-reference standalone item URLs are not invented without route design; owner-supplied OG artwork needs approved safe image workflow, so only deterministic defaults implemented. No claim of full 14.4/14.5/14.9/14.10 release acceptance.

**Next roadmap stage:** Issue 15 external feed previews and bounded metadata integrations; Issue 16 optional Gilden; Issue 17 contact/analytics/discovery. **Never interpret reaching Issue 15 as approval to deploy.** Issue 19 and 20 production/live gates remain mandatory.
