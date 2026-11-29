# Issue 13 — observed source implementation and local verification evidence

**Project:** GildedIn · **Evidence date:** 2026-11-29 · **Input:** the current user-supplied `GildedIn.zip` and `13-implementation-plan.md` · **Authority:** unchanged twelve source specifications and Issue 13.1–13.10. **Production decision: NO-GO.** Nothing in this report claims real hosted deployment, a functioning production MongoDB/CDN, browser acceptance or a completed published public site.

## What was observed locally

- Fresh extracted Issue 12 source was verified as the input; private `.env` and personal/prototype media were excluded. The same uploaded plan was confirmed byte-identical to the canonical plan under `docs/specifications/`.
- **Baseline:** 454 synthetic/regression tests passed before Issue 13 changes. **After implementation:** `npm run verify:issue13:offline` PASSED with **478/478 tests, zero failures** (454 regressions + 24 Issue 13 fake-Mongo integration cases). Requirements inventory, dependency boundaries, source secret/supply-chain/license/CI controls, visual/editor/autosave/media checks and new static publication source-contract checks all passed.
- Five isolated domain/content/tenancy/identity/persistence TypeScript projects passed using preinstalled Node type definitions for the last four where needed. `tsconfig.domain.json` passed normally. TypeScript parser found **zero source syntax errors across 204 TS/TSX source files**. These checks are narrower than a complete Next.js build and do not prove React hydration or SSR behavior.
- Valid synthetic first saved draft yielded deterministic bytes/hashes; generated release became active with the expected single pointer, returned `propagation_pending`, and remained stable across exact idempotent replay. No arbitrary draft navigation/SEO/AI sentinels were serialized into the release. Invalid mandatory content and stale revision were denied without creating an active release.
- Two fake owners tested foreign preflight, operation read, recheck, release list and restore denial. Explicit RESTORE_DRAFT confirmation plus revision CAS produced a new private draft revision; replay with the same mutation token produced no double revision; the active release ID and historical record did not change.
- Simulated failures before insert, during pointer update and on mandatory audit insert preserved the active-pointer boundary and allowed same-key retry when appropriate. Simulated fourth successful publication retained the three newest releases; terminal orphan cleanup freed a blocked sequence. Controlled cache callback failures left the already-active release untouched; a confirmed **synthetic** cache callback could close the operation, but the shipped Next runtime deliberately never claims edge confirmation.
- A synthetic ready AI context bound to an earlier release was marked invalidated when a newer release activated. No external AI call was made; the Issue 16 context build/provenance protocol is not implemented here.

## Evidence map

| Plan | Implementation | Deterministic local proof | Remaining release gate |
| --- | --- | --- | --- |
| 13.1 | Private preflight, static/semantic/relationship/media validation and structured blockers | Invalid Hero/introduction direct publish denial, report consistency, source contract inventory | Real browser/a11y/security validation BLOCKED |
| 13.2 | Pure public-only release compiler, normalized source, exact UTF-8 bytes, SHA-256 hash and source-bound search/SEO/route metadata | Repeat compiler equality, byte/hash calculation, private canary absence | Real public rendering and edge tests BLOCKED |
| 13.3 | HMAC idempotency key, fixed fingerprint, operation journal, owner reads and fenced leases | Exact replay, different-key no-change denial, foreign operation denial | Cross-process/real Mongo concurrency BLOCKED |
| 13.4 | Write-once prepare, authenticated transactional activation, draft/media fences, audit, crash recovery and failed-terminal orphan cleanup | First publish, interrupted prepare/pointer, audit failure, retry/no double release | Real Mongo transaction and simultaneous autosave/erasure BLOCKED |
| 13.5 | Targeted Next `revalidatePath`, owner status/recheck, separate active vs propagation state | Offline revalidation, pending, synthetic confirmed callback | Real CDN/edge/wildcard propagation BLOCKED |
| 13.6 | Three successful releases retention with maintenance fence; safe unactivated terminal cleanup | Four successful publications and three retained; private prepared record not counted | Live provider/media dependency/operation GC BLOCKED |
| 13.7 | Historical owner route and release-to-private-draft CAS restoration; no automatic publication | Success, stale, foreign, missing release, idempotent replay | Real browser + concurrent restore/GC behavior BLOCKED |
| 13.8 | Authenticated owner UI: preflight, explicit consent, live status, recheck, history, safe restore confirmation | Source contract checks and underlying domain tests | Real React browser hydration/a11y/zoom/keyboard BLOCKED |
| 13.9 | Deterministic release-bound SEO/search artifacts, transactionally invalidated stale AI contexts, unavailable AI default | Private sentinel absence and old-AI invalidation | Optional AI context preparation is deferred to Issue 16; real SEO delivery in Issue 14 |
| 13.10 | Two-tenant simulated crash/retry/pointer/restore/retention security matrix | 24 focused tests PASS + 454 prior tests PASS | Actual provider distributed transaction, CDN and browser tests BLOCKED |

## Discovered and preserved limitations

1. `MongoPublicationWorkspace` **requires** a real transaction runner and a current owned actor/session, and never substitutes the local fake in production. Full Next.js/React build, Auth.js/OIDC, actual MongoDB tier transaction/unique-index behavior and multi-instance races are **BLOCKED**, not passes. The npm baseline does not currently include some identity/Mongo runtime dependencies, as recorded in earlier setup artifacts; do not infer production readiness from isolated TS syntax tests.
2. The server-side deployment callback calls Next's `revalidatePath` with scoped paths and returns `{verified:false}`. It cannot certify CDN edge propagation. Gilden AI remains unavailable until real release-bound approved knowledge is prepared and validated; no Groq/provider call is made.
3. Provider billing/privacy/zero-charge, managed private object store and actual public image delivery remain **BLOCKED**. PDF structural screening is not a malware scan, so public PDF approval is denied in Issue 13. Image normalization/alt/crop from Issue 12 remains subject to the recorded live media tests.
4. Public HTML root, canonical SEO, detail routes and directory/search delivery are part of Issue 14; a successful pointer does not prove those pages already render publicly. Privacy and moderation live policy must still guard all public routes, media and derivative artifacts.
5. The prior **SPEC-CONFLICT-001** (`409` domain revision conflict vs RFC conditional `412`) remains unresolved and recorded. The source uses `409` for publication revision collision pending a reviewed normative resolution. No twelve-source specification, plan or ADR is rewritten.
6. Retained successful releases are not independent backups. Provider failures, non-guaranteed backup/uptime, lawful data erasure, runtime availability and legal/privacy review remain open launch gates.

## Commands and reproduction

```bash
npm run verify:issue13:offline
npm run check:publication-contracts
npm run typecheck:domain
# With all declared dependencies installed and a safe local environment:
npm run typecheck:persistence
npm run verify:issue13:full
```

For the isolated run in this environment, Node type definitions were supplied from a preinstalled toolchain: `tsc -p tsconfig.persistence.json --typeRoots /opt/nvm/versions/node/v22.16.0/lib/node_modules/pptxgenjs/node_modules/@types`, likewise for identity, tenancy and content. No production credentials or accounts were used. The full command includes a real app build/provider/browser and must not be marked passed without live evidence.
