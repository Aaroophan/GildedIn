# Windows build + Atlas repair (2026-12-03)

This archive fixes the Next.js 16.4.6 **/robots.txt metadata/route collision** by actually deleting `src/app/robots.ts` and retaining the host-aware `src/app/robots.txt/route.ts`. It adds `npm run check:routing` to prevent shipping that duplicate again. It also improves explicit Atlas initialization and keeps the existing ten-collection `User` database untouched by selecting `gildedin_dev` in the private root `.env`. The same Atlas cluster is used; the fresh database must pass the read-only inventory before any initialization.

**Extract into a new empty folder**; extraction over the old source will not remove `src/app/robots.ts`. On Windows run `npm ci`, `npm run check:routing`, `npm run typecheck`, `npm run build`, then `npm run db:cloud:check`. Only after verifying the database is dedicated/empty and approving schema writes run `npm run db:cloud:init` and type the exact database name at the prompt. Run `npm run dev`. See [full setup and safety procedure](engineering/cloud-mongodb-development.md). No live database writes or production deployment were performed as part of this fix.

---

# GildedIn — Issue 20: cross-cutting assurance and production handoff

> **Cloud MongoDB local setup:** This project can use the operator-supplied private root `.env` to connect to a TLS-verified MongoDB Atlas cluster. Review [the exact setup and safety gates](engineering/cloud-mongodb-development.md) before running. The local-only exception does not enable cloud connections in tests.


**Current source milestone: Issues 1–20. Production decision: NO-GO.** Issue 20 adds source-derived coverage for 97 requirements, 45 threats, 36 ADRs, 18 deployment and 16 release gates; a fail-closed launch decision evaluator; additional adversarial and two-tenant lifecycle regressions; restricted localhost browser smoke tooling; an explicit manual acceptance matrix; and a solo-maintainer incident/operational handoff. Existing source bugs in the inherited host-aware `robots.txt` route were corrected. **Source-local test passes do not equal full acceptance:** no clean dependency installation, complete Next.js production build, genuine MongoDB/provider/browser tests or host/legal/billing approval are established. The open 409/412 specification conflict and all unproven P0, P1 and external gates continue to prevent launch. No deployment or provider settings were changed.

Run `npm run verify:issue20:offline` for offline tests and evidence checks. Read [Issue 20 setup](engineering/issue-20-setup.md), [crosswalk and current NO-GO evidence](engineering/assurance/launch-decision.json), [manual acceptance matrix](engineering/assurance/manual-acceptance.md), [operator handoff](engineering/assurance/operator-handoff.md), [Issue 20 observed test report](engineering/evidence/issue-20-report.md) and [subissue ledger](engineering/evidence/issue-20-status.json). All **12 normative specifications and 13-implementation-plan.md** remain unchanged under `docs/specifications/`. Previous Issue 19 and earlier milestone notes below are historical.

---

# GildedIn - Issue 19 hosting and protected release preparation

**Current source milestone: Issues 1-19. Production: NO-GO.** Issue 19 adds default-deny hosting/zero-charge attestations, protected and manual-only release workflow, read-only DNS/TLS probes and schema checks, policy-safe cache defaults, operator kill switches, incident runbooks, and a fully blocked real-provider release ledger. No provider account, DNS setting, OAuth callback, production secret, data, payment method or deployment was changed. **720/720 offline synthetic/regression tests passed (51 new)**; this does not prove Next.js build, actual provider terms, zero-overage, TLS, browsers or CDN revocation. Read [Issue 19 setup](engineering/issue-19-setup.md), [deployment contracts](engineering/deployment/contracts.md), [actual evidence](engineering/evidence/issue-19-report.md), [status ledger](engineering/evidence/issue-19-status.json), and [deployment gate ledger](engineering/deployment/readiness-ledger.json). All original 12 specifications and the plan remain unchanged; older milestones below are historical.

---

# GildedIn — Issue 18 source implementation (administration, moderation, privacy and deletion)

**Current milestone: Issues 1–18. Production: NO-GO.** Issue 18 adds apex-only authenticated administration with audited safety report review, release-independent live portfolio and content-item moderation, suspended-owner appeals, private recent-auth owner export ZIPs and immediate policy suppression plus checkpointed account deletion. Media erasure is verified rather than presumed; unconfigured production object storage leaves deletion explicitly retryable. Security-sensitive admin decisions are transaction/audit gated and require fresh authentication. Public reporting requires the existing shared fail-closed abuse admission store. No broader admin draft/inbox access was introduced.

