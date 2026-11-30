# GildedIn — Issue 20 solo-maintainer handoff and release denial

**Delivered:** source and local assurance infrastructure through Issue 20; **production launch decision: NO-GO.** This is a handoff for further verification, not a certified public release. No hosting account, production data, DNS zone, billing account, OAuth secret or paid service was accessed/changed and no deployment was performed.

## Where to begin

- **Normative, immutable:** `docs/specifications/01-...md` through `12-...md`; implementation roadmap `13-implementation-plan.md` in the same directory. Source order is set out in the top of the plan.
- **Source and boundaries:** `src/domain`, `src/infrastructure`, `src/server`, `src/app`, `src/ui`, plus `engineering/architecture.md`. One Next.js/TypeScript modular monolith, MongoDB tenancy; provider adapters remain swappable.
- **Policy evidence:** `engineering/assurance/crosswalk.json` (97/45/36/34 coverage), `engineering/assurance/local-evidence.json` (only observed states), `engineering/assurance/launch-decision.json` (machine-generated NO_GO), `engineering/decisions/spec-conflicts.md` (unresolved 409 vs 412).
- **Hosting controls:** `engineering/issue-19-setup.md`, `engineering/deployment/contracts.md`, `engineering/deployment/readiness-ledger.json`, `engineering/deployment/provider-feasibility.json`, `engineering/deployment/release-evidence.template.json`, `.github/workflows/release-production.yml`, `vercel.json`.
- **Incidents:** `engineering/operations/incident-runbooks.md`, `engineering/assurance/incident-tabletop.md`, `engineering/assurance/manual-acceptance.md`. **Do not store private tenant data** in public artifacts or logs.

## Recommended clean local procedure (not executed as a full runtime proof here)

1. Clone the reviewed repository and select an isolated `test`/`local` environment. Confirm Node >=22.16, `package-lock.json`, `APP_ENV`, strictly disposable localhost Mongo, and synthetic fixture accounts. Verify test-denylist prior to any provider connection. No connection to live Mongo, object storage, Redis, OAuth or Groq is authorized in test.
2. `npm ci --ignore-scripts` then `npm run check:supply-chain` and `npm run check:licenses` on a machine with a working *trusted* package registry. This environment's install did **not** succeed; use exact lockfile versions and review any proposed updates rather than `npm install --force`.
3. `npm run verify:issue20:offline` then `npm run verify:issue20:full`. The latter is **expected to block** if Playwright/axe/LHCI, Node/React typings, live-like localhost MongoDB or a local running web app are missing; satisfy prerequisites without adding paid infra or weakening gates.
4. For safe isolated local browser smoke only, start a fully installed app with synthetic DB and `APP_ENV=test` on loopback 3000, then from a separate terminal run `APP_ENV=test GILDEDIN_LOCAL_BROWSER_PROBE=YES GILDEDIN_LOCAL_BASE_URL=http://127.0.0.1:3000/ npm run assurance:browser-local`. Do not interpret this as manual WCAG or Web Vitals proof.
5. Carry out `manual-acceptance.md` with controlled true-browser/real Mongo/integration runs; record exact command/commit, scenario, DB state and host, pass/fail evidence. The canonical T-* IDs in the crosswalk are **not** marked passed until their specified acceptance evidence exists.

## Outstanding stop-release conditions

