# GildedIn — Issue 15: bounded external integrations

**Scope:** 15.1–15.10 in `docs/specifications/13-implementation-plan.md`. **Status:** source-implemented with synthetic checks; live outbound-network, React/browser, MongoDB and hosting checks BLOCKED. **Production: NO-GO.** This is not a native blog, scraping service or a guarantee of free GitHub/RSS availability.

## Run without production data

```bash
node --version                  # v22.16.0 or newer
npm run verify:issue15:offline # source/domain, synthetic fake-Mongo, architecture and security checks
npm run check:integrations-contracts
```

No live service, credentials, real OAuth callback or external network is required by these checks. Full integration gates are described in `engineering/evidence/issue-15-report.md`. The inherited `package.json` does not currently contain all runtime dependencies referenced by older application modules. A real Next.js install/build is a separate **BLOCKED** requirement; do not interpret the offline green state as build-ready.

## Owner workflow

1. Sign in on the verified apex, create an active owner portfolio and open `/dashboard/tools/feeds` using the owner UI navigation. The `feeds` dashboard tool accepts the portfolio ID from the owner's authorized portfolio context; API commands always re-validate it server-side.
2. Select one **Medium username** or **HTTPS RSS/Atom URL**, and save configuration with its own `"feed-N"` conditional revision. There is only **one configured feed document per portfolio** (`externalFeeds` unique on portfolio ID). Disabling the config does not erase manually selected draft articles.
3. Click **Refresh safe previews** only when the hosting provider has verified pinned-connect outbound egress and explicit opt-in is active; otherwise the endpoint returns a safe unavailable response. An external response is limited to metadata, twenty eligible entries, and an offline-deterministic parser. No external scripts, full article text, arbitrary images or third-party code are imported.
4. Review individual cached entries or add a manual HTTPS article URL, title, description and optional publication date. Use **Save selected articles to draft**, which requires current owner session, CSRF, `If-Match` draft revision and mutation id. Only a subsequent, **explicit Publish** freezes selected **visible** entries into the active release, when a public Blog section exists.
5. Optionally look up public GitHub repository metadata (no private `repo` OAuth scope), then select the verified repository into the draft. Enrichment is included in the released project detail only when its canonical URL is already explicitly approved as a public project `source_url`. Otherwise the manual owner-authored project remains usable.
6. Public pages never call RSS or GitHub, and feed sync never writes to an active release. Removed feed items are flagged for owner review, **not** auto-deleted from a draft or published page.

## Actual-network opt-in (DO NOT enable from this guide alone)

Default feature switch is off. `APP_PINNED_EGRESS_VERIFIED=false` in `.env.example`; the runtime allows remote calls only when **both** `FEATURE_RSS_SYNC=on` and `APP_PINNED_EGRESS_VERIFIED=true` and `APP_ENV` is `local` or `production`. The latter flag is an *operator's assertion* and is **NOT evidence**. Before enabling on any chosen host, produce actual socket/address, DNS-rebind, redirect, failure-mode, provider terms/privacy and zero-charge observations showing that Node's custom pinned lookup and TLS peer checks work. If the platform changes to an HTTP proxy or overrides the socket lookup, leave remote fetching disabled. The app remains usable with manual links. Never add service tokens to public output.

## Public embed policy

Only a typed YouTube video ID can produce `youtube-nocookie.com` embed markup. The iframe is a client-side island loaded only after a visitor action. The server produces ordinary semantic links independently. Third-party media attribution/licensing, CSP behavior and browser privacy still require review. No arbitrary HTML, iframe URL or remote thumbnail is trusted.

## Changes and further reading

- `src/domain/integrations/{feed,xml}.ts`: pure typed validation, metadata and bounded XML parser.
- `src/infrastructure/remote/safe-fetch.ts`: HTTPS-only DNS/IP + pinned connection, bounded redirects/body/time, no credentials.
- `src/infrastructure/mongodb/feed-workspace.ts`: one feed per portfolio, revision/lease/rate checks, reviewed snapshot commands, public GitHub cache.
- `src/server/integrations/http.ts`, `src/app/api/v1/portfolios/[portfolioId]/feeds/*`: owner-only ingress.
- `src/ui/owner/feed-settings.tsx`: owner workflow and manual fallback.
- `src/domain/publishing/compiler.ts`, `src/domain/delivery/public-artifacts.ts`, `src/server/tenancy/page.tsx`: release-only Blog/project enrichment.
- `src/ui/delivery/consent-video-embed.tsx`: explicit video consent.
- `tests/unit/issue15-integrations.test.ts`, `tests/integration/issue15-feeds.test.ts`, `scripts/check-integrations-contracts.mjs`: local negative proofs.
- [Trust/data contract](integrations/contracts.md), [observed checks](evidence/issue-15-report.md), [sub-issue ledger](evidence/issue-15-status.json).

**Pre-existing Issue 14 fix:** deleted obsolete `src/app/robots.ts` because it conflicted with the canonical per-host `src/app/robots.txt/route.ts` and caused the uploaded baseline static check to fail. The host-aware route remains unchanged.
