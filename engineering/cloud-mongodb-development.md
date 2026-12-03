# GildedIn on Windows with MongoDB Atlas (root `.env`)

**Local development only.** This setup does not deploy or connect to a production application. Your private root `.env` is the ONLY environment file required. Do not create `.env.local`. Do not commit, upload or publish credentials. The twelve canonical project specifications remain unchanged.

## What caused the reported failures

1. The uploaded source still contained `src/app/robots.ts` **and** `src/app/robots.txt/route.ts`. Next.js 16.4.6 resolves both to `/robots.txt`, so **both `npm run build` and `npm run dev` failed**. The obsolete static metadata file has now actually been removed. The host-aware handler remains in `src/app/robots.txt/route.ts`.
2. `db:cloud:check` successfully reached MongoDB Atlas but found **ten collections, none recognized as GildedIn** in `MONGODB_DB=User`. This was proof of connectivity only, not authorization to use or initialize that database. The `User` database has NOT been modified.
3. In the reported PowerShell 5.1 run, npm swallowed the `--confirm-db=User` argument; `db:cloud:init` therefore exited at argument parsing. The initializer now accepts exact CLI confirmation **or asks for the database name interactively**, while refusing all unconfirmed and noninteractive requests.
4. Tests and strict runtime guards still reject production/cloud connections from test mode; cloud initialization cannot occur from Next.js startup or an HTTP request.

## Dedicated Atlas database, same cluster

The corrected ZIP changes ONLY the selected database in the root `.env` from `User` to **`gildedin_dev`**, while preserving the supplied Atlas cluster URI and all other operator configuration entries. The existing `User` database and its ten collections are **not** altered. MongoDB Atlas implicitly allows selecting a different database on the same cluster; a new database does not require another cluster, but initialization needs the configured database user to have collection/index-creation privileges. `gildedin_dev` is only a proposed isolated name: the read-only inventory must confirm that it is empty or already completely initialized for GildedIn before any write.

Required root `.env` keys:

```dotenv
APP_ENV=local
APP_CANONICAL_ORIGIN=http://localhost:3000
APP_DOMAIN=localhost
APP_LOCAL_CLOUD_MONGO_ALLOWED=true
MONGODB_URI="mongodb://<operator-credentials>@<approved-Atlas-replica-hosts>/?ssl=true&replicaSet=<operator-replica>"
MONGODB_DB=gildedin_dev
MEDIA_PROVIDER=filesystem
FEATURE_UPLOADS_PLATFORM=on
```

The actual `.env` already contains the operator's connection values. Do not replace it with the public example. The **same Atlas cluster** is used but all GildedIn documents, indexes, and quota bookkeeping will be confined to `gildedin_dev`. `APP_ZERO_CHARGE_APPROVED` must remain false unless independently verified; enabling local registration does not imply approved production hosting.

## Install and verify on PowerShell

**Extract the new ZIP into an empty directory.** Extracting over the old tree does not delete the obsolete `src/app/robots.ts` file. If you must reuse the old directory, stop the Next.js process and remove that file plus the old `.next` directory explicitly.

```powershell
# From the extracted project root
npm ci
npm run check:routing
npm run typecheck
npm run build

# Read-only Atlas ping, inventory, and quota marker verification.
# This command never creates or modifies a collection.
npm run db:cloud:check
```

A safe, empty database yields `status: PASS`, `readiness: empty-awaiting-init`, `safeToInitialize: true`. A fully initialized database yields `readiness: initialized`. A database containing unrelated collections yields **`status: BLOCKED`, `readiness: foreign-collections`**; a partial/inconsistent GildedIn schema yields **`readiness: partial-schema`**. Never override these denials; inspect the database or choose another fresh name in `.env`.

**Only after the read-only check establishes an empty/dedicated database and you approve the writes**, initialize by running:

```powershell
npm run db:cloud:init
```

At the interactive prompt type the EXACT value of `MONGODB_DB` (`gildedin_dev` in this ZIP). The script then checks the collection inventory again before creating its fixed collections, validators, indexes and media quota. It never drops, clears or renames a collection.

For an explicitly approved, non-interactive invocation, this form is also supported:

```powershell
npm run db:cloud:init -- --confirm-db=gildedin_dev
```

Some PowerShell/npm combinations do not forward the argument. In an interactive terminal the script will prompt instead. In a noninteractive environment the missing confirmation fails closed. `--confirm-db` must be the exact selected database; no acceptance is inferred from `.env`, npm configuration or a previous check result.

Recheck and start:

```powershell
npm run db:cloud:check
npm run dev
```

Then visit `http://localhost:3000` and `http://localhost:3000/robots.txt`. The app will still require correctly registered OAuth credentials and the genuinely approved optional-provider gates before all features can work. Media file *bytes* remain private on the local filesystem under `.gildedin-local-media` (with metadata in Atlas); do not deploy that adapter as cloud production storage.

## If you are updating an existing extracted folder

Use a new folder whenever possible. Otherwise, with the dev server stopped:

```powershell
Remove-Item -LiteralPath .\src\app\robots.ts -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath .\.next -Recurse -Force -ErrorAction SilentlyContinue
npm ci
npm run check:routing
npm run build
```

The ZIP and this guide do not delete your original database or provide a migration from unrelated `User` collections.

## Test isolation and outstanding evidence

`npm run verify:issue20:offline` does **not** load the private `.env` or connect to Atlas. `npm run check:routing` validates unique route conventions before a Next.js build. `npm run typecheck` and `npm run build` require installed packages. The supplied Windows log established that TypeScript compiled before this patch, but the Next.js build failed on the robots collision. This environment's npm cache cannot install all dependencies, so this particular patch's full Next.js build must be verified on the operator's Windows machine.

The reported `npm ci` produced **one critical audit finding**. Run `npm audit` to identify the actual package and advisory, then choose a reviewed compatible fix and retest. Do not assume `npm audit fix --force` is safe; a clean typecheck alone does not establish security readiness. All live OAuth, MongoDB capability, zero-spend, AI privacy, Redis, public host and performance requirements are still unverified.
