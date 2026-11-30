# Issue 20 — browser, operational and real-host acceptance worksheet

**Authority:** unchanged specifications `02`, `03`, `05`, `06`, `07`, `08`, `10`, `11`, `12` and Issue `20` of `13-implementation-plan.md`. **State: BLOCKED / NOT RUN.** This is a reproducible *procedure*, not test evidence. All scenarios use synthetic personas and test-only records; never use real accounts or tenant contents. Record a link to the authorized, restricted evidence bundle, UTC timestamp, exact deployed commit, browser/OS, server target, actual outcome, and PASS/FAIL/BLOCKED/NOT RUN. Do not store session cookies, OAuth tokens, message bodies, resume bytes, raw chat, or uploaded secrets in screenshots or reports.

## 20.2 — account/tenancy and browser security

| Suite | Required exercise and side effects to inspect | Gate |
|---|---|---|
| OAuth/session | Google OIDC and GitHub callback state/nonce/PKCE, denied scopes, identity collision despite same email, link/unlink last-provider race, stolen/expired/revoked session, recent-auth from another browser | `T-IAM-01/02/03/04/05/08`, `T-SEC-02/03` — BLOCKED |
| Host/cookie/CSRF | Real apex and wildcard subdomains: `__Host-` cookie never leaves apex; malicious sibling form POST and fetch with exact Origin/Fetch Metadata; forged Host/forwarded-Host, invalid CORS/preflight, dashboard/admin on tenant host | `T-TEN-02/06/07/09`, `T-SEC-03` — BLOCKED |
| Tenant object IDs | Two synthetic accounts: substitute account, portfolio, draft, content, release, media, report and export IDs across GET/POST/PATCH/DELETE and Server Actions; inspect *both* tenant DB documents/audit writes | `T-SEC-02/04`, `T-TEN-02` — BLOCKED |
| Injection and disclosure | Stored rich text, Mermaid labels, malicious schema keys, outbound links, PDF/SVG/HTML, CSP violations, private media by release alias, export manifest and source maps; inspect responses, browser network and durable effects | `T-SEC-04/06/07/08/11` — BLOCKED |

## 20.3 — isolated real MongoDB fault injection

Use a temporary **local-only** replica set/database for session and transaction semantics, synthetic accounts and unique names; confirm `APP_ENV=test`, production denylist, no remote URI or live credentials. Run `npm run db:prove-issue5-local` and relevant Vitest/Node integration tests; also intercept transaction commits to simulate ambiguous acknowledgment before/after insert, activation, audit and deletion, then replay the **same** idempotency identifier. Verify exactly one active pointer and one immutable release, no foreign-tenant changes, no stale alias ownership, and suppression still denies all old URLs. Compare read-after-delete of every owned media object. The in-memory transaction suite is **not** an acceptable replacement. `SPEC-CONFLICT-001` (409 draft conflict vs 412 conditional header) must be resolved with both source locations and owner approval *before* claiming API contract PASS.

**Current result:** `BLOCKED` — no local real MongoDB daemon/replica set and no clean production dependency install in this runtime.

## 20.4 — editor, touch, zoom and accessibility

Use a synthetic portfolio with a Hero, two collections, a cross-reference, a Group, a Repeater, and long rich text. Perform insert/bind/move/resize/align/layer/reorder/delete/group/undo/redo using **mouse then keyboard then touch-only**, including a failed autosave, stale revision and publish validation. Test mobile **320 CSS px**, tablet ~768/1023, desktop ~1024+, between-breakpoint widths, 200% and 400% text zoom, landscape rotation, long headings, slow local fonts, reduced motion, and WebGL disabled. Inspect semantic reading order and focus sequence, visible focus, modal Escape/return-focus, tabs, carousels, contrast, screen-reader navigation, no-JS public text, and failure to publish truly clipped/overlapping focus controls. Capture real axe + manual results, not screenshot-only assertions. `T-EDT-01..07`, `T-UX-01..04`, `T-PRF-03` remain **BLOCKED**.

An optional narrow local smoke command is `APP_ENV=test GILDEDIN_LOCAL_BROWSER_PROBE=YES GILDEDIN_LOCAL_BASE_URL=http://127.0.0.1:3000/ npm run assurance:browser-local` **only after** starting the app on a disposable local fixture. It uses anonymous GETs and Chromium in no-JS/reduced-motion/320px modes. It does *not* prove editing, accessibility, assistive technology, contrast, Lighthouse, authentication or any deployment gate. It refuses public/HTTPS hosts and redirects.

