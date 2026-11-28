# Issue 12 — secure image/PDF ingestion, quotas and lifecycle

**Source:** `docs/specifications/01..12`, especially 02, 03, 05, 06, 07, 08, 10, 11 and ADRs; the exact plan in `docs/specifications/13-implementation-plan.md` §§12.1–12.10. This is a **local source implementation with synthetic evidence**. **PRODUCTION NO-GO** until all P0 and provider gates are independently proved.

## Owner journey and implemented routes

1. Sign in on the verified apex using an enabled provider; create a portfolio/draft before uploading. The media library is at `/dashboard/tools/media` (server-scoped to the current owner). Without an eligible provider/runtime, the page reports that uploads are disabled. Opening the route on a tenant subdomain or in another account does not grant access.
2. Choose PNG/JPEG/WebP (≤1,048,576 original bytes; ≤4096×4096 decoded pixels) or PDF (≤2,097,152 original bytes). An exact-key `POST /api/v1/portfolios/{portfolioId}/media/intents` validates proposal, authenticates the current session, checks CSRF and reserves **both portfolio originals and global physical capacity**. The browser never chooses a storage key or exceeds the bounded request body. `Idempotency-Key` retries claim the *same* server-generated reservation/media ID only for identical file metadata.
3. `PUT .../intents/{reservationId}/bytes` stages the exact declared number of bytes in private storage. `POST .../finalize` verifies actual bytes and decoder results; images are EXIF-rotated and re-encoded as metadata-stripped WebP display/thumbnail variants. The unprocessed original and staging keys never become public URLs. A failed process retains capacity until physical cleanup is proven; it cannot silently reallocate the same byte budget.
4. Image approvals require nonempty alt text **or** an explicit decorative flag. Set one of four non-executable crop presets and bounded 0–1 focal coordinates; approval is still **only a candidate for a later explicit publication**. Open private thumbnails/display variants through `GET .../media/{mediaId}/file?variant=thumb|display`, with no-store/nosniff/CSP headers. The private canvas and saved-draft preview can reference eligible owned image IDs; autosave remains revision controlled.
5. PDF resumes are screened conservatively and available as **private attachment-only downloads**. Structural pre-screening is not a complete PDF parser, malware scanner or verified browser-safe inline viewer. PDF `parseOk=false`, AI extraction is denied, and no public PDF state can be approved until a separate security review. See the hard blocker in `media/contracts.md`.
6. `GET .../media` reports owner-only assets and quota. `DELETE .../media/intents/{reservationId}` cancels unfinished uploads after private object cleanup and refunds only verified released leases. `DELETE .../media/{mediaId}` refuses assets referenced by the current draft or any retained release. Replace by creating/attaching a new ID and removing the old reference before deleting the previous asset; do not overwrite an immutable release.
7. `POST .../media/{mediaId}/erase` requires **recent provider authentication** and atomically persists a denial tombstone with a minimal restricted audit event. Media routes deny it even when a release still references the identifier. Physical storage cleanup and quota release follow proof of actual object deletion; reports of external caches/backups cannot be guaranteed. Erasure may break a historical release; Issue 13 restoration must revalidate referenced media.
8. The separate public image endpoint `/api/v1/public/media/{slug}/{mediaId}` first verifies current host/slug policy, current active release and exact release media references. It is never a direct storage bucket URL, has no-store, and does not make a staged, private, erased or unreleased object accessible. Real active releases only arrive with Issue 13.

**Current source status:** the media runtime is disabled except when `APP_ENV=local`, `MEDIA_PROVIDER=filesystem` and `FEATURE_UPLOADS_PLATFORM=on` on a deliberately configured local MongoDB. The `memory` adapter is for isolated synthetic tests. Production configuration cannot enable media; a verified managed storage implementation has *not* been selected. No real owner or customer media should be submitted to this source package.

## Reproducible offline commands

```bash
npm run verify:issue12:offline
npm run check:media-contracts
npm run typecheck:domain
```

The offline suite runs all prior source regressions plus fake-Mongo/adapter tests; it does **not** contact cloud providers or use a live user database. Optional isolated TypeScript configurations require the project's declared dependencies or a reviewed preinstalled TypeScript/Node type environment. A full app build needs `npm ci` and the prerequisite identity/provider dependencies; all real browser and provider gates must be recorded separately.

## Operator-only local rehearsal — NOT production

1. Use a **disposable** loopback `gildedin_local` database and a verified Node 22.16+ environment. After reviewing the no-production URI/feature guard, configure `APP_ENV=local`, `APP_CANONICAL_ORIGIN=http://localhost:3000`, `MEDIA_PROVIDER=filesystem`, `FEATURE_UPLOADS_PLATFORM=on`, `MONGODB_URI=mongodb://127.0.0.1:27017/gildedin_local`, `MONGODB_DB=gildedin_local`, `MEDIA_GLOBAL_SAFE_BYTES=15728640` and no cloud deployment flags. Keep identity-provider secrets in environment injection, never source files.
2. Run `npm run media:manage:local -- --approve-local-only`. This is the **only** intended local initialization of the global quota document (existing install/migrations still apply). The initializer will refuse inconsistent quotas and cannot be used for production provider selection.
3. Run the local app with genuine authenticated disposable accounts *only after* its real Next/Mongo/OAuth compile, cookie and origin gates work. Upload synthetic images/PDFs; observe physical files under private `.gildedin-local-media/`. Never copy this directory into `public/`, the archive, deployment, Git or public object stores.
4. To reconcile expired reservations, first **stop all writers**, then run `npm run media:manage:local -- --reconcile-expired --quiesced`. It checks lease/journal state and only refunds after deleting known private keys. Processing/committed/uncertain leases are deliberately held. This is operator maintenance, not a background worker or universal automatic GC. Review the resulting ledger and actual storage counts.

`APP_ZERO_CHARGE_APPROVED` cannot be inferred from an offline result; do not set it to bypass real provider terms/billing controls. Local private filesystem is not a production-eligible managed provider.

## External / manual acceptance still required

- Real provider legal/zero-charge assessment: no mandatory card, hard quota stops, private bucket semantics, physical bytes (originals + staging + derivatives), egress/bandwidth, object delete behavior, training/privacy and region. **BLOCKED**. Do not activate billing-capable storage simply to run a test.
- Real Next.js/Auth.js and MongoDB installation, live two-tenant request/session/CSRF/transaction/unique-index tests, interrupted upload and acknowledgment reconciliation with genuine filesystem/provider failure injection. **BLOCKED**.
- Sharp decoder resource ceiling/isolation and malformed image/polyglot fuzz in an appropriately isolated real runtime; PDF vetted parser/scanner and isolated View viewer are not provided, so public PDF validation and inline viewer **BLOCKED**.
- Browser accessibility at 320px/200–400% zoom, touch/keyboard, private image crop and alt behavior, no leaked object URLs, cache/CSP/headers and actual source image metadata inspection. **BLOCKED**.
- Real release activation/restoration under Issue 13; current public API exists but there is no activated synthetic release or provider public egress evidence. **NOT RUN** for real publication.

See [media architecture](media/contracts.md), [provider due diligence](media/provider-due-diligence.md), [local evidence](evidence/issue-12-report.md) and [12.1–12.10 ledger](evidence/issue-12-status.json). The open 409-versus-412 conflict from Issue 11 is unchanged.
