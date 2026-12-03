# Current engineering milestone — Issue 20: assurance and launch handoff

> **Cloud MongoDB local setup:** This project can use the operator-supplied private root `.env` to connect to a TLS-verified MongoDB Atlas cluster. Review [the exact setup and safety gates](cloud-mongodb-development.md) before running. The local-only exception does not enable cloud connections in tests.


**Production NO-GO.** Issues 1–20 source preparation now includes an exact 97 requirement / 45 threat / 36 ADR / 34 release-gate crosswalk and fail-closed evidence evaluator, cross-boundary adversarial tests, interleaved synthetic lifecycle tests, manual browser/host acceptance procedures, and incident/operator handoff. Their existence **does not satisfy** the missing full build, real-Mongo transaction, full browser/assistive technology, CDN, live provider cost/privacy/TLS, legal/asset or unresolved SPEC-CONFLICT-001 gates. Use `npm run verify:issue20:offline`. See [Issue 20 setup](issue-20-setup.md), [source assurance](assurance/crosswalk.json), [NO-GO decision](assurance/launch-decision.json), [manual test matrix](assurance/manual-acceptance.md), [operator handoff](assurance/operator-handoff.md), [actual evidence](evidence/issue-20-report.md) and [subissue ledger](evidence/issue-20-status.json). Older records follow as historical evidence.

---

# Current engineering milestone - Issue 19: hosting, restricted releases and operations

**Source prepared; production NO-GO.** The manual release workflow enforces reviewed commit/branch, production environment, 18 DEP and 16 G gate attestations, isolated CI, read-only schema checks, a staged production-target artifact and smoke before same-artifact promotion. Actual Vercel/account eligibility, zero-cost guarantees, Mongo/media runtime, TLS, browser and CDN gates all remain **BLOCKED**. No actual deployment was made. **720/720 synthetic tests passed**. Read [Issue 19 setup](issue-19-setup.md), [deployment contracts](deployment/contracts.md), [operator runbooks](operations/incident-runbooks.md), [evidence](evidence/issue-19-report.md), and [status ledger](evidence/issue-19-status.json). Historical milestones follow.

---

# Current engineering milestone — Issue 18: administration, moderation and privacy lifecycle

Source-implemented restricted apex admin, safety reporting, live moderation overlays, owner appeals, private export ZIPs and account-deletion journal with provider-confirmed physical cleanup. **669/669 synthetic tests passed**, plus architecture/source checks. Deletion first denies public/AI access; completion is never claimed while media deletion remains unverified. **Production NO-GO** until real runtime, database transactions, provider erasure, CDN/host, legal and browser acceptance. Read [Issue 18 setup](issue-18-setup.md), [governance contracts](administration/contracts.md), [evidence](evidence/issue-18-report.md) and [status ledger](evidence/issue-18-status.json). All specifications remain unchanged; earlier milestones below are historical.

---

# Current engineering milestone — Issue 17: contact, aggregate analytics and discovery

Source-implemented owner-consented, text-only public contact; private 30-day inbox; shared fail-closed abuse admission; optional aggregate-only interaction metrics; draft-selected plus live-opted public stats; and currently eligible owner-opted directory discovery. **612/612 synthetic tests pass. Production NO-GO** until the real provider, browser, legal and zero-charge gates are verified. Read [Issue 17 setup](issue-17-setup.md), [trust contracts](engagement/contracts.md), [verification report](evidence/issue-17-report.md), and [status ledger](evidence/issue-17-status.json). All canonical specifications remain unchanged. Prior Issue 16 and older sections below are historical.

---

# Current engineering milestone — Issue 16: opt-in Gilden AI

Gilden is source-implemented behind a strict **default OFF** gate, with explicit owner release/field approvals, immutable knowledge, verified live policy, audited pause/revoke, shared quota admission and a bounded Groq provider port. **574/574 synthetic tests passed**, 0 failures; this is not proof of a full Next.js build, live MongoDB/Redis/Groq, browser compliance, provider privacy/zero-charge eligibility or production readiness. **Production NO-GO.** Start with [Issue 16 setup](issue-16-setup.md), [Gilden trust contracts](gilden/contracts.md), [observed evidence](evidence/issue-16-report.md) and [per-subissue status](evidence/issue-16-status.json). Previous issue status records follow below as historical evidence.

---

# Current engineering milestone — Issue 15

One owner RSS/Medium feed, owner-reviewed manual links, SSRF-protected optional refresh, GitHub public metadata and release-bound Blog/search are source-implemented. **529/529 local synthetic regression tests pass; 0 failures.** Remote fetching stays disabled until actual egress pinning is proven on the chosen host. Full Next/browser/Mongo/OAuth/provider/rights acceptance remains **BLOCKED**, production **NO-GO**. Refer to [Issue 15 setup](issue-15-setup.md), [trust contracts](integrations/contracts.md), [evidence](evidence/issue-15-report.md) and [per-subissue status](evidence/issue-15-status.json). Issue 14 and older records below are retained as historical evidence.

---

# Current engineering milestone - Issue 14

