# Publication compiler, operation journal, restore and cache contracts

## Modules and fixed trust boundaries

| Source | Responsibility | Never assume |
| --- | --- | --- |
| `src/domain/publishing/compiler.ts` | Deterministic public-only projection, normalized semantic plan, URLs, SEO/search artifacts, 102,400 UTF-8-byte canonical payload gate and historical restore source. | Draft is public; media state is owner-claimed; AI approved merely because a section is public. |
| `src/infrastructure/mongodb/publication-workspace.ts` | Authenticated publication, preflight, bounded attempt lease, HMAC idempotency, status, revalidation and restore. | Client controls identifiers/pointer/owner; a network timeout means commit failed. |
| `src/infrastructure/mongodb/repositories.ts` | Write-once prepared release, atomic compare-and-activate, session/owner/draft/media/policy checks, retained history, cleanup fencing. | Prepared release is active; an old policy/cache result authorizes a public read. |
| `src/server/publication/http.ts` | Apex-only, CSRF-protected bounded commands, typed revision/idempotency preconditions, non-cacheable status and error responses. | CORS/SameSite/SSR route groups substitute for authorization. |
| `src/ui/owner/publication-manager.tsx` | Owner consent, blockers and warnings, saved revision, operation status, recheck, three-release history, deliberate restore. | Animation/spinner/client button proves a durable operation. |

## Persistence and concurrency protocol

A publish intent is HMAC-SHA256-scoped to current account, portfolio, command and caller key; keys are never stored in plaintext. The unique index on `(portfolioId,idempotencyKeyHash)` allows exact replay with the original `draftRevision` fingerprint and rejects incompatible reuse. An expiring fenced lease prevents two server instances from advancing one operation simultaneously. Different keys racing the same portfolio are guarded by release sequence uniqueness, active-pointer compare-and-swap and stale-draft rejection.

Preparation uses a deterministic, fully validated release hash over the canonical UTF-8 bytes; a stored release is append-only. Promotion uses the official Mongo transaction runner and a **single control pointer write**. Before commit, it rechecks actor security/session expiry, draft revision, moderation, active pointer/security version/sequence and publicly usable media. Draft `publicationFence` and media `publicationFence` are updated in the same transaction, forcing overlap with concurrent autosave/erasure to conflict rather than silently pass validation. A mandatory restricted `publication.activate` audit event is included in the transaction. Prepared orphans remain private; failed-terminal unactivated records may be reclaimed with a maintenance write fence so the next valid publish cannot be blocked forever. 

Operation stages are `received → validating → preparing → prepared → activated → propagation_pending → completed` with `failed_retryable` or `failed_terminal` at distinct failure points. A network exception after pointer activation must inspect `lastActivatedOperationId`, never blindly produce a second release. A committed pointer remains authoritative even if cache/AI reconciliation fails. The runtime `revalidatePath()` callback is a hint and **cannot** set completed without a real confirmed propagation adapter.

`publishSequence` identifies successful activated releases; history returns at most three. Prepared records are not counted as successful. Transactional pruning writes the same maintenance fence used by historical restoration; deleted release artifacts do **not** imply shared media bytes are safe to erase. Historical restoration verifies the release remains one of the retained versions *inside the transaction*, checks renderer/compiler version, validated content and ready media, creates new revision through compare-and-swap and preserves every other control-plane field.

## Explicit privacy and version choices

The immutable payload contains public-candidate permitted content, semantic CSS/structure, schema metadata, safe design tokens, bounded navigable routes, media references, and a **public-only** restorable source. A separate bounded derived search/SEO artifact is created from the same compilation; it never reads mutable content after activation. All restored AI approvals become denied. Old ready AI contexts are invalidated atomically when a new active pointer is chosen. No external Groq job or AI context is assumed available in Issue 13; its release-bound preparation gate belongs to Issue 16.

PDFs remain **private**; structural parsing alone is not adequate approval for public content. Only verified, metadata-cleaned, approved image variants are eligible for an immutable published manifest. Public image URLs are always gateway-scoped and recheck the current active release and moderation policy, never raw storage keys. Any byte or schema mismatch rejects the release; the compiler does not truncate to fit 102,400 bytes.

A release `contentHash` is SHA-256 over the canonical payload bytes, **not** its mutable draft or derived artifacts. The current contract uses the source-02-defined binary KiB unit and preserves the open 409-versus-412 conditional-precondition specification discrepancy for explicit resolution rather than guessing.

## Test limits

`tests/integration/issue13-publication.test.ts` uses a synthetic **single-process** Mongo representation, deterministic clock, and fake transaction runner. Its coverage includes competing revisions, missing ownership, idempotency, validation denial, interrupted preparation/pointer/audit, terminal orphan recovery, retention, restore without republishing, offline revalidation, stale AI context and no private sentinel in artifacts. Actual distributed transactions, live CDN/host behavior, session cookies, browser accessibility and real storage have **not** been proven; see the evidence report.