`npm run verify:issue18:offline` passed **669/669 synthetic and regression tests**, zero failed/skipped (612 inherited + 57 new). Isolated domain TypeScript, 305 source dependency boundaries and parsing 357 `.ts`/`.tsx` files passed. **Full Next.js/React app typecheck/build, actual Mongo/Redis/Turnstile/object-store/CDN, browser accessibility, legal/data protection and cost eligibility remain BLOCKED/NOT RUN.** The attempted full typecheck fails because installed packages/type declarations are absent. Read [Issue 18 setup](engineering/issue-18-setup.md), [governance trust contracts](engineering/administration/contracts.md), [actual evidence](engineering/evidence/issue-18-report.md), and [18.1–18.10 status ledger](engineering/evidence/issue-18-status.json). All 12 normative specifications and plan are preserved byte-for-byte. This distribution excludes credentials, unpublished personal/prototype assets and installed dependencies. Previous milestone records below are historical.

---

# GildedIn — Issue 17 source implementation (contact, analytics and discovery)

**Current milestone: Issues 1–17. Production: NO-GO.** Issue 17 adds a **consent-based independent contact form**; a private, owner-scoped 30-day inbox with audited live opt-in; fail-closed shared abuse limits; approximate first-party, daily **aggregate-only** analytics; owner selection and explicit release publication of threshold-protected public statistics; and a small searchable public directory that requires **both live owner consent and frozen release indexing approval**. Unlisted, disabled, unpublished and moderated portfolios remain ineligible for directory discovery. Contact does **not** import Gilden chat. Provider flags and telemetry default OFF; no free-tier, privacy or host assurance is claimed without real evidence.

`npm run verify:issue17:offline` passed **612/612** synthetic and regression tests (574 inherited + 38 Issue 17), zero failures/skips. Domain TypeScript, 278 source boundaries, static security/architecture gates and a syntax scan of 328 TS/TSX files passed. **Full application typecheck/build did NOT pass/was NOT RUN** because dependencies are not installed; real Mongo/Redis/Turnstile, legal notice, browser/a11y, wildcard DNS and zero-charge gates remain **BLOCKED/NOT RUN**. Read [Issue 17 setup](engineering/issue-17-setup.md), [engagement contracts](engineering/engagement/contracts.md), [observed evidence](engineering/evidence/issue-17-report.md) and [17.1–17.10 status ledger](engineering/evidence/issue-17-status.json). Original 12 specifications and Issue 13 plan are preserved unchanged. This distribution omits private .env and personal/prototype media. Historical Issue 16 and older content follows.

---

# GildedIn — Issue 16 source implementation (Gilden AI)

**Current source milestone: Issues 1–16. Production: NO-GO.** Issue 16 adds Gilden, an **owner-opt-in, disabled-by-default**, release-bound portfolio assistant with explicit section/field/FAQ source approval, current-release knowledge preview, audited live pause and revocation, signed anonymous technical sessions, Redis-backed shared quotas, a bounded no-tools Groq adapter, server-validated citations, post-validated SSE/JSON response delivery and an optional public accessible dialog. A valid public portfolio remains available if AI is disabled or unavailable. No draft, private contact record, visitor identity or stored transcript enters the Gilden model context. **PDF extracted text remains denied** until scanner/redaction proof exists. See [Issue 16 setup](engineering/issue-16-setup.md), [security/data contract](engineering/gilden/contracts.md), [observed test evidence](engineering/evidence/issue-16-report.md) and [per-subissue ledger](engineering/evidence/issue-16-status.json).

`npm run verify:issue16:offline` passed **574/574 tests**, 0 failed and 0 skipped (529 prior + 45 Issue 16), plus domain TypeScript, source boundary/static gates and 302 syntax-parsed TS/TSX files with 0 syntax errors. **Application-wide typecheck did NOT pass** with the uploaded source's missing installed dependencies, and a full Next.js build, real MongoDB/Groq/Redis, browser accessibility/SSE, current provider privacy/zero-charge eligibility and wildcard DNS/TLS are **BLOCKED / NOT RUN**; no live production readiness is claimed. The Groq/Redis adapter stays **hard OFF** until verified explicit operator configuration and actual zero-charge/privacy acceptance. SSE chunks are emitted after the complete grounded provider response, not native incremental provider tokens.

