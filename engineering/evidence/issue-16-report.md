# GildedIn — Issue 16 local implementation and verification report

**Date:** 2026-11-29 · **Scope:** Issue 16.1–16.10 · **Sources:** supplied latest `GildedIn.zip` (Issue 15 code), unchanged twelve canonical specifications and unchanged `13-implementation-plan.md`. **Environment:** isolated Node.js 22.16.0 container, no installed project `node_modules`, no live MongoDB/Redis/Groq, no production user data and no live deployment.

## Actual observed checks

| Check | Actual result | Interpretation |
|---|---|---|
| `npm run verify:issue16:offline` | **PASS** — 574 tests, 0 failures, 0 skipped | 529 prior regression tests + 45 new Issue 16 tests plus nested source, supply-chain and boundary checks |
| `npm run check:gilden-contracts` | **PASS** | Static inventory of Gilden default-off flags, release and route isolation; not actual provider proof |
| `npm run typecheck:domain` | **PASS** | Pure Gilden and other domain `.ts` modules compile in isolated configuration |
| `npm run check:boundaries` | **PASS** | Module-level forbidden-import and cycle checks; no direct editor in public pipeline |
| Global TypeScript parser of `src/` and `tests/` | **PASS** — 302 TS/TSX, 0 syntax errors | Syntax only, not application integration/build |
| `tsc --noEmit -p tsconfig.json` | **FAIL / BLOCKED** | 2,958 app typecheck errors dominated by missing `next`, `react`, `node` and other declarations; cannot accept app typecheck. One Issue 16 `unknown`-to-boolean type error was identified and corrected; offline suite rerun passed. |
| Full Next.js `npm run build` | **NOT RUN** | No complete installed runtime npm dependencies; build readiness unverified |
| Real provider/browser/MongoDB tests | **BLOCKED** | Fake ports and counters do not verify actual MongoDB transaction, Groq model/terms, Redis Lua/script availability, signed cookies or browser SSE/a11y |

## Code delivered (source-level)

- **16.1** owner Gilden settings/presets with explicit default OFF, meaningful approved Hero intro prerequisite, live audited conditional enable/disable and owner disclosure.
- **16.2** section + individual-field + FAQ approval validation; new nested/private fields denied by default; PDF excerpts denied until full verified scan/redaction. Owner-only current-release knowledge preview, explicit source exclusions.
- **16.3** deterministic bounded release-scoped AI candidate projection and `aiContexts` builder; portfolio/release/policy/compiler/checksum verification on each live read, no fallback to stale release after publication or context build failure.
- **16.4** mandatory audited Mongo transaction on live policy changes, immediate policy-generation bump, released source revocation, current moderation/policy check and active cancellation while model call is in progress (750ms recheck cadence). Previously delivered text/vendor-processed data cannot be retracted.
- **16.5** signed anonymous technical session and shared Redis Lua rate admission (visitor 15/day, coarse IP 60/day, portfolio 200/month, platform 100/day, concurrency 4), no in-memory unlimited fallback, charge on start without cancellation refund.
- **16.6** server-only Groq HTTP adapter with timeouts, bounded fixed roles/source text/question, no tools, sanitised error/JSON decoding and test-captured outbound payload. Live inference hard OFF until provider/Redis/zero-charge/privacy gates verified.
- **16.7** allowlisted source IDs, server-constructed canonical source URLs, unsupported/unknown-answer fallback, source revocation and release-match validation.
- **16.8** apex/subdomain public chat routes with host/Origin policy + short-lived anonymous sessions, SSE `meta/delta/citations/done/error` after complete source verification and JSON fallback. **PARTIAL:** provider token-level streaming not implemented or verified; testing of actual browser disconnect and provider 429/503 remains blocked.
- **16.9** optional public Gilden dialog: explicit AI identity + third-party question disclosure, keyboard-accessible native dialog, suggested questions, cancel/clear and source citations, responsive CSS, owner usage/status UI. Real focus trap, reduced-motion and 320px/high zoom keyboard browser acceptance still blocked.
- **16.10** 45 new synthetic tests across domain/compiler/fake Mongo + Groq/Redis captures, including two-tenant owner policy denial, injected FAQ private sentinel, forged citation IDs, quota fail-closed and in-flight source revoke watchdog. No claim of real-provider inference security or data terms.

