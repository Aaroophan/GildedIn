# Issue 14 - local setup and implementation handoff

## Purpose and authority

This update implements plan 14.1-14.10 over the uploaded current GildedIn source (through Issue 13). The unchanged specifications under `docs/specifications/01-...` to `12-...` define product and security behavior; `13-implementation-plan.md` defines task order. This is a Next.js App Router modular monolith, NOT a new service. No production data or real provider credentials were used.

## Source map

- `src/server/tenancy/page.tsx`: server-first public HTML, active-release metadata, semantic sections, detail pages, search and canonical JSON-LD. `src/server/composition/semantic-renderer.tsx` is the existing finite registry-driven public renderer, not the editor canvas.
- `src/domain/delivery/public-artifacts.ts`: pure immutable release projection with source provenance, field-approved search, moderated content and media filtering. `seo.ts`, `seo-settings.ts` and `og.ts`: pure host/SEO/OG contracts.
- `src/infrastructure/mongodb/tenancy-repository.ts` + `repositories.ts`: previously established live policy recheck, active release, content moderation, safe canonical routing, and indexed sitemap lookup.
- `src/infrastructure/mongodb/publication-workspace.ts` + `src/domain/publishing/compiler.ts`: freeze release-specific search/SEO/OG manifest at Publish, permit metadata-only republish and revalidate public paths without changing immutable history.
- `src/server/tenancy/crawler.ts` + `src/app/{robots.txt,sitemap.xml}/route.ts`: host-aware robots and sitemap behind current policy (never static tenant lists).
- `src/server/tenancy/artifact-http.ts` + `src/app/api/v1/public/`: bounded public search JSON and release-bound PNG OG artwork; all re-evaluate live policy.
- `src/server/delivery/seo-http.ts` + `src/app/api/v1/portfolios/[portfolioId]/draft/seo/route.ts`: apex-authenticated, CSRF-protected and revision-CAS owner draft metadata updates.
- `src/ui/owner/seo-settings.tsx`, `src/ui/delivery/gallery-lightbox.tsx`, `src/app/globals.css`: responsive preferences, optional image modal, no-JS image links and technical identity.
- `tests/unit/issue14-public-delivery.test.ts`, `tests/integration/issue14-delivery.test.ts`, and `scripts/check-public-contracts.mjs`: security, privacy, moderation, publication and route regression evidence.

## Run locally (offline, no production data)

Use Node.js 22.16+ and an isolated test environment; test runner auto-sanitizes configuration using the original synthetic-only safeguards. From this folder:

```sh
npm run verify:issue14:offline
npm run typecheck:domain
npm run check:public-contracts
```

The complete Next/React/identity-driver dependency installation is **not** established by this ZIP (some optional integration packages are intentionally absent from package manifest/lockfile). Do not treat a successful offline test as a full production build or a 100% accessible website. The future real integration suite is `npm run verify:issue14:full`, which must only be used in validated disposable local environments with the required dependencies and browser tooling installed. Actual provider/DNS/edge checks require separate authorized procedures and are not performed here.

## Manual browser and external acceptance still required

Check no-JS SSR, keyboard/tab/dialog/gallery/focus, screen-reader navigation, 320px-4x zoom, responsive breakpoints, reduced motion, image loading fallbacks, real Next metadata/OG/JSON-LD generation and long case-study readability. Verify route aliases and hostname classification against real trusted edge; test wildcard DNS/TLS, cache revocation under warm edge cache, real MongoDB transactions, OAuth cookies/CSRF, media provider and privacy/zero-charge terms, and Lighthouse LCP/INP/CLS. A missing/failed gate is **BLOCKED**, not PASS. Do not submit tenant private data or pay/activate providers just to run tests.

## Known boundaries and explicit deferrals

- The public content source is the *one current immutable release*, gated by current portfolio policy on each request. Unlisted is link-accessible but noindexed and excluded from sitemap/directory; unpublished/disabled/suppressed content is unavailable.
- The `409` domain revision versus literal `If-Match` `412` disagreement remains SPEC-CONFLICT-001; no normative document is silently modified.
- Search is bounded in-process with no external search cluster; search UI and metadata are derived from approved released data. Site-wide discovery remains Issue 17.
- Gilden (Issue 16) is not required to render public pages; external feeds (Issue 15) are not added here. Public PDF scanning and managed object storage eligibility are still blocked from Issue 12.
- A dedicated project case study has its own route; experience and reference collections have safe landing pages. No new arbitrary per-item detail URL was introduced without a supporting source route contract. HTTP 410 is optional and not implemented.
- Owner SEO may override bounded title/description and indexing preference. Custom OG media override is not yet approved because the media ownership/validation contract is not verified; generated default OG artwork remains available when the image runtime works.

**Production decision: NO-GO.** See evidence report and per-subissue status JSON.