All **12 original normative specifications** plus the unchanged implementation plan are kept byte-for-byte. The delivered ZIP excludes any private `.env`, personal prototype assets, installed dependencies, caches and build artifacts. Earlier Issue 15 and older README sections below are historical.

---

# GildedIn — Issue 15 source implementation

This updated project contains **Issues 1–15**, all **12 unchanged canonical specifications** and the unchanged implementation plan. Issue 15 adds one configurable Medium/RSS source, a bounded SSRF-safe network adapter, hardened RSS/Atom previews, manual article links, an owner writing/integrations workspace, reviewed public GitHub metadata, immutable release-only Blog cards/search, and a consent-gated YouTube player. No public render fetches remote sources. **Production: NO-GO**.

**Local evidence:** `npm run verify:issue15:offline` passed **529/529 synthetic and regression tests**, 0 failed/0 skipped. Domain TypeScript, 230 source import boundaries, contract/security/CI checks and 275 TS/TSX parser checks passed. `npm run typecheck` could not pass because the application environment lacks required npm libraries, so no full Next.js build/live OAuth/Mongo/browser/host proof is claimed. Remote RSS/GitHub fetching defaults OFF until real pinned-egress eligibility is proved; manual links remain available.

Begin with [Issue 15 setup](engineering/issue-15-setup.md), [integration trust contract](engineering/integrations/contracts.md), [actual evidence](engineering/evidence/issue-15-report.md) and [subissue status ledger](engineering/evidence/issue-15-status.json). The existing host-aware robots route was restored by removing its conflicting legacy `robots.ts` sibling. All pre-Issue-15 README material below is historical. No uploaded `.env`, personal/prototype media or dependencies are redistributed.

---

# GildedIn - Issue 14 source implementation

**Current source milestone: Issues 1-14. Production: NO-GO.** The full source is updated for release-only, server-rendered public portfolio homepages, bounded section/detail routes, owner-approved search, SEO metadata and social preview generation, host-aware robots/sitemap, and live-policy moderation/visibility. Every public read is driven from an active immutable release, never an editable draft. Conditional public media remains image-only; public PDFs remain denied without vetted scanning.

**Observed local verification:** `npm run verify:issue14:offline` passed **492 of 492 synthetic, fake-Mongo and regression tests**, with zero failures or skips, including 14 new Issue 14 tests. Domain TypeScript and source/security/static checks passed; 218 TypeScript/TSX files were syntax-parsed. These results do **not** prove Next.js build/hydration, live MongoDB and OAuth, real CDN propagation, wildcard DNS/TLS, actual Open Graph image rasterization, accessibility, no-JS behavior or Web Vitals. Those remain **BLOCKED** and are listed in the [Issue 14 evidence report](engineering/evidence/issue-14-report.md) and [subissue ledger](engineering/evidence/issue-14-status.json).

**New ownership boundary:** `/dashboard/tools/seo` saves bounded SEO preferences to the **private revisioned draft**. Public indexing can be explicitly opted into, but is always suppressed for unlisted, disabled and moderated portfolios. SEO changes affect the public site **only after explicit Publish**. Cross-origin and unapproved data remain denied; no paid service or production deployment is authorized.

Read [Issue 14 setup](engineering/issue-14-setup.md), [delivery contracts](engineering/delivery/contracts.md), [Issue 14 verification](engineering/evidence/issue-14-report.md), and [complete 14.1-14.10 statuses](engineering/evidence/issue-14-status.json). All thirteen canonical Markdown specification/roadmap documents are retained **unchanged** under `docs/specifications/`. The older Issue 13 and earlier milestone prose below is preserved as historical evidence; statements that public delivery is not implemented refer to earlier ZIPs and are superseded by this section.

---

# GildedIn — Issue 13 source implementation

This ZIP contains the **complete updated source through Issues 1–13**, all twelve original normative specifications and the unchanged `13-implementation-plan.md` under `docs/specifications/`. **Production status: NO-GO**; this is a local source implementation with synthetic evidence, not evidence of an operational hosted SaaS.

## New in Issue 13 — immutable release lifecycle

