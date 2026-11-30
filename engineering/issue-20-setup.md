# GildedIn — Issue 20 implementation and verification guide

**Milestone:** complete cross-cutting assurance evidence, threat regression and production launch handoff. **Status:** source evidence and additional synthetic/adversarial coverage implemented; **production NO-GO**. The `13-implementation-plan.md` is a roadmap and does not authorize deployment. Original twelve specs and the plan are preserved byte-for-byte; all source status claims are explicit `PASS`, `BLOCKED`, or `NOT RUN`.

## What changed

- **20.1 / 20.10:** deterministic source-derived inventory (`scripts/build-assurance-crosswalk.mjs`, `crosswalk.json`) of all **97 requirements (63 P0, 34 P1), 45 threats, 36 ADRs, 18 DEP and 16 G release gates**. `src/domain/operations/assurance.ts` refuses incomplete/forged evidence and `scripts/check-assurance.mjs` yields the current **NO_GO** `launch-decision.json`. Every related fixture is explicitly labelled **not equivalent to canonical acceptance**.
- **20.2 / 20.7:** new cross-boundary security probes for hostile origin/cookie/Host/CSRF, tenant IDs, private media, SSRF/pinned DNS, RSS, AI consent, public scene data and output sanitation. Existing Issue1–19 regressions remain in the suite.
- **20.3 / 20.5:** nine new interleaved two-tenant synthetic Mongo lifecycle/fault scenarios including slug race, idempotent publish, ambiguous commits, audit failure, moderation and deletion. They do **not** satisfy the mandated *real local database* proof.
- **20.4 / 20.6:** deterministic motion and security-limited local browser probe acceptance tests plus a **strict opt-in, anonymous localhost** browser helper. The absence of full browser/a11y/real Web Vitals evidence continues to block release.
- **20.8:** real-host, privacy, DNS/TLS and zero-charge gates explicitly blocked, documented in `manual-acceptance.md`; production registration remains denied.
- **20.9:** reviewed existing incident/decommission runbooks and added bounded tabletop scripts/expected observations; actual on-host drills still blocked.
- **20.10:** guarded evidence packet, operator signoffs and safe handoff. Manual protected release workflow requires the Issue20 offline gate. No cloud or production operation performed.

## Commands

```bash
npm run verify:issue20:offline        # offline regression, source/CI/security contracts, evidence consistency, domain TS
npm run check:assurance              # never promotes missing proof; checks generated NO_GO evidence
npm run verify:issue20:full          # requires successful clean install, true local Mongo/browser deps; blocked here
# Only against a disposable, running loopback synthetic test app:
APP_ENV=test GILDEDIN_LOCAL_BROWSER_PROBE=YES GILDEDIN_LOCAL_BASE_URL=http://127.0.0.1:3000/ npm run assurance:browser-local
```

Tests can be run without external credentials; no `npm run test` or source check may connect to production. A successful offline command does not imply a working Next.js app, OAuth registration, live database transactions, production billing hard-stop or CDN revocation.

See [`engineering/assurance/manual-acceptance.md`](assurance/manual-acceptance.md), [`operator-handoff.md`](assurance/operator-handoff.md), [`incident-tabletop.md`](assurance/incident-tabletop.md), [`issue-20-report.md`](evidence/issue-20-report.md) and the [per-subissue ledger](evidence/issue-20-status.json).