**Changed source areas:** `src/domain/gilden/`, `src/domain/publishing/compiler.ts`, `src/infrastructure/mongodb/`, `src/infrastructure/gilden/`, `src/server/gilden/`, `src/bootstrap/identity-runtime.ts`, `src/ui/gilden/`, `src/ui/owner/gilden-settings.tsx`, Next public/owner route adapters, `src/proxy.ts`, `.env.example`, `package.json` and `scripts/check-gilden-contracts.mjs`. The incoming legacy Next route duplicate `src/app/robots.ts` remains removed because it shadows the live host-aware `robots.txt` handler; this inherited correction is included in regression checks.

## Synthetic side effects actually exercised

- Approved FAQ/field/section filtering rejects private/hidden and a later-created unapproved field even when its parent was approved. Publication and restoration never cause implicit reapproval.
- A new active release does not read the previous release's knowledge; failed context generation leaves the valid published portfolio readable and Gilden unavailable.
- Cross-tenant owner calls/forged revisions and tampered source IDs cannot read or change another account's Gilden configuration. An audited live pause/revoke bumps the generation; stale tabs and ongoing generation are denied. Revocation only removes sources from AI context, not immutable public records.
- Quota exhaustion/counter unavailable denies **before** model invocation; reservation is not automatically refunded after cancellation. Fake concurrent calls use atomic admission semantics, but actual Redis throughput/lua support is not established.
- Model payload is bounded and uses only approved source snippets; arbitrary model-provided citation URLs are rejected and unsupported questions return an unknown-information answer. No raw visitor transcript storage is introduced in GildedIn's code path.

## Required evidence to close the release gate

1. **Runtime completion:** install and review all direct dependencies, run full application TypeScript/lint/Next build, import and serve actual public/API route modules, and run OAuth/Next SSR hydration/CSP checks with synthetic users. Existing app-wide typecheck failures must be investigated after correct dependencies exist; cannot waive blindly.
2. **Database/policy:** test real MongoDB plan-compatible transactions and indexes, mandatory audit rollback on failure, two-tenant Gilden policy writes, simultaneous opt-ins/revokes, warmed public cache and moderation revocation while model is in flight, on verified apex/subdomains and CDN.
3. **Quotas and privacy:** prove real Redis REST EVAL Lua atomicity/expiry/collision/concurrency and provider-outage fail-closed behavior across multiple application instances; verify real trusted ingress IP headers cannot be forged; prove short-lived cookie scope and owner CSRF in browsers.
4. **Provider/no-spend:** independently check Groq model/current API, retention/training/region terms and opt-outs with written evidence; confirm no payment card/new spending/overages and hard enforced zero-charge ceilings. Provider-side storage and a third-party's response to cancellation are not controlled by this code. Until proven, live AI stays **disabled**.
5. **Accessibility/UX:** browser tests for mobile 320px, 200%/400% zoom, dialog focus trap/return, escape and native touch keyboard, `prefers-reduced-motion`, screen-reader announcements, interrupted SSE and zero-JS portfolio. Measure responsive impact on critical page budgets.
6. **Content/legal:** verified public PDF antivirus/parser/redaction pipeline, owner consent text, reviewed privacy notices for third-party inference and externally sourced article/FAQ text.
7. **Launch infrastructure:** wildcard DNS/TLS, policy/active release/source checks behind actual host/CDN, non-cached revocation and provider availability. Prior issue launch gates remain unresolved.
8. **Specification conflict:** inherited `SPEC-CONFLICT-001` (draft-domain 409 vs conditional-header 412) remains documented, not rewritten.

**Traceability:** `AI-001`…`AI-010`, `CNT-006`, `TEN-009`, `SEC-008`, `SEC-009`, `OPS-005`; tests `T-AI-01`…`T-AI-10`; `ADR-014`, `ADR-015`, `ADR-016`; `TH-19`, `TH-20`, `TH-21`, `TH-22`, `TH-31`. Full source-to-test mapping and statuses are in `issue-16-status.json`.

**Release decision: NO-GO.** Source implementation and offline synthetic verification are complete, but applicable real-world acceptance gates are **BLOCKED** or **NOT RUN**. No provider account, live network verification, user transcript or source secrets were included in this deliverable.
