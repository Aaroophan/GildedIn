# GildedIn — Issue 17 setup, review and acceptance

**Milestone:** Issue 17.1–17.10: consented text-only contact, approximate aggregate analytics, and owner-opted directory discovery. **Production: NO-GO.** This source implementation depends on the twelve unchanged normative specifications and unchanged `docs/specifications/13-implementation-plan.md`. It is not evidence that live providers, browsers or legal privacy requirements have been approved.

## What exists

- **Public contact**: `POST /api/v1/public/{slug}/contact` on the apex and `POST /api/v1/public/contact` on a verified tenant subdomain. The portfolio is resolved from the trusted host, active release and current moderation policy. Name, email, optional subject/organization, message and explicit consent are validated. No files, chat-history carryover or emailed owner address are permitted. A successful acknowledged write returns 202; a network error or unacknowledged write never claims success. A visitor-supplied UUID idempotency key is tenant-bound and cannot change the message without a conflict.
- **Protected admission**: contact and optional telemetry use a bounded Lua `EVAL` operation against a separately approved Redis REST service. Ephemeral HMAC of a trusted, coarsened ingress address is used only for anti-abuse buckets; no raw visitor IP or identifier is saved in `contactMessages` or `analyticsDaily`. A missing/unverified quota store fails closed. Optional Cloudflare Turnstile is checked only on explicit submission with expected hostname/action and token freshness; never loaded on ordinary portfolio views. Real Turnstile hostname eligibility, token replay, CSP and actual zero-cost ceilings remain blocked pending operator evidence.
- **Private inbox**: `GET /api/v1/portfolios/{id}/inbox` and `GET/PATCH/DELETE /api/v1/portfolios/{id}/inbox/{messageId}`, plus a one-message `GET .../export`. Account/session and portfolio ownership are server checked; no other owner's inbox is available through an admin display. Message HTML is always treated as text. Data becomes unreadable at the exact 30-day expiry even if Mongo TTL physically lags. A bounded `reconcileExpired` operation is provided for controlled housekeeping; no anonymous cleanup endpoint exists. Per-portfolio capacity is 100 active records.
- **First-party aggregate analytics**: `POST /api/v1/public/{slug}/interaction` and tenant subdomain counterpart accept only page view, released project open or approved outbound link activation. No arbitrary event name, raw counter, cookie, email, chat, IP history or individual timeline. A current-policy check and finite quotas precede atomic count increments. Visitor automation opts out on DNT/GPC. Operator privacy verification and feature flags are default OFF. Owner summary: `GET /api/v1/portfolios/{id}/analytics?days=7|30|90` (also accepts bounded 1–90 range) with approximate UTC-day totals, not unique visitor counts.
- **Public statistics**: owner chooses `publicStatsMetrics` in the revisioned **private SEO draft**. Only an explicit Publish freezes the selection into a release. Independent live `publicStatisticsEnabled` controls visibility immediately; counts smaller than 20 are suppressed. Nothing from private inbox/owner analytics is directly serialized to a public statistic.
- **Searchable directory**: `/directory`, `GET /api/v1/directory` and compatibility `GET /api/v1/public/directory` only on verified apex. Indexable, active, unmoderated releases require both frozen `indexingEnabled` and live `directoryEnabled=true`; unlisted portfolios never appear. Bounded keyword, tag and cursor-based pagination operates over public release-derived metadata only. This is *not* a personalized recommendation, ranking or visitor-account system. The home page uses the same safe search reader.
- **Owner UI**: `/dashboard/tools/inbox` displays private messages; `/dashboard/tools/analytics` shows approximate aggregates, live contact/discovery/statistics opt-ins, and draft public metric selection. `/dashboard/tools/seo` keeps search indexing/directory tags in revisioned private draft; publishing remains explicit. The separate public Contact action is never started or submitted by Gilden chat.

## Configuration: all provider/integration gates start OFF

Use `.env.example` as a **placeholder guide only**. Never commit `.env.local` or real provider tokens. `FEATURE_ANALYTICS_PLATFORM=off`, `APP_ANALYTICS_PRIVACY_VERIFIED=false`, `APP_TURNSTILE_HOST_VERIFIED=false`, `APP_REDIS_QUOTA_VERIFIED=false`, `APP_TRUSTED_IP_HEADER_VERIFIED=false`, `APP_ZERO_CHARGE_APPROVED=false`. The `REDIS_REST_URL`, `REDIS_REST_TOKEN`, `AUTH_SECRET` and optional Turnstile site/secret keys must be independently supplied only after provider terms, free quotas, allowed hostnames and edge trust boundaries are verified. The owner's contact or directory opt-in does *not* attest to provider readiness.

The anonymous contact API may therefore return `503 ENGAGEMENT_UNAVAILABLE` in an unconfigured local environment even if the owner has enabled Contact. This is **intentional**: there is no local-only unlimited rate-limit bypass in an anonymous public endpoint. Owner inbox and directory reads still require an authoritative local database, valid session/published release and current policy. Do not enable production features just to make a screenshot work.

## Reproducible local checks

```bash
npm run verify:issue17:offline
npm run check:engagement-contracts
npm run typecheck:domain
```

These run synthetic Node tests, fake transaction/Redis cases, source architecture/secrets/supply-chain gates, and pure domain TypeScript. For real deployment review also run `npm run verify:issue17:full` **only after** dependencies, isolated MongoDB, provider configuration, and browser prereqs are intentionally installed and verified. Full app TypeScript/Next.js/browser/provider checks are **NOT PASSED** in this artifact's environment. See `evidence/issue-17-report.md` and `evidence/issue-17-status.json`.

## Manual acceptance checklist (not yet evidenced)

1. Complete the exact origin, wildcard TLS, cookie/CSRF and authenticated owner-session browser matrix; ensure tenant origins cannot load owner routes.
2. Prove Redis Lua `EVAL` on the selected free provider, quota hard stops, ingress IP attribution that cannot be forged and no cost-overage pathway. Prove Turnstile action/hostname/time binding and replay failure on actual allowed hostnames before activation.
3. Use a disposable real MongoDB to verify strict collection validators, unique indexes, atomic per-day counts, transaction audit rollback, contact insert ACK and exactly-at-expiry behavior; rehearse concurrent ownership/disabling/moderation.
4. Inspect browser requests for cookies, chat text, email or raw address in anonymous metrics and verify `DNT` / `GPC`, 320px, 200%/400% zoom, keyboard, no-JS baseline and CSP; verify legal notice and retention language.
5. Confirm public directory, sitemap, search and statistics react to live disable/suspension and media/content moderation without stale CDN authorization.
6. Complete inherited launch gates from Issues 1–16 and reconcile `SPEC-CONFLICT-001` before production; no paid service or customer data is authorized by this issue.