An authenticated owner can open `/dashboard/tools/publishing`, run **authoritative publication checks** on a server-saved draft, review blockers and the exact **102,400 UTF-8 byte** limit, and deliberately confirm a new immutable release. A hashed idempotency key and conditional Mongo transaction prevent double activation or loss-of-acknowledgment confusion. Active release pointers, scoped media readiness and restricted security audits are checked together; the owner sees **propagation pending** until independently verified, not premature “Completed”. Recheck never publishes twice. Three most recent successful releases are retained, with a protected historical review and **restore-as-private-draft** that must be separately republished. An older ready AI context is invalidated on a new activation, but Gilden remains unavailable until Issue 16. Public PDF approval remains disabled pending a reviewed scanner.

Run the offline implementation checks with `npm run verify:issue13:offline`. The last recorded run passed **478/478 synthetic and regression tests** plus requirements/security/static checks and isolated domain/persistence TypeScript; the five isolated TypeScript projects passed using preinstalled Node type definitions, and source syntax passed. Real Next.js/Auth.js install/build, MongoDB transaction semantics, CDN propagation, provider privacy/zero-spend, browser behavior, actual public SSR (Issue 14) and full accessibility remain **BLOCKED / NOT RUN**. No deployment or paid service is authorized. See [Issue 13 setup](engineering/issue-13-setup.md), [publication contracts](engineering/publishing/contracts.md), [verification report](engineering/evidence/issue-13-report.md) and [sub-issue ledger](engineering/evidence/issue-13-status.json).

The ZIP excludes private `.env`, personal/prototype media, local private-object storage, package caches, `node_modules` and build products. Earlier Issue 12 and older documentation below describes the historical state; this section supersedes its statements about publication being unavailable.

---

# GildedIn — Issue 12 source implementation

This ZIP contains the **complete project through Issues 1–12**, all **12 unchanged normative specifications** and the byte-identical `13-implementation-plan.md`. **Production: NO-GO.** Issue 12 adds owner-scoped media upload intents, server-verified private byte staging, Sharp-normalized metadata-stripped raster images, private PDF screening/download, a single global and portfolio quota ledger, idempotent finalization/cancellation, an owner media library with accessible alt/crop/focal controls, draft bindings and **release-reference-aware ordinary deletion**. Privacy erasure requires recent authentication, records a minimal audit and immediately denies served media while physical cleanup is reconciled. Public image media access requires the current active release and live visibility policy, not a guessed media ID. No upload automatically publishes or makes content AI-visible.

**Important PDF limitation:** conservative PDF pre-screening is **not full structural validation or antivirus scanning**. PDFs stay owner-private/download-only and are **not approved publicly** until a separate vetted parser/scanner and isolated viewer are proven. Actual media release activation remains Issue 13, anonymous portfolio rendering Issue 14.

## Verification

```bash
npm run verify:issue12:offline
```

This runs prior Issue 1–11 source checks plus all synthetic Issue 12 unit/fake-Mongo/security tests and the new media contract check. `npm run verify:issue12:full` lists additional release checks; real Next/React/NextAuth build, live Mongo/identity, browser/CSP/mobile/zoom, and an approved, genuinely zero-charge **managed storage provider** are **BLOCKED**, not inferred from a successful fake adapter. This artifact does not authorize real owner-media ingestion or production deployment. Local uploads are **OFF** until explicitly configured for a disposable local MongoDB and private filesystem; the production provider path is independently **deny-by-default**.

See [Issue 12 setup](engineering/issue-12-setup.md), [media trust contracts](engineering/media/contracts.md), [provider feasibility ledger](engineering/media/provider-due-diligence.md), [evidence](engineering/evidence/issue-12-report.md), [subissue ledger](engineering/evidence/issue-12-status.json), and [retained Issue 11 docs](engineering/issue-11-setup.md). The source ZIP excludes the user-supplied `.env`, local media files, private/personal media examples, caches and dependencies.

---

# GildedIn — Issue 11 source implementation

This ZIP is the **complete GildedIn source project through Issues 1–11**, preserving all **12 canonical specifications** and the unchanged `13-implementation-plan.md`. Issue 11 adds **private canvas autosave (850 ms)**, snapshot-specific server acknowledgment, revision CAS and idempotent lost-ACK retry, **owner-scoped 24-hour unsaved recovery**, explicit two-tab conflict review, **owner-only saved-draft responsive preview** and **server prepublication validation**. None of these operations publishes or changes an active release. **PRODUCTION: NO-GO**.

