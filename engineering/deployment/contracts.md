# GildedIn deployment contract (Issue 19)

**Status as of 2026-11-29: SOURCE PREPARED, PRODUCTION NO-GO.** The deployment workflow has not been invoked and no provider account, DNS zone, secrets, tenant data or live production runtime were accessed.

## Immutable application constraints

- One Next.js/TypeScript modular monolith; no mandatory parallel microservices or paid hosting dependencies.
- A production operator may authorize only a verified no-card, zero-new-spend, hard-stop account. A free-tier advertisement cannot satisfy this contract.
- The twelve normative specifications are authoritative. The implementation plan is a roadmap, not permission to bypass a blocked acceptance gate.
- A protected GitHub `main` revision, its reviewed 40-character SHA and a required production environment approval are mandatory. Ordinary PR, fork and push jobs have no deployment authority or secrets.
- No required user or public path may depend on AI, optional remote feeds, WebGL or optional metrics; those features must fail disabled, not open.
- Untrusted tenants never control host/proxy identity, session origin, MongoDB predicates, physical media storage keys or public authorization.

## Promotion chain

`protected main revision` -> `operator approves all 18 DEP and 16 G gates` -> `fresh and exact signed-off evidence manifest` -> `isolated npm ci + full tests/typecheck/build/secret checks` -> `read-only schema compatibility preflight` -> `reviewed production-target Vercel build` -> `staged candidate without domain assignment` -> `read-only smoke` -> `promote exact same artifact` -> `post-promotion human verification`.

If any check fails, release stops. The local manifest template intentionally has `BLOCKED` values. Revalidation is mandatory after changes to provider terms, origin, runtime privileges, schema, operational budgets or security policy. The validator checks manifest structure and consistency, **not** that the actual provider setting was photographed or contractually approved. The approver is responsible for reviewing restricted evidence.

`vercel.json` disables automatic provider Git deployments; the *actual linked provider project* must independently be checked to confirm the disable setting is enforced. A staged production-target artifact is not identical to a preview build. Promotion is never a substitute for deployed cookie, proxy, database, CDN or account tests.

## Runtime and revocation

- `src/server/config/preflight.ts` validates the production environment and declared reviewed source revision before provider I/O. Security attestations are false by default; setting them true without evidence is not compliance.
- `APP_APEX_TLS_VERIFIED` and `APP_ALL_SUBDOMAINS_TLS_VERIFIED` gate HSTS; do not use `includeSubDomains` before all real hosts are proven.
- Existing live publication/ownership/moderation checks govern every public projection; exposed shared CDN responses remain **no-store** until warm-cache revocation is observed at the real edge. Content-free release IDs do not grant authorization.
- Independent default-false emergency disabling flags can stop new AI requests, uploads, RSS refresh, registrations and cinematic effects. They must not bypass owner identity or live policy. Never use an emergency flag to claim old uploaded blobs have been physically erased.
- A code rollback is only allowed when the target binary understands current schema/security versions. Do not rewind account deletion, publication pointers, moderation, AI approvals, or database data to match old code.

## Verified, unknown and intentionally excluded

**Offline only:** synthetic gate parser rejection, reviewed schema shape, configuration parser denial, source contract tests, script URL validation, 720 regression tests (see `../evidence/issue-19-report.md`).

**NOT verified at an actual host:** legal suitability of Vercel Hobby or alternative, training opt-out, no-card and no-overage on every service, real DNS/wildcard certificates, OAuth browser cookies and CSRF, restrictive database accounts and transactions, object-store hard quotas and read-after-delete, live Redis/Groq/Turnstile, production build, CDN revocation, privacy and accessibility, issue20 handoff. All of these prohibit public release.

**Never included:** production credentials, tokens, personal tenant data, synthetic claims represented as host results, paid backups, automatic charge paths, an unverified migrations runner, CDN immutable TTL override or a production deployment invoked by this issue.

For the exact operator procedures use `../issue-19-setup.md`, `../operations/incident-runbooks.md`, `provider-feasibility.json`, `readiness-ledger.json`, `schema-snapshot.json` and `release-evidence.template.json`.
