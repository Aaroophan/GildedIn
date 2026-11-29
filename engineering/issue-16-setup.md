# GildedIn — Issue 16: release-bound Gilden AI

**Scope:** 16.1–16.10 from `docs/specifications/13-implementation-plan.md`. **Status:** source implemented and synthetic security checks pass; live deployment acceptance **BLOCKED**. **Production: NO-GO**. No provider credentials, real visitor questions or production data were used in local verification.

## Offline verification

```bash
node --version                    # tested with Node v22.16.0
npm run verify:issue16:offline   # all previous issues + Gilden tests, boundaries and domain TypeScript
npm run check:gilden-contracts
```

The observed `verify:issue16:offline` result is **574 passed, 0 failed, 0 skipped** (529 prior + 45 Issue 16), including tests for malicious approvals, source leakage, release/policy mismatch, fabricated citations, cross-account denial, quota-store failure and in-flight policy revocation. All application source/tests were syntax parsed successfully (302 TS/TSX, 0 syntax errors). `npm run typecheck` is **not successful** because the extracted source archive lacks runtime npm dependencies (Next, React, Node types, Auth.js/MongoDB, etc.), and a full `next build` and browser checks were **NOT RUN**. Do not treat static tests as evidence of an operating service.

## Owner workflow

1. Sign in at the verified apex and open `/dashboard/tools/gilden` for your owned portfolio. The assistant defaults **OFF**; no publication or portfolio creation enables it implicitly.
2. Select AI-approved published sections and individual fields, author up to six curator-reviewed FAQs, and save these to the **private draft** using its current revision. Newly added fields remain denied. This does not affect the current public release.
3. Explicitly **Publish** a validated draft through the existing Issue 13 publication flow. The compiler freezes a bounded Gilden source candidate projection inside that new immutable release. A separate context builder prepares a release/policy/checksum-matched AI context; a failed build never blocks public portfolio delivery and never uses an older context as fallback.
4. Review `/api/v1/portfolios/{portfolioId}/ai-knowledge-preview` for the **currently published** source text and IDs. The owner can approve the real consent disclosure and enable Gilden through a version-checked, audited live policy change only when the active release has meaningful approved intro knowledge and can produce a ready context. Toggle Pause/Disable or revoke source IDs to immediately invalidate old AI policy. A draft knowledge approval change does not secretly change an active public source.
5. Owners can inspect bounded monthly usage from `/api/v1/portfolios/{portfolioId}/ai-usage` when the quota store is reachable. An unavailable quota/failure count is displayed as unavailable, never invented.

## Visitor workflow and deployment gates

On an enabled and eligible active portfolio (path or verified subdomain), an optional floating **Ask Gilden** trigger opens an accessible dialog, explicitly names AI, and explains the separate provider data transfer. The visitor first obtains a short-lived anonymous signed cookie, then sends a bounded English question. Only current approved release source snippets are sent; model answers are validated against active release source IDs and response output contains server-built citations. Canceled/failed responses remain marked interrupted and their quota is not refunded. Conversation state is in browser memory and is lost on refresh. Public content and owner contact links work if Gilden is disabled.

**Before any live activation**, the maintainer must prove exact host/Origin routing and cookie scope, real MongoDB transactions/audit, actual Groq privacy/training/retention and free-usage constraints, Redis atomic multi-instance limits, a hard absolute zero-charge no-overage cap, trusted edge IP, provider model/version and timeout behavior, production deployment CSP, accessibility and reduced motion. The application checks `FEATURE_AI_PLATFORM=on`, `APP_ZERO_CHARGE_APPROVED=true`, `APP_GROQ_ZERO_CHARGE_VERIFIED=true`, `APP_GROQ_PRIVACY_VERIFIED=true`, `APP_REDIS_QUOTA_VERIFIED=true` and `APP_TRUSTED_IP_HEADER_VERIFIED=true` plus server-only credentials. These are disabled by default in `.env.example`; setting them to `true` is only an operator assertion, **not** proof. Neither this implementation nor this guide authorizes spending or connecting a real inference provider.

**PDF approval** remains unavailable until the existing Issue 12 reviewed scan/redaction gate is implemented and proven. **SSE is post-validated chunked response delivery**, not real-time provider token generation; this intentionally avoids releasing ungrounded model text before verification. Real end-to-end incremental and interruption behavior remains a browser/provider gate.

## Code and evidence

- `src/domain/gilden/{settings,knowledge,conversation,quota,ports}.ts`: owner settings, approvals, knowledge, citation and quota contracts.
- `src/domain/publishing/compiler.ts`: publish-only Gilden sources; publication remains independent of AI availability.
- `src/infrastructure/mongodb/{gilden-workspace,ai-context}.ts`: tenant-scoped, policy-generation and source-checksum trust chain; mandatory audit for live changes.
- `src/infrastructure/gilden/{groq,redis-quota}.ts`: model and shared atomic counter adapters, default unavailable without actual provider verification.
- `src/server/gilden/{http,owner-http,session,available}.ts`: public and owner routes, anonymous cookie and conditional widget availability.
- `src/ui/{gilden/widget,owner/gilden-settings}.tsx`: opt-in public dialog and owner settings.
- `tests/{unit,integration}/issue16-gilden*.test.ts`: 45 new synthetic regression tests.
- [Detailed trust contract](gilden/contracts.md), [observed verification](evidence/issue-16-report.md), [per-subissue status](evidence/issue-16-status.json).

All 12 normative specifications and the implementation plan remain unmodified. The packaged source excludes the input ZIP's private `.env` and personal/prototype media. Current status **PRODUCTION NO-GO**.
