# GildedIn Issue 15 — local implementation and verification evidence

**Date:** 2026-11-29 · **Source:** uploaded GildedIn ZIP and canonical implementation plan · **Environment:** isolated Node 22 local container; no npm install, public outbound HTTP or live MongoDB/provider account involved.

## Observed commands, status and proof scope

| Command or check | Result | Meaning |
|---|---|---|
| `npm run verify:issue15:offline` | **PASS** | All 529 Node tests passed, 0 failed and 0 skipped, plus prior issue static checks |
| `node --experimental-strip-types --test tests/unit/issue15-integrations.test.ts` | **PASS** | 20 new URL/DNS/pinned transport, RSS/Atom, GitHub and embed unit tests |
| `node --experimental-strip-types --test tests/integration/issue15-feeds.test.ts` | **PASS** | 17 new fake-Mongo, two-tenant, race, outage, GitHub and release tests |
| `npm run check:integrations-contracts` | **PASS** | Routes, strict owner ingress, remote egress boundaries and release-only public paths present |
| `npm run typecheck:domain` | **PASS** | Pure domain contracts compiled under isolated TypeScript configuration |
| `npm run check:boundaries` | **PASS** | 230 source files checked for forbidden or cyclic imports |
| Global TS/TSX syntax parse using installed TypeScript parser | **PASS** | 275 source/test `.ts/.tsx` files parsed; 0 syntax errors |
| `npm run typecheck` | **FAIL (incomplete dependency environment)** | Application-wide TypeScript could not resolve React, Next, Node and other npm modules; not accepted as application typecheck evidence |
| Full Next.js production build | **NOT RUN** | Runtime npm dependencies absent; no successful full build has been demonstrated |
| Actual MongoDB transaction, OAuth, DNS/TLS, egress pin and browser checks | **BLOCKED** | Synthetic tests do not substitute for installed provider and browser evidence |

The uploaded code's initial Issue 14 verification did **not** pass: legacy `src/app/robots.ts` conflicted with host-aware `src/app/robots.txt/route.ts`. The legacy file was removed; rerunning the prior Issue 14 chain and then Issue 15 chain produced the PASS above. No assertion of pre-existing baseline health before this correction is made.

## Implemented source changes

- `src/domain/integrations/feed.ts` — strict one-source, manual/approved-preview, GitHub repository and YouTube ID grammar. Explicit field visibility/search flags. Bug corrected in `parseSelectedArticle`: only allowed preview keys are passed to its strict parser.
- `src/domain/integrations/xml.ts` — bounded no-entity RSS/Atom parser, safe excerpt truncation and deterministic link keys; no raw user HTML or whole article body.
- `src/infrastructure/remote/safe-fetch.ts` — HTTPS-only pinned IP selection, public DNS/address validation, verified TLS, per-hop redirect revalidation, bounded time and bytes, injectable deterministic fake.
- `src/infrastructure/mongodb/feed-workspace.ts`, model/schema — unique owner feed, config CAS, sync lease, rate control, preserved stale cache, pending-review IDs, manual review-to-draft and public GitHub cache/selection.
- `src/server/integrations/http.ts`, five named route files — owner-only no-store, CSRF/origin, ETag/revision and typed errors. No generic proxy or unscoped collection CRUD.
- `src/ui/owner/feed-settings.tsx`, owner navigation/tool, styles — complete manual + optional reviewed RSS/GitHub owner workflow.
- `src/domain/publishing/compiler.ts`, `src/domain/delivery/public-artifacts.ts`, `src/infrastructure/mongodb/repositories.ts`, publication restoration — release-bound Blog and approved public project metadata; public search and moderation filtering.
- `src/server/tenancy/page.tsx`, `src/ui/delivery/consent-video-embed.tsx`, CSP — semantic public cards and deliberate video consent; fallback safe links.
- `.env.example`, server config/bootstrap — explicit false-by-default egress verification guard.
- Issue 14 routing cleanup: removed the obsolete duplicate `src/app/robots.ts`.

**Side effects verified by fake-Mongo integration tests:** one unique feed record per tenant; no cross-account reads/changes; draft revision increments on review; no unactivated public content; feed refresh does not alter release pointer; previous cache survives upstream failure; changed feed source cannot be overwritten by a late response; disabling owner portfolio denies further access; GitHub public metadata is selected into an owned draft only; content moderation removes matching released Blog entries and search results while leaving release bytes unchanged.

## Blockers requiring real evidence

1. **Outbound egress:** hosting network actually honors DNS-per-hop revalidation, custom pinned TCP lookup, TLS SNI certificate checking and no hidden proxy bypass. Until verified, automatic RSS and GitHub fetching stays **disabled**. Requires real-host adversarial negative evidence, not a checked flag.
2. **Integration test environment:** full reviewed runtime npm dependencies + Next.js production build, real MongoDB index/transaction concurrency, Google/GitHub session and exact-origin CSRF verification.
3. **Browser and licensing:** keyboard/zoom/mobile/no-JS server rendering, third-party iframe consent, CSP in each host form, external article rights and attribution. External thumbnails are intentionally not ingested.
4. **Deployment:** actual wildcard DNS/TLS, live policy revocation under warm cache and CDN, free-tier eligibility/terms/privacy/zero-charge hard stop. No external account/provider evidence has been claimed.
5. **Specification conflict:** inherited revision HTTP 409 vs 412 conflict recorded under ADR-032, unchanged by this issue.

**Release decision:** **NO-GO**. All 15.1–15.10 source paths exist with synthetic evidence. This is not closure of the normative acceptance gates until the blockers above are proven. No real credential or personal media is included in the sanitized deliverable.
