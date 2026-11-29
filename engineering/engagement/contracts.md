# Engagement, inbox, analytics, directory — Issue 17 trust contract

**Normative authority:** `docs/specifications/{02,03,05,06,07,08,09,11}` and Issue 17 in the unchanged `13-implementation-plan.md`. **Data classification:** contact = owner-private short-lived PII; aggregate metrics = portfolio-private by default; directory = explicit release-approved discovery metadata.

## Trust and data flow

| Surface | Input, permission and durable effect | Safe failure / privacy rule |
|---|---|---|
| Public contact | Verified trusted host + active release + current policy + owner contact opt-in; exact same `Origin`, supported JSON, size limit, explicit `consentAcknowledged` and UUID retry key; provider-verifiable quota and optional Turnstile. One owner-scoped `contactMessages` insert with 30-day date and confirmed ACK | Reject foreign host/slug, stale release, disabled owner, attachments, unverified quota/challenge, expired policy, or invalid consent. No Gilden integration, mail relay, draft mutation, public user email or raw IP storage |
| Anonymous anti-abuse | Redis Lua atomic multi-key action limits; HMAC of short-lived coarse address from independently verified trusted ingress | Unavailable provider, untrusted ingress or unapproved zero-charge configuration returns 503; deny rather than locally falling back to unlimited writes |
| Owner inbox | Authenticated apex account/session + current owner portfolio; scoped list/detail/read/delete/export | Return nothing after `expiresAt`, even if database TTL has not removed the record. Deny guessed/cross-tenant IDs; render arbitrary body as text |
| Anonymous aggregate events | Exact same-origin active published context + released target + allowlisted event + shared admission; atomic increment of daily `portfolioId,day,metricKey,targetId` | Never accept arbitrary counts, user-supplied visitor identities, chat or contact body. No raw per-visitor event history, location or tracking cookie. Counts are approximate, not unique people |
| Owner analytics | Owned apex route with bounded day-window and aggregate-only Mongo read | No raw event timeline, IP, unique visitors or another tenant's data; unavailable is not zero |
| Public statistics | Release-frozen approved metric keys + live `publicStatisticsEnabled` + current release/policy/moderation + count >=20 | Never publish owner dashboard data or low-volume counts; opt-out immediately removes public figures, without changing immutable history |
| Directory | Apex + finite keyword/tag/cursor input, current active release and policy; `directoryEnabled=true`, published `indexingEnabled=true` and public (not unlisted) visibility | Exclude suspended, moderated, deleted, unpublished and stale cached entries; no index of owner accounts, private tags, hidden fields or popularity ranking |

**Control planes stay separate:** (1) live audited portfolio policy for contact/directory/public stats, guarded by `securityVersion` CAS; (2) privately saved SEO draft for `indexingEnabled`, `directoryTags`, `publicStatsMetrics`; (3) immutable release activation for public data; (4) operator-only provider/privacy switches. Enabling one does not imply another. AI approvals are a fifth independent boundary; chat cannot submit contact information and contact does not join AI context.

**Storage:** `contactMessages` contains only message, consent version, minimal sender reply fields, status, scoped retry fingerprint and `expiresAt` date. `analyticsDaily` contains only portfolio/day/fixed metric/public target/count. Unique index ensures single daily aggregate bucket and TTL index is advisory cleanup, not authorization. Mongo validators must explicitly allow all three boolean opt-ins even under `additionalProperties:false` (verified by new Issue 17 test).

**Request/response:** public/owner mutation route errors are bounded non-disclosing JSON, private/no-store and no credentialed CORS. Public contact 202 occurs only after acknowledged DB insert; analytics 202 means accepted aggregate increment, *not* confirmed human visit or exact analytics. Owner exports are single-message no-store attachments, never public URLs. Directory search is capped at 12 per page and has no arbitrary filter expressions.

**Evidence:** `tests/unit/issue17-engagement.test.ts`, `tests/integration/issue17-engagement.test.ts`, `scripts/check-engagement-contracts.mjs`, `engineering/evidence/issue-17-report.md`. These are local synthetic/static proofs only; actual provider, browser, concurrency and launch gates remain BLOCKED/NOT RUN.