The owner canvas is at `/dashboard/portfolios/{portfolioId}/editor`; profile-only Hero fields are edited separately at `/dashboard/portfolios/{portfolioId}/hero` using explicit typed revision-controlled manual save. The protected preview is at `/dashboard/preview?portfolioId={id}` and is owner-only, root-route-only, non-shareable, non-cacheable and non-indexable. It uses the Issue 7 semantic compiler in desktop/tablet/mobile iframe viewports with optional local animation playback; Three.js and public-route publication remain disabled. Unacknowledged edits never appear in the saved preview.

## Offline verification

```bash
npm run verify:issue11:offline
```

The offline chain covers earlier Issues 1–10 tests, new synthetic Issue 11 unit/integration/security tests, module boundaries, secrets/supply chain, CI, contracts and isolated domain TypeScript. Full Next/React/NextAuth build, browser accessibility/CSP, real Mongo transaction and OAuth host checks are **NOT VERIFIED**; see [Issue 11 setup](engineering/issue-11-setup.md), [contracts](engineering/editor/autosave-and-preview.md), [report](engineering/evidence/issue-11-report.md), [subissue ledger](engineering/evidence/issue-11-status.json), and [open 409 vs 412 specification conflict](engineering/decisions/spec-conflicts.md). The artifact excludes private `.env`, personal/prototype media, dependencies and caches.

---

# GildedIn — Issue 10 source implementation

This ZIP contains the **complete updated GildedIn source project through Issues 1–10**, all **12 normative source specifications** and the unchanged `13-implementation-plan.md` under `docs/specifications/`. It implements a private, authenticated free-positioned visual canvas editor with deterministic typed commands and explicit revision-controlled manual saving. **Production status: NO-GO.**

## New in Issue 10

The owner editor at `/dashboard/portfolios/{portfolioId}/editor` has three responsive panels: sections/layers/blocks/content, central section canvas, and contextual content/layout/responsive/accessibility/actions inspector. New blocks use Auto layout; 17 closed registry types can be inserted where valid. Owners can select, multi-select, group, duplicate, lock, reparent, reorder semantic versus visual layers, edit simple text inline, edit bounded typed collection fields and a safe round-trippable Markdown subset, and bind approved public-candidate fields without changing their approval state. Pointer drag/resize uses bounded normalized geometry, snapping guides and responsive overrides; every transform has a numeric/keyboard alternative. Desktop native drag/drop and up/down controls reorder sections and content items. One canonical content tree is used across desktop/tablet/mobile, with no arbitrary CSS/JS or public data leak.

Local undo/redo keeps 50 snapshots and a static animation preview is optional. **Save draft** uses current apex session, CSRF, owned portfolio, `If-Match` revision and idempotent replay, updating the private draft only. No autosave, protected preview URL, public publishing or public release is enabled; these belong to Issues 11–14. The old Hero profile editor is still present separately and can advance the revision; reload canvas after changing Hero profile to avoid staleness.

### Verification

```bash
npm run verify:issue10:offline
```

Observed **381/381 local tests passed**: 320 regression tests from Issues 1–9 and 61 focused Issue 10 tests (46 unit, 9 fake-Mongo integration, 6 static/security). Requirements, boundaries, secret/supply-chain/license/CI inventories, source visual/editor checks and isolated domain TS pass; 5 isolated TypeScript projects passed with externally preinstalled Node types; 197 TS/TSX files passed syntax parsing. All source specifications and prior issue artifacts are retained.

**Outstanding release blockers:** real React/Next typecheck/build, actual React Moveable/dnd-kit installation and license/sensor verification (the current normalized pointer/native DnD implementation is a provisional fallback), real MongoDB and OAuth integration, browser zoom/touch/keyboard/screen reader/IME tests, CSP, legal/privacy and zero-spend host validation. Do not claim the editor is fully production-verified. See [Issue 10 setup](engineering/issue-10-setup.md), [editor contracts](engineering/editor/contracts.md), [evidence](engineering/evidence/issue-10-report.md), [status ledger](engineering/evidence/issue-10-status.json).

The deliverable excludes private `.env` values, personal/prototype media binaries, `node_modules`, build caches and Git internals. Existing Issues 1–9 source code and tests are preserved.

---

## Prior Issue 9 README (retained historical context)

# GildedIn — Issue 9 source implementation

This ZIP contains the **complete updated GildedIn source project through Issues 1–9**, all **12 normative source specifications**, and the unchanged `13-implementation-plan.md` under `docs/specifications/`. This is a **source implementation and synthetic-test handoff, not a production-ready SaaS claim**. **Production status: NO-GO.**

