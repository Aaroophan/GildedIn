# External feed, owner review and public release — trust contract

## Source authority

Issue 15 in `docs/specifications/13-implementation-plan.md`; normative `02` requirements (CNT-009/010, SEC-005/007, PUB-002, OPS-005), `05` data model (externalFeeds and draft/release), `06` owner APIs, `07` SSRF/security (TH-12, TH-11), `08` publication stability, `09` redacted errors, `11` test evidence and `12` ADR-019/033/034.

## End-to-end boundary

```
Authenticated apex owner + exact-origin CSRF
   | GET/PUT /api/v1/portfolios/:id/feeds (feed-config revision CAS)
   | POST .../feeds/sync (explicit, rate-limited, one leased operation)
   | PUT .../feeds/articles (review and owner draft revision CAS)
   | POST .../feeds/github-preview (public metadata)
   | PUT .../feeds/github-selection (review + draft revision CAS)
   v
Owned portfolio, active account/session, editable draft, one externalFeeds record
   | no arbitrary Mongo query or update operators
   | no persistent visitor data or provider credentials
   v
Optional verified remote adapter: HTTPS -> DNS ALL public -> pinned TCP IP -> TLS SNI
   | no global fetch, automatic redirects, arbitrary protocols or cookies
   | up to 2 validated redirects, 8.5s abort, 128KiB strict body cap
   | RSS/Atom bounded XML without DTD/entities, safe extracted text only
   | GitHub only public repo fields, no auth token
   v
Cached metadata for owner review -> explicit draft CAS -> explicit Publish
   v
Validated immutable release <= 102,400 UTF-8 bytes -> live policy gate
   v
Server HTML Blog/project/search with fixed release content, no external fetch
```

**Previews vs authority.** A validated remote `ArticlePreview` is not a public page or proof of ownership. `SelectedArticle` carries stable owner contentId, a hash-form externalId, source `feed|manual`, visible and searchEligible flags. A draft section must be published before a Blog card appears. Public search respects Blog-level and article-level eligibility and live content-level suppression; unlisted or suspended content still obeys current policy. Sourcing an article never auto-approves its text for Gilden AI.

**One primary source.** `externalFeeds` has unique portfolioId and feedId `primary`. State/revision/timestamps/previews are separate from the draft, with no ability to write `activeReleaseId`. Owner-configured source change clears old previews, advances revision, and invalidates in-flight sync completions. A 45-second in-process lease and 15-minute cooldown bound retries and permit crash recovery; the actual remote timeout is 8.5 seconds. Failed requests leave last valid metadata intact. A removed article remains in owner draft and is flagged; it is not automatically removed from a release.

**SSRF controls.** `safeExternalUrl` requires canonical HTTPS and ordinary public hostname syntax, no userinfo, alternate ports, fragments, local/private domain or IP literals. `approvedDns` denies the *entire lookup* if any reply address is local/private/reserved; the transport pins one verified public resolved address as the only TCP destination while retaining original HTTPS Host/SNI and TLS validation. Every redirect is revalidated and re-resolved. A compliant DNS response alone is not an egress-runtime proof. If connect-time proof is missing on the actual host, remoteEnabled remains false. No automatic retry in public/page requests.

**Metadata restrictions.** XML parser rejects DTD/ENTITY declarations, invalid nesting, large bodies and unsupported roots. Script/style/iframe bodies and markup are stripped. RSS/Atom preview fields are title, bounded excerpt, canonical HTTPS URL and optional validated date. External image thumbnails are not downloaded or included by default because copyright, ownership and storage validation are unresolved; approved owner media can be used by existing project/gallery workflows. GitHub is limited to a bounded public JSON endpoint (`api.github.com/repos/{owner}/{repo}`), verified `private:false`, canonical repository URL, title, description, language and timestamp. The owner must explicitly select previews, and project sources must match approved public fields in the release.

**No arbitrary embeds.** A typed YouTube ID may provide a privacy-enhanced link and consent-triggered player. The link remains fully usable without JavaScript, iframe permission or third-party cookies. Browser CSP/rights review remains a release gate. Other embed providers and raw pasted iframe markup are rejected.

## Verification trace

The Issue 15 unit and fake-Mongo tests establish deterministic denial for unsafe URL/DNS/redirect, malformed XML, unauthorized read/write, caching, concurrent source change, interrupted lease, stale links, manual fallback, public-repo filtering and immutable release behavior. They cannot prove a real provider's network egress, MongoDB transaction durability, Next.js SSR/hydration, actual browser CSP nor a publisher's rights to remote media. See `engineering/evidence/issue-15-report.md` for actual observed command results and blockers.

**No specification changes were authorized or made.** HTTP revision conflict ambiguity `409` versus `412` remains tracked under `engineering/decisions/spec-conflicts.md`; this issue uses existing `If-Match` draft conventions and makes no new normative resolution.
