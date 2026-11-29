# GildedIn — Issue 17 implementation and local verification evidence

**Recorded:** 2026-11-29. **Input:** the user-supplied latest `GildedIn.zip` (Issues 1–16) and `13-implementation-plan.md`; specifications are unchanged. **Environment:** isolated Node 22 container, synthetic actors and fake MongoDB transactions, no live provider credentials, external costs or real customer data. **Production decision: NO-GO.**

## Observed commands and results

| Command / observation | Evidence status | Scope / limitation |
|---|---|---|
| `npm run verify:issue17:offline` | **PASS: 612 tests, 612 passed, 0 failed, 0 skipped** | 574 inherited + 16 new unit + 22 new fake Mongo/Redis integration tests; also checks requirements, architecture, secrets, supply chain, CI and historical issue source boundaries |
| `npm run check:engagement-contracts` | **PASS** | Static source-level routing/privacy/permission inventory; **not** real HTTP/browser/provider evidence |
| `npm run check:boundaries` | **PASS: 278 checked modules** | Static import cycles/forbidden edges; not full bundler execution |
| `npm run typecheck:domain` | **PASS** | Domain-only isolated TypeScript project, not React/Next or Mongo driver build |
| TypeScript parser scan of `src/` and `tests/` | **PASS: 328 TS/TSX files, 0 syntax errors** | Parsing only, not application-wide types or Next compile |
| `npm run typecheck` (full app) | **FAIL/BLOCKED: project dependencies not installed** | Missing Next/React/Node libraries/type declarations. A real Issue 17 host-classification options mismatch was identified and corrected during scan. The full app remains unverified. |
| `npm run build`, real-provider/browser/E2E/CSP tests | **NOT RUN/BLOCKED** | No installed app runtime, Mongo/Redis/Turnstile test host, approved production conditions or browser assurance |

The strict Mongo `portfolios` collection validator initially lacked the new `contactEnabled` and `directoryEnabled` keys. It was corrected and given a specific regression that checks every live boolean opt-in can pass strict schema validation. This highlights why fake DB tests alone do not prove Mongo integration.

## Source changes and exercised side effects

| Issue | Implementation | Specific synthetic evidence |
|---|---|---|
| 17.1 | Verified apex/tenant POST; release/policy match; text-only validated consent; acknowledged owner-scoped insert; UUID retry | Missing/false consent, hostile fields, stored message, released versus unpublished, owner disable, conflicting retry |
| 17.2 | Redis short-lived atomic 3-dimensional per-action quota, coarse HMAC buckets and optional action/host/age-bound Turnstile | Lua payload and failure-mode mocks, no unlimited fallback, bounded inputs; actual Turnstile/network proof still blocked |
| 17.3 | Owned inbox list/detail/read/delete/export, no HTML execution, status safe | Two owners, guessed IDs, idempotent retry, read/delete do not affect other owner |
| 17.4 | 30-day TTL collection index, read-time expiry in list/detail/export and bounded reconciliation | Exact expiry even while Mongo TTL record still present, expired record denial, inbox cap |
| 17.5 | Three allowlisted telemetry events; released-target validation; atomic daily aggregate | Reject identity/counter injection and targets not on current release, no event history, disabled/moderated/unlisted handling |
| 17.6 | Owner 1–90-day UTC aggregate API and dashboard table with empty/unavailable states | Cross-owner denial, aggregate metric buckets, bounded query, explicit approximate disclosure |
| 17.7 | Independent live public statistics opt-in plus published draft-selected metrics; >=20 threshold | Private draft unchanged active release until Publish, low counts hidden, immediate disable and release mismatch |
| 17.8 | Owner and SEO opt-in, bounded directory route + SSR page, safe homepage discovery, live moderation | Unlisted/unpublished/disabled exclusion, hidden tags withheld, released labels only, moderation after warm read |
| 17.9 | Separate public Contact form with explicit consent, optional lazily loaded challenge, no chat-to-form data | Static separation constraints, synthetic visitor input denies chat transcript/attachments; browser behavior still blocked |
| 17.10 | Two-tenant adversarial suite and source boundary gate | 38 new focused tests including stale-policy suppression and strict Mongo schema opt-in; actual host/expiry/provider manual acceptance blocked |

**Relevant requirements:** `CON-001`, `ANA-001`, `SEC-009`, `SEC-004`, `SEC-012`, `TEN-002`, `TEN-009`, `SEO-002`, `AI-008`, `OPS-001`. **Canonical acceptance IDs:** `T-CON-01`, `T-ANA-01`, `T-SEC-09`, `T-SEC-04`, `T-SEC-12`, `T-TEN-02`, `T-TEN-09`, `T-SEO-02`, `T-AI-08`, `T-OPS-01`. **ADRs:** `ADR-027`, `ADR-028`, `ADR-036`. **Threats:** `TH-23`, `TH-38`, `TH-39`.

## BLOCKED gates (not successful evidence)

1. **Provider eligibility and cost:** actual zero-new-spend Redis REST limits, LUA `EVAL` atomicity/expiry across instances, verified fixed egress and real edge IP header trust. Hosted or misconfigured requests deny, not permit unmetered writes. No external account was configured or paid service used.
2. **Contact protection:** actual Cloudflare Turnstile hostname/action/token replay proof and CSP in chosen tenant/apex host with keyboard/screen reader; legal consent and privacy content review; genuine browser 30-day expiry and transient network retries.
3. **MongoDB and API:** live strict schema+indexes applied in disposable local Mongo, true transactional audit rollback, multi-instance concurrent quotas, moderation revocation during contact submit; actual HTTP route imports require a complete installed Next.js app.
4. **Web/app UX:** real build, browser page/layout, 320px, zoom, GPC/DNT, Turnstile timing, consent focus and no-JS public fallback; verify no cookies, addresses, chat or contact text in aggregate requests. SEO/sitemap/CDN interactions need live policy checks.
5. **Policy/rights:** real data-retention lifecycle, security/deletion and legal obligations; previous Issues 1–16 pending OAuth, hosting, media scanner, fonts, DNS/TLS, CDN and `SPEC-CONFLICT-001` 409/412 resolution.

**Interpretation:** Source implementation and synthetic local regression are ready for code review. This report does not close real-provider, accessibility, performance, legal or production gates. No original specification was modified; no private `.env` or prototype personal assets belong in the delivered artifact.
