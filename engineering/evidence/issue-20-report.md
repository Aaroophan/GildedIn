# GildedIn Issue 20 — cross-cutting assurance, observed verification and launch decision

**Recorded:** 2026-11-30. **Baseline:** latest user-provided `GildedIn.zip` through Issue 19, separately supplied `13-implementation-plan.md`, and all twelve unmodified normative documents. **Mode:** synthetic, offline Node 22.16, fake two-tenant MongoDB and read-only source inspection. **Production decision: NO-GO.** No real provider access, personal-data test, paid service, deployment, DNS, billing, secret, live database or storage mutation occurred.

## Observed commands and outputs

| Check / source | Actual result | Acceptance limitation |
|---|---|---|
| `npm run verify:issue20:offline` | **PASS — 798/798 tests, zero failures, zero skipped.** This includes 720 inherited plus **78 new Issue 20** focused tests. | Synthetic tests and static checks do not demonstrate live app behavior. |
| `tests/unit/issue20-assurance.test.ts` | **PASS — 29 tests.** Source mapping, missing/duplicate IDs, fake PASS/waiver/suppression rejection and NO_GO correctness. | Not human attestation/authentic provider evidence. |
| `tests/security/issue20-cross-boundary.test.ts` | **PASS — 33 tests.** Adversarial Host/Origin/CSRF/prototype/SSRF/media/AI privacy boundaries. | Source-side unit probes, not real HTTP/browser egress. |
| `tests/integration/issue20-interleaved-lifecycle.test.ts` | **PASS — 9 tests.** Two-tenant FakeMongo, publish retries, audit rollback, interruption, moderation, account deletion. | No real MongoDB server or transaction/session wire behavior. |
| `tests/unit/issue20-motion-and-browser-contracts.test.ts` | **PASS — 7 tests.** Reduced-motion/quality/device caps and local browser helper refusing nonlocal targets. | Not a visual/browser accessibility result. |
| `npm run check:assurance` | **PASS — source crosswalk and negative NO_GO decision consistent; 219 unresolved evidence items.** | **219 items means outstanding/unverified observations**, not 219 proven defects. |
| `npm run check:deployment-contracts`, `npm run check:ci`, `npm run check:boundaries`, `npm run check:secrets`, supply-chain/license/source gates | **PASS** (within combined offline command). | These are static/contract checks only, not configured GitHub/provider authority or dependency install safety proof. |
| `npm run typecheck:domain` | **PASS.** | Does not typecheck React/Next full app. |
| TS/TSX syntax-only TypeScript parser | **PASS — 372 TS/TSX files**, 0 parse diagnostics. | Parsing is not type binding, resolving imports or Next compile. |
| `node --check scripts/*.mjs` | **PASS — 32 MJS scripts**, 0 syntax errors. | Not script execution on real host. |
| JSON source inspection | **PASS — 44 JSON files**, 0 parse errors. | Not semantic provider validation. |
| `npm ci --offline --ignore-scripts` | **FAIL/BLOCKED — `ENOTCACHED` on `zod-validation-error`.** | Cannot install locked app from local cache. |
| `npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=15000` | **FAIL/BLOCKED — npm internal `Exit handler never called!`.** | No clean, fully provisioned dependency directory. |
| `npm run typecheck` | **FAIL — TS2688 missing `estree`, `json-schema`, `json5`, `node`, `react`, `react-dom` definitions.** | Type-checking full app unverified, not evidence of successful compilation. |
| `npm run build` | **FAIL — exit 127: `next: not found`.** | Next production build **NOT VERIFIED**. |
| `npm run assurance:browser-local` without explicit `APP_ENV=test` + opt-in | **BLOCKED — exit 2 (`BROWSER_PROBE_NOT_APPROVED_FOR_LOCAL_SYNTHETIC_TEST`).** Expected safe default. | No synthetic app running for authorized localhost browser smoke; broader browser/a11y/CLS/INP/LCP NOT RUN. |
| Real local Mongo replica set, actual OAuth/Groq/Redis/media provider, real CDN/TLS/wildcard, billing, legal, touch/screen readers | **BLOCKED / NOT RUN** — no eligible live/isolated service evidence. | These are mandatory before public launch. |

**Baseline defect corrected:** the latest ZIP reintroduced `src/app/robots.ts`, which shadowed the existing host-aware `src/app/robots.txt/route.ts` and failed the Issue 14 static route contract. Removed the obsolete `src/app/robots.ts`; the full 720 inherited regressions then passed, and Issue 20's combined 798 tests passed. The deletion does not mean that real robots behavior on CDN/dual-host has been proven.