1. **Provider/legal zero-cost suitability:** written authorization for public multi-user workload on the exact chosen host and provider; no payment card, no overage/billing, no training reuse unless approved, reviewed privacy/retention, reviewed font/asset licenses. A vendor 'free tier' is not proof of a financial hard stop.
2. **Full app:** clean locked install, whole Next TypeScript build and `next build`, migrations and older-release binary/schema compatibility on tested runtime. The test ZIP does not include `node_modules`, `.next`, private `.env` or production credentials.
3. **Real databases/storage:** verified selected Mongo tier/indexes/transactions, multi-writer rollback/slug claim/idempotency, object-store hard limits, temporary reservation reconciliation, read-after-delete and true private/public object isolation, AI/Redis quotas and egress.
4. **Host security:** wildcard apex/www/tenant DNS/TLS, historical alias, exact OAuth callback, host-only cookies/Origin/CSRF on real browser/proxy, policy revocation after CDN warmup and direct OG/media/AI calls.
5. **Human/browser:** WCAG keyboard/touch/screen-reader/responsive and reduced motion, app journeys, Lighthouse thresholds + INP, no-JS public semantics, device/browser coverage, privacy notices/legal rights.
6. **Governance:** `SPEC-CONFLICT-001` (409 vs 412) unresolved, all 97 requirement acceptance statuses and 45 threats pending canonical closure, 36 ADR decision evidence, 18 DEP and 16 G mandatory gate proofs; approved protected main SHA and operator release signoff missing.

Every item remains **BLOCKED/NOT RUN** in the source evidence; failed npm install and missing full run are *tooling limitations*, not automatically application defects. Any actual P0 security finding must prevent release and be investigated before live registration.

## If and only if all gates are independently proven

Use the existing **manual-only**, reviewed-protected `main` GitHub release workflow with a real approved evidence manifest, restricted `production` environment reviewer and exact target SHA. It performs tests and staged production-target build before promotion of the **same build**. Review `src/server/config/preflight.ts` and real provider settings before supplying secrets. The `vercel.json` request to disable Git auto-deploy requires independent verification in the actual provider dashboard.

**Do not deploy from this chat or launch by setting JSON values to PASS.** The launch inventory evaluator checks data structure and recorded status, not authenticity of screenshots or the person's legal authority. Production approval requires a real human review of restricted original evidence; perform no payments, DNS modifications or irreversible data operations during readiness reviews.

## Incident response / rollback / deletion

First contain exposure via approved live feature switches (`APP_EMERGENCY_DISABLE_AI`, `..._UPLOADS`, `..._RSS`, `..._REGISTRATION`, `..._CINEMATIC`), not by rewriting immutable releases. On compromised sessions, use restricted account generation/revocation; on unsafe portfolio, current authoritative moderation; for ambiguous publish, retry the **existing operation key** and inspect active pointer; on deletion failure, keep account denied and retry provider-confirmed cleanup. An app rollback must preserve data/schema compatibility and never undo live account deletion or moderation.

If the service must be retired, see `engineering/operations/incident-runbooks.md`: notify users, allow private export when still safe, shut optional writes, enforce public suppression and verify media, preserve unrelated DNS MX/TXT/CAA, revoke secrets and terminate providers only after reviewed obligations. Do not promise independent backups, 24/7 response, uptime, RTO, RPO or automatic recovery. Preserving an immutable release is not a physical backup.

## Public identity, cost and ownership

Configured canonical public shape is path-first `https://<approved-apex>/<canonical-slug>` and conditional `<slug>.<approved-apex>` after real wildcard certificate review; do not hardcode a user's special portfolio or treat a preview URL as canonical. Registered accounts get their own active public portfolios only after explicit Publish. No paid services, premium overflow, payment card, hidden background jobs or production sample-data seeding may be enabled without reconciling the 12 specs.

## Handoff signoffs (all outstanding)

| Review owner | Required proof | Current |
|---|---|---|
| Maintainer | clean install, full build, real DB, exhaustive negative cases | BLOCKED |
| Operator/provider owner | 18 DEP, 16 G, protected branch and exact staging/smoke | BLOCKED |
| Product/security reviewer | 97 requirements and 45 threat acceptance, all critical/P0/P1 closure | BLOCKED |
| Legal/privacy/asset owner | notice/retention, provider privacy, IP/font licensing | BLOCKED |
| Accessibility/performance reviewer | browser, assistive tech, actual performance and budgets | BLOCKED |

**Exit state:** NO-GO, continue verification with recorded evidence and fixes. There is no target launch date implied by this package.
