# Issue 12 — media trust, storage and lifecycle contracts

Normative owners: source 02 (`MED-001`..`MED-005`, `OPS-001`, `OPS-005`), 05 (media and reservation records), 06 (narrow owner-scoped API), 07 (`TH-13`,`TH-14`,`TH-25`,`TH-43`; no sniff/CSP), 08 (physical quotas, cleanup, publication), 10 (zero-charge provider gating), 11 (`T-MED-01`..`T-MED-05`), 12 (`ADR-017`,`ADR-018`). Plan 12.1–12.10 remains authoritative. A synthetic success is not proof of secure external storage.

## Authority and invariant map

| Boundary | Authoritative condition | Failure behavior |
| --- | --- | --- |
| Application/provider | `requireMediaWorkspace` can select only an explicitly enabled local private filesystem; production feature disabled | deny with unavailable response; never fall back to public bucket or fee-bearing provider |
| Owner read/mutation | Exact trusted apex Host, live session, account status/securityVersion, owner/portfolio, request Origin and mutation CSRF | generic no-store 401/403/404; never accept account ID from body |
| Proposed intent | JSON allowlist (`name`,`mimeType`,`bytes`), pathless display name, extension/type proposal, size limit and idempotency key | reject without staging capability; declared data is not verified |
| Capacity | One MongoDB `global:media` CAS ledger tracks original counts/bytes by portfolio *and* physical global bytes of staging + originals + WebP variants | deny at hard cap before bytes; do not refund uncertain physical resources |
| Private storage | Server-generated opaque `mediaId`,`reservationId`,`stagingKey`, exact key grammar, private adapter | never store user paths; no direct public fetch/list/presigned links |
| Staging and finalize | Exact committed intent, exact body bytes, bounded decoder, fresh owner state, SHA-256 output and verified physical costs | reject/quarantine/hold charged lease until cleanup proof; do not mark ready early |
| Verified image | PNG/JPEG/WebP exact signatures, Sharp decode ≤4096×4096, rotate and re-encode to metadata-free WebP display/thumb | unsupported, corrupt, multi-frame/oversized media denied; original not delivered |
| Verified PDF | `%PDF` structural pre-screen with restrictive active-content denial, no inline delivery; full parser/scanner **absent** | private-only attachment; `parseOk:false`, AI-denied, cannot approve/publicly serve |
| Image accessibility | Explicit alt text or decorative flag plus bounded focal (0–1) and closed crop presets | cannot enter `ready_public` from client DTO fields directly |
| Draft binding | Same owned `portfolioId`/`mediaId`, state `ready_public`, existing typed draft media refs, revision CAS | never import foreign ID or silently change publish pointer |
| Ordinary deletion | Scan draft and all retained release media refs; fresh scan at delete | `MEDIA_IN_USE`; keep referenced files and variants intact |
| Privacy erasure | Recent session reauth, minimal durable audit, media `privacyErasedAt` tombstone, physical best-effort cleanup | deny all owner/public delivery immediately; retain charged bytes while physical state uncertain |
| Public delivery | Trusted current canonical slug/host, current moderation/visibility, active release, media ID in release, approved normalized image variant | fail closed; revocable responses `Cache-Control:no-store`, `nosniff`, restrictive CSP |

**Counts:** 15×1,048,576 original bytes and 30 original media files per portfolio; 1×1,048,576 per raster input, 2×1,048,576 per PDF; 4096² pixel maximum. Variants do not multiply the 30-original count but **do** consume global physical capacity. A logical per-owner limit is not a promise of global provider availability. Reservations have a 15-minute TTL and must be checked at read time; TTL/maintenance cleanup is best effort.

## State model and idempotency

`intent_issued → (private staged) → processing → ready_private → ready_public`. Rejected/expired/unfinished intents are canceled only after private cleanup; ordinary deletions use `deletion_pending → deleted` after physical cleanup/refund. Privacy erasure may enter `deletion_pending` during any stage. A second finalize of an accepted result returns the same logical media identity without double billing; other admission retries with the same idempotency key must match content declaration. A missing response or metadata-write failure must not be treated as proof that no bytes were committed; reserved/committed state remains held until reconciliation.

Image readiness is independent of release approval. The owner `ready_public` flag means accessibility/processing eligibility **only**, not that any current released page references it, and never means AI text extraction consent. The `publicBytes()` read checks active-release mediaRefs and current live policy separately. PDF never transitions through image approval. Publish/restore in Issue 13 must reject any media tombstoned or no longer server-verified.

**References/erasure:** immutable historical release records are not edited in place. A privacy-erased media ID becomes permanently unservable even if a retained release references it. Any restored release that references a tombstoned ID must be rejected for repair during Issue 13's compiler/preflight (the release itself remains immutable). External CDN/browser caches and independent backups cannot be assumed erased immediately; revocable media is served `no-store` for that reason.

## Response privacy and browser review

JSON and binary owner endpoints return private/no-store/noindex, no provider credentials or object storage paths. Binary is emitted from server-owned metadata-bound keys after digest validation with MIME and safe `Content-Disposition`; PDF forces attachment. Unknown variant, wrong tenant, dormant/disabled portfolio, expired session, revoked media, unsupported object state and absent storage return a typed fail-closed error. A production public image route requires both a verified release and the local/managed media reader; until that reader and Issue 13 are proven it intentionally cannot serve actual public media.

**Known limitations requiring closure:** no managed zero-charge object store has passed feasibility; no complete PDF parser/malware scanning or isolated inline viewer; decoder isolation and provider physical/egress tests not established; live Mongo/BSON transactional behavior/unique-index installation, real session/CSRF host checks, browser header/a11y and production release behavior all **BLOCKED**. Nothing here is a substitute for formal security review.
