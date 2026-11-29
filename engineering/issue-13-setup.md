# Issue 13 — validated immutable publication, propagation and restoration

**Authority:** the twelve unchanged normative specifications in `docs/specifications/01..12`, especially 02, 03, 05, 06, 07, 08, 09 and 11; exactly Issue 13.1–13.10 of `docs/specifications/13-implementation-plan.md`.

**Status:** source implementation and deterministic synthetic tests PASS; real runtime and production acceptance **BLOCKED / PRODUCTION NO-GO**. Never treat fake Mongo or a local framework cache callback as proof of Atlas transactional support, CDN propagation, wildcard DNS/TLS, safe media egress, OAuth or provider zero-charge guarantees.

## Owner journey

1. Open `/dashboard/tools/publishing` while signed in on the **verified apex**. The page reloads the *server-acknowledged* draft revision and current retained releases. The editor, private preview and publication are separate actions. Editing alone never changes the public active release.
2. Select **Run publication checks**. `POST /api/v1/portfolios/{portfolioId}/publish/validate` uses owner session and CSRF even though it does not mutate content. The report lists blockers/warnings, exact canonical UTF-8 payload bytes, applicable media references and route count. Invalid reports have HTTP 422 and do **not** insert a release. The owner sees repairs; client validation is never a permission grant.
3. Review the report, check the explicit publish consent and select **Publish revision N**. `POST /api/v1/portfolios/{portfolioId}/publish` requires `If-Match: "rev-N"`, matching `{draftRevision:N}`, current CSRF proof, and an `Idempotency-Key`. A stable per-revision browser-session key is reused after an uncertain response. The server owns the account/portfolio, generates the operationId/releaseId, hashes the key with HMAC and persists a bounded operation lease. Never retry a lost response with an unrelated key.
4. The server compiles one saved revision into versioned semantic HTML/CSS instructions, public-only typed content, normalized design tokens, route/SEO/search artifacts, and media ID manifest. It rejects unapproved media, hidden/private fields, invalid composition/links, malformed records, and payloads over **102,400 UTF-8 bytes**. Public PDF approval is deliberately denied until a verified scanner/viewer is implemented. Source images and other binaries are outside release bytes.
5. A valid prepared `ReleaseRecord` is **write-once**; its presence is not publication. Inside a real MongoDB transaction, the workflow rechecks account/session, draft revision, live owner/portfolio status, moderation, active pointer, referenced public media and operation fencing token. It writes draft/media publication fences, then atomically switches `activeReleaseId`, increments sequence and records an audit event. Failed transactions leave the previous active release authoritative. An unknown response can be reconciled against `lastActivatedOperationId` without republishing.
6. After activation, the operation is **propagation_pending** unless a *verified* propagation adapter reports end-to-end success. Current Next.js runtime calls targeted `revalidatePath` but returns `verified:false` because this alone cannot confirm CDN/edge receipt. **Recheck cache propagation** repeats the safe invalidation, does not compile or activate a second release, and does not claim completed delivery from local callbacks. Previous immutable release content may remain cached until eligible edge invalidation completes; live policy must still deny suspended/disabled/erased content.
7. **Retained releases** list active and the two most recent successful versions. Completed/active publication is recognized by the authoritative sequence/pointer, not by an unactivated prepared document. A conservative transactionally fenced cleanup removes older successful records and unactivated failed-terminal preparation orphans. It never deletes shared physical media as a side effect. Actual provider-derived artifact cleanup and edge expiry remain deployment gates.
8. **Restore as private draft** requires selecting a retained historical release, matching current `If-Match` revision, unique `X-Client-Mutation-Id`, explicit `RESTORE_DRAFT` confirmation, release compatibility and still-ready owned media. The transaction creates a new private draft revision; **it never changes `activeReleaseId`**. Review and separately Publish the restored draft. Any open editor tab with the old revision must reconcile first.
9. **Historical preview** lives only at `/dashboard/portfolios/{portfolioId}/releases/{releaseId}` behind authenticated apex ownership, no-store/noindex. It renders the immutable release's semantic plan in a read-only owner view and does not make the old release publicly accessible. Existing public read and public media APIs still gate on the current active pointer and live suppression policy.

## Reproduce local checks

```bash
npm run verify:issue13:offline
npm run check:publication-contracts
npm run typecheck:domain
# On a correctly installed environment:
npm run typecheck:persistence
npm run verify:issue13:full
```

The offline suite includes all earlier Issues 1–12 regressions, synthetic draft/release/mutation transaction cases, statically checked owner route isolation, requirements and CI tests. For the five isolated TypeScript projects, project dependencies or reviewed external Node type definitions are required. The full chain requires actual Next/React, MongoDB and OAuth dependencies, a disposable real database, and browser/provider tests.

## Live and operational gates

- **BLOCKED:** verified MongoDB tier transaction availability, unique indexes, snapshot write-conflict behavior, retryable writes and crash recovery across separate instances. The fake transaction runner is serialized rollback, not proof of concurrent MongoDB semantics. No production state is accessed for testing.
- **BLOCKED:** Next.js server render/typecheck/build, authenticated browser flows, CSRF/cookie/hostname checks against actual apex and tenant hosts, tab races, assistive technologies, scroll/zoom/touch and CSP nonce behavior. Historical view is source-integrated, not visually verified.
- **BLOCKED:** release/media provider hard quotas, secure image delivery and correct no-store/private staging, physical object deletion, PDF scanner, CDN/path propagation and invalidation, cache poisoning and true end-to-end rollout.
- **BLOCKED:** DNS/TLS wildcard, provider legal/privacy/AI opt-out/zero-cost checks, independent backups (not guaranteed), real production policy/moderation/accessibility/security acceptance. AI is **unavailable** until Issue 16 explicitly generates matched, approved release-bound context. Old ready contexts are invalidated transactionally when a new release activates.
- **SPEC-CONFLICT (already recorded in Issue 11):** source 06 409 domain revision conflict vs RFC conditional 412; this implementation uses **409** for publish revision conflict and does not silently rewrite the specification.

**No deployment is approved by this implementation.** Actual public portfolio SSR/search/detail rendering remains Issue 14. User interface labels must not claim propagation completed merely because the active pointer changed; a valid immutable release may be active before a public route is fully deployed.

See [publishing contracts](publishing/contracts.md), [measured evidence](evidence/issue-13-report.md) and [13.1–13.10 status ledger](evidence/issue-13-status.json).
