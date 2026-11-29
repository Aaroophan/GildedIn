# GildedIn — Issue 18 setup and implementation walkthrough

**Milestone:** Issue 18, administration, moderation, privacy rights and account deletion. Source is implemented on the latest user-supplied Issue 17 baseline. **Production status: NO-GO.** Specifications `01`–`12` and `13-implementation-plan.md` are unchanged, remain canonical, and take precedence over this implementation note.

## What is implemented

**Public reporting** — A released portfolio on the apex path or a verified tenant hostname offers a voluntary **Report this portfolio** form. The request sends an enum reason, current approved public route and optional bounded plain text. The server enforces same-origin/host, release identity and policy, mandatory shared abuse admission and optional **real** Turnstile verification behind an explicit operator flag. The response never discloses the report ID or admin queue; a queued report does not itself suspend anyone. Admin-only APIs expose an audited bounded queue, detail view and conditional resolution.

**Restricted administration** — `/admin` is a nonindexed, server-guarded apex UI. The current account record must contain the server-provisioned administrator role. `GET /api/v1/admin/status`, `GET /api/v1/admin/audit`, report queues, deletion queues and current moderation policy all use allowlisted projections. Moderation and report decisions require fresh identity verification and an acknowledged restricted audit inside a transaction. Admin status shows **unknown**, not healthy, for services without a live proof.

**Live moderation** — An administrator may suspend/reinstate a portfolio or suppress/restore one released content ID, with an expected `securityVersion`. The published release is immutable. A whole suspension prevents public, discovery, AI and media reads through the current-policy gate; a content denial filters permitted item IDs. Lifting a portfolio suspension restores the prior `owner_disabled` state if it was disabled, never silently publishes. `/dashboard/appeal` lets only the suspended owner submit a private review request; it cannot restore public access.

**Privacy and export** — `/privacy` now describes the actual OAuth, draft/publish, owner consent, AI/provider transmission, contact retention, analytics, report moderation, export and deletion flows, plus the explicitly accepted lack of guaranteed backups. The owner settings panel offers **Download private export ZIP**. Recent auth is required; the ZIP contains owner-only structured draft content, schemas, layout/theme, SEO, three retained releases and digest-verified originals **only when storage makes them available**. The manifest names unavailable originals; it never includes provider secrets, internal object keys or another tenant's media. Private download is not stored as a public object.

**Account deletion** — Settings require typing `DELETE MY ACCOUNT`, a separate acknowledgement and a browser confirmation. The server independently demands recent authentication. It atomically sets account/portfolio status to `deleting`, invalidates generations and disables all optional public capabilities before returning `202`. A durable journal performs idempotent, bounded cleanup and protects reserved historical slugs. Deleting an object requires both an acknowledged delete and a subsequent missing-object read; without a real object-store adapter, deletion stays retryable rather than falsely complete. The restricted admin console provides an explicit reconciliation operation. No automatic task scheduler or guaranteed data-destruction deadline is claimed.

## Route overview

| Route | Purpose | Access |
|---|---|---|
| `POST /api/v1/public/{slug}/report` or tenant `/api/v1/public/report` | Report eligible released content | Anonymous, verified origin + shared anti-abuse admission |
| `GET /api/v1/admin/status` | Redacted health counters | Current admin session, audited |
| `GET /api/v1/admin/reports` and `GET /api/v1/admin/reports/{reportId}` | Queue and private detail | Current admin session, audited |
| `POST /api/v1/admin/reports/{reportId}/resolve` | Conditional reviewer decision | Recent-auth admin, audited transaction |
| `GET/POST /api/v1/admin/portfolios/{portfolioId}/moderation` | Read current policy / suspend or lift | Current/recent admin, CAS + audit |
| `POST /api/v1/admin/portfolios/{portfolioId}/content/{contentId}/moderation` | Content-item overlay | Recent-auth admin, CAS + audit |
| `POST /api/v1/portfolios/{portfolioId}/appeals` | Review request | Verified suspended owner |
| `GET /api/v1/accounts/me/export` | Private ZIP | Recent-auth owner; no-store |
| `POST /api/v1/accounts/me/delete` | Immediate suppression/deletion journal | Recent-auth owner; explicit confirmation |
| `GET /api/v1/admin/deletions` / `POST /api/v1/admin/deletions/{operationId}/reconcile` | Restricted cleanup queue/manual retry | Admin; recent auth + audit for mutation |

## Reproducible local verification

From the project root, after satisfying the safe development prerequisites:

```bash
npm run verify:issue18:offline
npm run check:governance-contracts
npm run check:boundaries
npm run typecheck:domain
```

**Observed in supplied build environment:** 669 synthetic Node unit/fake-Mongo integration/regression tests pass, zero failures/skips; 305 source architectural boundaries pass; 357 TypeScript/TSX files parse; domain TypeScript passes. The complete Next/React/Node dependencies are **not installed**; a full app `npm run typecheck` fails on missing modules/type declarations, so Next build, actual browser behavior and live Mongo/Redis/Turnstile/object-store gates are **not proven**. See [`evidence/issue-18-report.md`](evidence/issue-18-report.md) and [`evidence/issue-18-status.json`](evidence/issue-18-status.json).

## Manual operator/privacy acceptance still required

1. Prove fresh sign-in, apex-only cookie, CSRF, role claims and restricted audit under **actual** OAuth provider callbacks and target hostnames; verify no tenant-host admin access.
2. Test real Mongo transaction rollback when audit fails, unique indexes, expiry read gates, simultaneous policy updates, publishing while deletion starts, source/item moderation on warmed caches and bypass attempts from stale paths, media, OG, search, sitemap and Gilden.
3. Prove hard-stop anonymous Redis quotas and IP provenance on real ingress; verify Turnstile action, hostname, age/replay, browser CSP, keyboard and mobile behavior before enabling conditional provider flags.
4. Test export from 0/1 portfolio, maximum valid content, foreign media IDs and unavailable original storage; verify complete private response headers, no temporary public URL and ZIP hashes on consumer devices.
5. Exercise real object-storage delete/read-after-delete behavior, every original/variant, pending operation reconciliation and provider-backup retention. Ensure a user cannot recreate deleted content or republish via an outstanding operation. Do **not** claim complete erasure for unsupported storage.
6. Obtain independent legal/privacy review for data portability, consent, 30-/90-day retention, IP/anti-abuse storage, account deletion exceptions, anti-impersonation slug tombstones and privacy/provider training conditions. Close inherited Issue 1–17 gates and `SPEC-CONFLICT-001` before deployment.

**Never use production user data for tests, connect payment instruments or infer free-tier/live-provider behavior from offline fakes.** This is a source implementation and evidence package, **not** a production launch authorization.