## 20.5 — complete end-to-end journeys

Run each journey twice with separate synthetic owners and perform negative ID-substitution attempts:

1. Google/GitHub registration, account-without-portfolio, newcomer wizard, claim collision, private Hero draft, edit/custom schemas/projects/reusable bindings; verify no public data before publishing.
2. Image and private PDF admission/quota/re-encoding, autosave concurrency, owner preview, failed publish validation, deliberate publish and lost response replay. Inspect Mongo operation/release state and public media responses.
3. Visit apex path and wildcard host, old slug aliases, projects, search, directory/robots/sitemap/OG; disable, unlist, suppress and delete; ensure public/AI/media/SEO paths see current policy without stale disclosure.
4. Visitor contact with explicit consent and verified rate limits, owner inbox/read/delete/export, opt-in metrics; Gilden off/approved/revoked path and actual AI provider denial/timeout cases.
5. Report abusive content, admin queue and decision with fresh auth/audit, owner appeal, private structured export, account deletion, interrupted provider cleanup and retry; ensure **account never resurfaces** and incomplete media cleanup never claims completed erasure.

**Current result:** synthetic FakeMongo path checks only; end-to-end real browser/API/provider acceptance **BLOCKED**.

## 20.6 — actual performance and browser thresholds

Run Lighthouse CI and authenticated editor load under a reproducible production-like **synthetic** fixture on a genuinely supported target; record browser build, hardware/network throttles, bundle gzip/brotli sizes, First Contentful Paint, Long Tasks, LCP, INP, CLS, total requests and active scene frame rate. Source 11 quality thresholds: **Lighthouse >=90 where prescribed; 75th percentile LCP <=2.5 seconds, INP <=200 ms, CLS <=0.1**; assess source 02/03 JS and image budgets independently, no invented byte allowance. Repeat Firefox, Chromium, Safari where supported, low-memory Android, WebGL unavailable/context-lost, reduced-motion, hidden tab, Save-Data and explicit Off. Fail if animation is essential for content/navigation or GPU remains active offscreen. **NOT RUN** — no full Next production build, audited Lighthouse/Playwright suite or devices.

## 20.7 — high-risk integration attack replay

Cover prompt injection/data provenance for Gilden (only frozen owner-approved release content and current policies), provider errors/quotas, no raw chat retention, denied media types and public PDF without scan, private object read-after-delete, malicious RSS XML, DNS rebind/private IP/redirect SSRF and egress pinning, search/OG/scene private sentinel and DNT/GPC analytics preference. Use policy-visible side effects and provider-specific traffic captures. Source-local fake rules have tests, but **actual pinned egress, Groq, Redis, scanning, provider quotas and deletion outcomes are BLOCKED**.

## 20.8 — actual host, revocation and financial eligibility

Review provider control panels with the maintainer *without pasting credentials here*. Confirm documented eligibility for a public multi-user app; all accounts no-card/no-overage/hard-stop; training/processing opt-out and retention; actual region, free quotas and safe disablement. Capture authoritative DNS apex/www/wildcard, HTTP redirect, HTTPS and certificates, exact OAuth callback, host-only cookie and HSTS preconditions. Pre-warm and inspect the CDN, old alias and every public URL/media/AI/OG/sitemap path before and after live disable/unlist/moderation, AI revocation and account deletion (only synthetic tenants). **BLOCKED** until real approved providers/accounts are available. Public registration remains OFF.

## 20.9 — incident and decommission rehearsal

Use [`incident-tabletop.md`](incident-tabletop.md) and [`../operations/incident-runbooks.md`](../operations/incident-runbooks.md). Demonstrate operator access to real emergency flags, session revocation, moderation, read-only operation status and exact-build rollback in a non-production approved environment. Record actual evidence separately. No 24/7 support, guaranteed RTO/RPO or independent backups may be promised. **Runbooks reviewed offline only; real operator exercise BLOCKED.**

## 20.10 — final signoff

Before a deploy, the owner must independently review every **97 requirement**, **45 threat**, **36 ADR**, **16 G** and **18 DEP** entries in [`crosswalk.json`](crosswalk.json), then supply actual supporting evidence in an authenticated protected release review. The source-only `launch-decision.json` is a conservative **NO_GO**. A green test command or a manually changed JSON status is not sufficient to activate credentials. Refer to [`operator-handoff.md`](operator-handoff.md).
