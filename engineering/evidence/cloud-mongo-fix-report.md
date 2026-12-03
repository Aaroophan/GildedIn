# Local Atlas `.env` + build/typing repair: evidence (2026-11-30)

## Reported issues and source changes

1. **Atlas rejected on local app:** Added explicit `APP_LOCAL_CLOUD_MONGO_ALLOWED=true` to the typed environment and a strictly checked TLS-enabled Atlas URI exception (`*.mongodb.net` only) for `APP_ENV=local`. Test/preview/prod deny the local exception. The user-supplied `.env` is retained with `MONGODB_DB=User` and the added opt-in. There is no automatic database probing during module initialization, no test access to cloud secrets, and no production security-gate bypass.
2. **Data write safety:** A new read-only `db:cloud:check` and explicit `db:cloud:init -- --confirm-db=<MONGODB_DB>` operator workflow. Cloud initialization is denied if unknown collections exist or a partial/unrecognized schema is found. Runtime refuses uninitialized or foreign Atlas databases before normal repository access. No cloud connection or write was executed in this repair environment.
3. **Thirteen compiler diagnostics from operator log:** Auth.js `NextRequest` handler types; strictly parsed `DraftRecord` at composition/publication/impact boundaries; rich-text link discriminant; robots crawler origin; string-valued canvas section selection; validated browser-recovery merge.
4. **Next build route collision:** Removed obsolete `src/app/robots.ts`; kept host-aware `src/app/robots.txt/route.ts`.
5. **Feature flags:** `FEATURE_ANALYTICS_PLATFORM=on` is now recognized as a valid flag while unreviewed feature names still fail.
6. **Dependency patch consistency:** Pinned the operator-upgraded `next@16.4.6`, `zod@4.6.7`, and `sharp@0.35.6` exactly in package/lockfile. Changed the inherited Sharp static contract from the older `0.34.5` to the currently locked version.
7. **Root `.env` local workflow:** `scripts/check-secrets.mjs` skips only the root Git-ignored `.env` when scanning local source, while retaining `.env` violation detection in fixture scans and refusing Git-tracked private env files. The private `.env` is intentionally retained solely because the operator explicitly requested it; **do not publish this ZIP or commit the file**.
8. **Documentation:** Added `engineering/cloud-mongodb-development.md` and linked it from the READMEs; all thirteen canonical specifications and implementation plan remain unchanged.

## Verification

- `npm run verify:issue20:offline` **PASS**, 806 tests, 0 failures, 0 skipped; includes 8 synthetic cloud/route/regression tests.
- `npm run check:public-contracts` **PASS** (static).
- `npm run check:media-contracts` **PASS** (Sharp 0.35.6 pinned).
- `npm run check:supply-chain` **PASS** (16 direct lockfile identities).
- `npm run check:secrets` **PASS** (local source scan with private root `.env` excluded).
- Real Node preflight of the supplied `.env` **PASS**, using dependency-free validation only: `APP_ENV=local`, Atlas TLS URI format and database name accepted, **no sockets opened**.
- `npm ci --offline` **BLOCKED** by an unavailable `zod-validation-error` tarball in the sandbox cache; online install stalled because registry DNS was inaccessible. `npm run typecheck` could not resolve Next.js, React, Zod, MongoDB and Node typings. `npm run build` failed with `next: not found`. This is **not** evidence that full TypeScript compilation/build has passed.
- Real Atlas connection, Atlas user permissions, database exclusivity, transaction support and external provider quotas: **NOT RUN**, requiring the operator's environment and provider access.

## Operator steps

1. Review and keep the supplied `.env` private. If `User` contains unrelated documents, change only `MONGODB_DB` to a new exclusive empty GildedIn development database first. Do not point source tests at any Atlas database.
2. Run `npm ci`, `npm run typecheck`, `npm run build` on a machine with npm registry access.
3. Run `npm run db:cloud:check` (read-only).
4. After verifying the selected database is exclusively for disposable GildedIn development, run `npm run db:cloud:init -- --confirm-db=User` (substitute its exact name if changed). This step modifies only that database's schema/indexes and bounded media quota.
5. Run `npm run dev`. Verify OAuth callbacks and browser security separately. Optional Gilden, RSS, contact, analytics and Turnstile provider gates remain conditional.

**No production or cloud database was contacted or modified for this repair.** The existing Issue 20 production launch status remains **NO-GO**.
