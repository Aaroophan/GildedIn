# Issue 12 — observed local implementation and verification evidence

**Project:** GildedIn · **Date:** 2026-11-29 · **Baseline:** this turn's user-supplied `GildedIn.zip` and `13-implementation-plan.md` · **Authority:** original 12 normative specifications and Issue 12.1–12.10 plan preserved. **Decision: PRODUCTION NO-GO.** Synthetic source/data tests are not real provider, browser, production, legal or full Next.js acceptance.

## Implemented boundaries and coverage

| Plan | Source changes | Observed local evidence | Unclosed gate |
| --- | --- | --- | --- |
| 12.1 | Private-object-storage port; test memory and development-only private filesystem adapters; runtime hard-deny for production and provider-due-diligence ledger | Production-enable denial tests; no provider called | No genuinely zero-charge managed provider selected, terms/egress/physical quota/region/opt-out **BLOCKED** |
| 12.2 | Owner/session/CSRF-scoped idempotent upload intent, 15-min short-lived reservation, bounded binary staging and global/per-owner quota CAS, server key grammar | Two-owner, duplicate/fingerprint, missing, forged, concurrent near-cap and wrong-owner fake-Mongo tests | Real quota/DB index and provider signed capability **BLOCKED** |
| 12.3 | Signature-matching, size/dimension-limited Sharp decoder, EXIF rotation, metadata-stripped WebP display/thumb, verified byte hashes | Unit dangerous MIME/extension; optional synthetic actual Sharp/EXIF demonstration; static isolation checks | Sandboxed real decoder time/memory/bomb fuzz and deployed Sharp ABI **BLOCKED** |
| 12.4 | Bounded conservative PDF header/trailer/object screening; owner-only attachment download, no sniff/CSP, PDF public eligibility denied; no AI extraction | PDF active-content/malformed/suspicious fixtures; owner/private route tests | **PARTIAL**: full vetted structural parser/scanner and safe isolated inline View not implemented, public PDF must remain denied |
| 12.5 | Private staged/processing/ready/rejected/deleting transitions; physical actual-charge commit, duplicate finalize, upload/cancel recovery and cleanup-on-unsafe | Synthetic missing bytes/finalize replay, storage/metadata failure, release/refund consistency | Real MongoDB interruption and object-store callback proof **BLOCKED** |
| 12.6 | Owner media library, original/physical usage, thumbnails, alt-or-decorative, focal/crop, staged cancel/retry hints, private canvas/preview linkage | Parser/contract, owner view and source checks; owner image delivery digest validation | Browser mobile/touch/zoom/alt/visual preview **BLOCKED** |
| 12.7 | Fresh draft and retained-release reference scan; fail-closed ordinary deletion and idempotent tombstone/physical cleanup | Synthetic release retention, no-delete-while-bound, uncertain DELETE holds charged capacity | Real publish-then-GC race, three release activation/restore **BLOCKED** (Issue 13) |
| 12.8 | Recent-auth and restricted audit; immediate privacy-erasure tombstone; separate erasure-impact reference list; repair-required semantics without editing immutable release; provider cleanup/refund only when proven | Fake-Mongo recent-auth denial/audit/no-content; erasure mid-normalization and interrupted finalize | Real cache invalidation, external provider erasure/backup semantics **BLOCKED** |
| 12.9 | Owner private safe binary routes, public active-release/mediaRefs/live-policy gated image endpoint, restrictive `no-store`,`nosniff` and CSP disposition | Static public/owner no-cache and fake-release approval/erasure tests | Real active release, public host/subdomain/CDN revocation and browser CORS/CSP **BLOCKED** |
| 12.10 | Full synthetic unit/integration/security suite, physical ledger CAS race & failure injection, local-only administrative quota initialization/reconciliation script | **454/454 tests passed** with 42 Issue 12 tests; 5 isolated TypeScript configurations; 231 TypeScript/TSX syntax files | End-to-end provider, browser, production capacity/egress and vulnerability scanning **BLOCKED** |

## Reproducible observed results

```bash
npm run verify:issue12:offline
```

**PASS, 454 / 454 tests, 0 failed**; 412 prior regression tests preserved plus **42 new Issue 12 cases** (11 pure-unit, 23 synthetic fake-Mongo integration, 8 static/security). The suite also passed the **97 canonical requirements / 36 ADR / 18 deployment gates inventory**, **191 source import-boundary files**, secret checks, supply-chain lock validation, licenses/CI review, historical visual/editor/autosave source checks and `scripts/check-media-contracts.mjs` with 11 media source modules. The old quota fixture was corrected to use distinct media identities per competing upload; strict uniqueness was not weakened.