## Evidence inventory and delivery

- **Requirements:** 97 normative IDs, **63 P0** and **34 P1**, each with original priority, source 13 owner, canonical `T-` acceptance ID, related source boundary, related regression fixture and **NOT RUN** canonical acceptance status. Mapping a related unit fixture is *not* a proof that the full requirement passed.
- **Threats:** 45 original threat IDs, original inherent severity, code/fixture mapping and explicit **NOT RUN** full adversarial/browser status. High/critical blockers cannot be waived by untested assumptions.
- **Architecture:** 36 ADRs, original statuses and implementing issue references; no conditional/pending decision silently promoted.
- **Release:** original 18 deployment (`DEP-01..18`) and 16 source-11 (`G-01..16`) gates remain **BLOCKED**. The 409/412 API conflict (`SPEC-CONFLICT-001`) remains open and blocks a client release decision.
- **Launch:** `engineering/assurance/launch-decision.json` is an exact deterministic **NO_GO**; current evaluator finds **219 outstanding evidence conditions** spanning requirement, threat, ADR, gate, conflict and live/operator signoff. This is not a security finding count.
- **Manual future work:** `engineering/assurance/manual-acceptance.md` lists real HTTP/browser/DB fault/AI/SSRF/media/CDN/billing proof; `operator-handoff.md` gives solo maintainer commands/rollback/safety; `incident-tabletop.md` records **source-only** scenario walkthroughs, explicitly not live drills.
- **CI and release:** unprivileged `.github/workflows/verify.yml` now checks `check:assurance`; protected release workflow `.github/workflows/release-production.yml` invokes `verify:issue20:offline`, still requires manual approval and real DEP/G manifest. No automatic Git release and no deployment authority is introduced by a JSON change.

## Issue 20.1–20.10 — source work versus actual completion

| Issue | Source deliverable/observed test | Status of requested full acceptance |
|---|---|---|
| **20.1** | Source-derived crosswalk and 29 anti-waiver tests | **BLOCKED:** all canonical requirement/threat/ADR evidence still needs actual review |
| **20.2** | 33 new hostile-boundary source tests plus inherited account/tenancy regressions | **BLOCKED:** real HTTP, OAuth/CSRF/browser, bundle leaks and durable Mongo side effects |
| **20.3** | Nine two-tenant fake-transaction lifecycle scenarios with observable state effects | **BLOCKED:** real MongoDB atomicity/retry/transaction proof; `SPEC-CONFLICT-001` |
| **20.4** | Seven local-motion/target acceptance unit tests; opt-in anonymous Chromium local helper | **BLOCKED:** editor keyboard/touch, screen reader, responsive/zoom, real app; helper not run |
| **20.5** | Cross-module fake-Mongo publication/moderation/deletion scenarios and explicit test matrix | **BLOCKED:** authenticated end-to-end owner/visitor/admin browser journeys |
| **20.6** | Testable reduced-motion/quality fallback assertions and Lighthouse+Web Vitals acceptance procedure | **NOT RUN:** production-like pages, real devices and percentile metrics |
| **20.7** | 33 security probes for SSRF/media/private/AI boundaries plus earlier suites | **BLOCKED:** real provider egress, privacy, scanning, quota and deletion behavior |
| **20.8** | Provider/TLS/alias/CDN/zero-billing proof checklist, existing safe host probes | **BLOCKED:** all real-host and no-charge/provider eligibility gates |
| **20.9** | Incident and retirement source tabletop checklist referencing Issue 19 runbooks | **BLOCKED:** actual operator rehearsal/rollback/provider logs |
| **20.10** | Deterministic NO_GO, complete reference packet, handoff, gated CI/release | **BLOCKED:** actual launch certification/operator/human signoffs; output is an actionable NO_GO |

## Immediate operator action

**Do not launch or register real users.** Fix/verify a clean dependency installation and complete Next.js build in an isolated approved environment; run a local real MongoDB transaction and browser acceptance matrix; resolve `SPEC-CONFLICT-001`; then verify lawful zero-spend host eligibility, no-card/no-overage hard stops, privacy/retention, asset licenses, DNS/TLS, OAuth, CDN/media suppression, actual quotas, legal notice and operator signoffs. Recheck every source 11/10 gate with restricted, authentic evidence before a separately approved manual release. No date or production-readiness claim is implied.

**Trace:** source 02 requirements, source 07 threats, source 10 DEP, source 11 T/G, source 12 ADR and source 13 Issue 20; corresponding machine-readable files in `engineering/assurance/`, plus existing Issue 19 evidence. All twelve specs and the original implementation plan remain normative and unmodified.