## New in Issue 9 — onboarding, dashboard, owner settings

The branded platform homepage now explains the product, links to a working owner-only onboarding route, and displays only **eligible published** directory entries. An unavailable directory shows an honest empty state—not a fictional example or a private draft. The Google/GitHub-only sign-in interface supports bounded failure messages and a validated same-site dashboard return path; no new password mechanism or email-based identity merge is introduced.

An authenticated owner can see the no-portfolio dashboard, create a first draft through a five-step guided wizard, choose a safe appearance preset, optionally include one private project (or deliberately opt in to clearly marked editable sample text) and skip employment/projects entirely. Creation uses the already-owned portfolio, slug-claim and audit APIs with idempotency. The project is inserted as `draft_only` into the same transaction as the first Hero: it cannot be published by onboarding. Recovery between steps uses short-lived, account-scoped browser-local data that is explicitly **not a backup**; the user can clear it.

After a confirmed create, the owner reaches a **private Hero text editor** with manual typed revision-controlled save (not the future visual canvas). The private dashboard shows **server-acknowledged** draft revisions, published/unlisted/owner-disabled status, live quota counters and links to identity/visibility settings. The account page uses existing profile and provider link/unlink/revoke APIs; portfolio settings use purpose-specific rename/visibility/disable/enable APIs, with live security-version checks. The sidebar exposes honest unavailable states for future publication/media/AI/analytics/export features. A pre-launch privacy notice and no-guaranteed-backup disclosure are included.

### Verification

```bash
npm run verify:issue9:offline
```

Observed **320/320 local tests passed**: 288 earlier regression checks plus 32 new Issue 9 tests (13 unit, 10 fake-Mongo transactional integration, 9 static/security), zero failures. Requirements/ADR inventory, architecture boundaries, secrets, locked dependency/license inventory, CI and static visual-contract checks pass. Global TypeScript syntax parse passed for **182 TS/TSX** files; isolated domain/content/identity/tenancy/persistence configurations passed with preinstalled Node types. See [Issue 9 setup](engineering/issue-9-setup.md), [owner journey contracts](engineering/onboarding/contracts.md), [verification evidence](engineering/evidence/issue-9-report.md), and [all subissue statuses](engineering/evidence/issue-9-status.json).

**Outstanding hard gates:** real Auth.js/MongoDB library installation and full Next build, Google/GitHub provider callbacks, actual MongoDB transactions and cross-tenant smoke, cookie/CSRF and browser accessibility/zoom/journey tests, Lighthouse and transfer budgets, legally reviewed privacy notice, active-release publication, DNS/TLS, font licensing and zero-charge provider eligibility. Pending functionality is not represented as live. The `verify:issue9:full` script is a checklist and will not be green until these dependencies and real tests have been proved.

The delivered source ZIP excludes the uploaded private `.env`, any personal/prototype media, `node_modules`, build output and Git caches. Existing Issues 1–8 source code, specifications, engineering notes and evidence are preserved.

### Windows ZIP extraction: route repair before Next.js

`npm run dev` and `npm run build` automatically run a safe `repair:routing` and `check:routing` preflight. `repair:routing` deletes **only** an exact-match obsolete `src/app/robots.ts` from an earlier ZIP extraction (not an edited file), and clears `.next` only if that stub was removed. The correct host-aware handler is `src/app/robots.txt/route.ts`. For a manual check run `npm run repair:routing && npm run check:routing`. Extracting into an empty directory is still recommended. See `engineering/windows-zip-routing-repair.md`.

## Original GildedIn visual UI restoration

The provided original GildedIn project is the design reference for the platform, login, published
portfolio and owner workspace. This version includes the original navy/electric-blue dossier
language, four independently animated TechnicalCorners, real deferred Three.js rings/core/particles,
and respectful reduced-motion and no-WebGL fallbacks. Backend APIs and authorization are unchanged.

```powershell
npm ci
npm run check:og-ui
npm run typecheck
npm run build
npm run dev
```

Read [engineering/og-ui-restoration.md](engineering/og-ui-restoration.md) for source provenance,
known differences and the required browser/screenshot/accessibility review. A static test pass is
not a claim of pixel identity with the legacy personal-portfolio app. Existing `.env` settings
are not altered by this UI change.