Public pages, project case studies, experience/reference listings, release-only search, SEO, OG images, current-policy sitemap/robots and the owner-only SEO draft editor are source-implemented and covered by 492 passing offline regression/synthetic tests. This **does not close** browser, real provider or release-security acceptance; production remains **NO-GO**. Read [Issue 14 setup](issue-14-setup.md), [public delivery contracts](delivery/contracts.md), [Issue 14 evidence](evidence/issue-14-report.md) and [Issue 14 status ledger](evidence/issue-14-status.json). Earlier milestones below are retained as historical records.

---

# GildedIn engineering — Issue 13

**Current milestone:** validated immutable publication, owner operation status, safe cache recheck and three-release restoration. Start with [Issue 13 setup](issue-13-setup.md), [publishing contracts](publishing/contracts.md), [local evidence](evidence/issue-13-report.md), [per-sub-issue ledger](evidence/issue-13-status.json). The owner dashboard publishes **only after explicit server validation and approval**, and restored history remains private until republished. Propagation **pending** is not a cache confirmation. Real MongoDB/browser/CDN/provider gates are **BLOCKED**; **PRODUCTION NO-GO**. The twelve specifications and the plan are preserved unchanged. Historical Issue 12 text follows.

---

# GildedIn engineering navigation — Issue 12

**Current milestone: secure private media ingestion, quotas and lifecycle.** Start with [Issue 12 setup](issue-12-setup.md), [media contracts](media/contracts.md), [storage provider due diligence](media/provider-due-diligence.md), [verification evidence](evidence/issue-12-report.md) and the [12.1–12.10 completion ledger](evidence/issue-12-status.json).

Issue 12 uses a **single atomic quota ledger** and typed owner/session-bound routes to process images and private PDFs, with conservative fail-closed production storage. Private owner image delivery integrates with the Issue 11 preview; release-public image delivery requires live public policy. Actual provider selection, PDF public validation, Next/React/browser tests and production launch remain **BLOCKED**; production **NO-GO**. The unchanged specifications and Issue 13–14 publication boundary still govern deployment.

Previous Issues 1–11 documentation is preserved below. Statements that media was not implemented refer to the historical milestone and are superseded by the source implementation described above.

---

# GildedIn engineering navigation

**Current milestone: Issue 11 — autosaved drafts, optimistic concurrency and protected preview.** See [Issue 11 setup](issue-11-setup.md), [autosave and preview contracts](editor/autosave-and-preview.md), [verification report](evidence/issue-11-report.md), and [per-subissue evidence](evidence/issue-11-status.json). The private canvas autosaves acknowledged snapshots with scoped recovery, owner-only preview and prepublication checks. Full browser/Next/Mongo/OAuth gates and the 409/412 specification conflict remain **BLOCKED**; **PRODUCTION NO-GO**.

The canonical 12 specifications and plan remain unchanged under `../docs/specifications/`. Prior Issues 1–10 documentation follows below for historical context; Issue 10's statement that autosave was not yet implemented is superseded by this milestone. Public routes remain release-only and never expose a draft.

---

# GildedIn engineering navigation

**Current milestone: Issue 10 — free-positioned visual canvas editor.** Begin with [Issue 10 setup](issue-10-setup.md), [editor trust and command contracts](editor/contracts.md), [actual verification report](evidence/issue-10-report.md) and [per-subissue status ledger](evidence/issue-10-status.json). Core private canvas authoring is source-implemented with 381/381 passing synthetic tests; ADR-025 library and real-browser acceptance are still **BLOCKED** and production **NO-GO**.

Prior documentation and evidence from Issues 1–9 remain in this folder. The canonical 12 specs and unchanged plan remain in `../docs/specifications/`. The editor saves only a private owned draft; Issues 11–14 must implement autosave, protected preview, approved media, immutable publication and public delivery. Do not treat source tests as OAuth/Mongo/browser proof.

**Current milestone: Issue 9 — public onboarding, account dashboard and owner settings.** Read [Issue 9 setup](issue-9-setup.md), [owner trust-boundary contracts](onboarding/contracts.md), [actual verification evidence](evidence/issue-9-report.md) and [per-subissue status ledger](evidence/issue-9-status.json).

Prior work retained: [Issue 8 design setup](issue-8-setup.md), [design contracts](design/contracts.md), [Issue 8 evidence](evidence/issue-8-report.md) and [synthetic visual fixtures](visual-fixtures/); [Issue 7](issue-7-setup.md), [composition contracts](composition/contracts.md); [Issue 6](issue-6-setup.md), [content contracts](content/contracts.md); [Issue 5](issue-5-setup.md), [Issue 4](issue-4-setup.md), [Issue 3](issue-3-setup.md), [Issue 2](issue-2-setup.md), [Issue 1](issue-1-walkthrough.md). The source [architecture](architecture.md), [decision control](decisions/change-control.md), [feasibility gates](registers/feasibility-gates.json) and all prior issue status reports remain unchanged.

All original twelve specifications and the supplied plan are in `../docs/specifications/`. Source implementation and synthetic tests are **not** production acceptance. Full React/Next.js build, browser assistive technology and zoom, real OAuth/MongoDB transactions, immutable public releases, CSS/Three and font licensing, legal/privacy review, wildcard DNS/TLS and zero-cost provider gates are **BLOCKED** or **NOT RUN**; **production NO-GO**. Public routes do not serve drafts; there are no activated releases and no new spending.