The following isolated checks were **actually executed and passed** with preinstalled TypeScript 5.8.3 and (for four non-domain configs) preinstalled Node type definitions:

```bash
tsc --noEmit -p tsconfig.domain.json
tsc --noEmit -p tsconfig.content.json --typeRoots /opt/nvm/versions/node/v22.16.0/lib/node_modules/pptxgenjs/node_modules/@types
tsc --noEmit -p tsconfig.tenancy.json --typeRoots /opt/nvm/versions/node/v22.16.0/lib/node_modules/pptxgenjs/node_modules/@types
tsc --noEmit -p tsconfig.identity.json --typeRoots /opt/nvm/versions/node/v22.16.0/lib/node_modules/pptxgenjs/node_modules/@types
tsc --noEmit -p tsconfig.persistence.json --typeRoots /opt/nvm/versions/node/v22.16.0/lib/node_modules/pptxgenjs/node_modules/@types
```

An additional global TypeScript AST parse of `src/`, `tests/`, and `scripts/` validated **231 TS/TSX files, zero syntax diagnostics**. This is *not* a substitute for full React/Next/NextAuth typechecking, bundling or hydration, which could not be completed without the unavailable dependency/provider environment.

**Real image-processing microproof:** A wholly synthetic PNG containing deliberately embedded EXIF marker was normalized using a machine-preinstalled Sharp 0.34.5 implementation. The resulting WebP display and thumbnail buffers did not carry the EXIF/ICC/XMP canary; output sizes were measured, not asserted from file extension. `sharp` was promoted to direct dependency **`0.34.5`** from an already-present lockfile entry with integrity; the package lock was not artificially upgraded or backed by an unverified version. This proof does not establish a deployed codec ABI, exhaustive decompression-bomb resistance or provider content handling.

## Security side-effect observations

- Admission is server-side and uses current owner account, revocable session, portfolio status, exact file content count and global one-document quota. A malicious claimant cannot select the Mongo filter, storage key, release pointer or quota. Synthetic concurrency shows no double-grant when global physical remaining capacity is insufficient. The upload state is not public authorization.
- Replaying the same intent or finalize returns the same logical outcome. Calling finalize during privacy erase or deleting/approving a foreign owner's media never yields an accessible object. On interrupted provider DELETE or unknown physical state, capacity remains charged and media is tombstoned until cleanup is confirmed.
- New normalized image display/thumb bytes are served only from digest-verified private keys. The original and staging bytes are never returned to the browser; PDF stays private attachment-only. Image `ready_public` means content-approval candidate, **not publication**. No AI consent is inferred.
- A retained synthetic immutable release media reference blocks ordinary delete; erasure captures a bounded `privacyErasureImpact.releaseIds` snapshot without altering release bytes. Historical reads fail after the tombstone. Issue 13 restoration must reject/repair tombstoned media; no real successful three-revision publication was performed here.
- Public media requests must pass the fresh live-policy resolver and active-release media-reference check. The source returns `no-store` instead of claiming immutable CDN content is immediately revocable. Local fake-release service test validates allow/deny states only, not end-to-end anonymous publishing/host cache headers.
- The operator-only local quota script explicitly requires loopback `gildedin_local`, local canonical origin, no cloud environment and quiesced cleanup; cannot be used against a production connection by changing only a command argument. It was inspected and source-tested; **a real MongoDB operation was not performed**.
- Uploaded `.env` and personal/prototype media are excluded from the work tree and deliverable; no real customer data, OAuth provider secrets or paid storage request used.

## Unresolved P0 / provider-specific gates

**No production deployment may be approved.** Current blockers are: (a) managed zero-charge storage provider legal/billing/privacy/egress and deletion proof, ADR-017 and OPS-001/005/007; (b) robust PDF parser/scanner plus isolated optional View UI, MED-001/005; (c) real live database atomicity/migrations and auth/cookie/origin, TEN-002/SEC-003/004; (d) complete installed Next 16/React/NextAuth/Mongo/sharp build and live client rendering; (e) actual browser accessibility, high zoom, CSP, touch, screen reader and malicious image/PDF fuzz; (f) public active releases and restore/GC races (Issue 13), and anonymous public rendering (Issue 14). `npm run verify:issue12:full` is a **future acceptance chain, not a passed test**. Issue 11 `SPEC-CONFLICT-001` (409 vs 412 `If-Match`) remains open and unaffected.

Do not mistake *private PDF download after conservative screen* for a fully screened public résumé; the PDF part of Issue 12 is intentionally marked **PARTIAL / release BLOCKED**. Do not claim remote CDN purge guarantees or refunds before provider evidence.
