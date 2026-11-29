# GildedIn — Issue 18 source implementation and local evidence

**Recorded:** 2026-11-29. **Input:** newly attached `GildedIn.zip` (Issue 17 source) and `13-implementation-plan.md`. **Source authority:** the twelve unchanged canonical specifications. **Environment:** isolated Node 22.16 source verification, fake transactional Mongo, synthetic test actors, no real provider identity/customer data. **Production decision: NO-GO.**

## Actual observed checks (do not conflate source and live proof)

| Check | Actual result | Evidence boundary |
|---|---|---|
| `npm run verify:issue18:offline` | **PASS: 669 tests, 669 passed, 0 failed, 0 skipped** | 612 inherited + 31 new Issue 18 unit + 26 new Issue 18 fake-Mongo integration tests. Includes requirements/secrets/CI/supply-chain/history static gates. |
| `npm run check:governance-contracts` | **PASS** | Static existence, routing, source-level authorization/moderation/export/deletion checks, not an actual Next server. |
| `npm run check:boundaries` | **PASS: 305 source modules** | Forbid static unsafe edges/cycles; does not prove executed imports. |
| `npm run typecheck:domain` | **PASS** | Isolated dependency-light domain TypeScript, not the full app. |
| TypeScript parser scan of `src/` and `tests/` | **PASS: 357 `.ts`/`.tsx` files, 0 parse diagnostics** | Syntax only; no full program binding or React runtime. |
| SHA-256 check vs supplied ZIP and standalone plan | **PASS: all 13 normative/plan Markdown files byte-for-byte unchanged** | Ensures exact source documents, not their requirements' live fulfillment. |
| `npm run typecheck` | **FAIL/BLOCKED: required Next/React/Node packages/type declarations absent** | A genuine `m.bytesOriginal` narrowing issue was corrected during inspection. Remaining errors involve unavailable dependency symbols and untyped JSX. No full app typecheck claim. |
| `npm run build`, actual OAuth/Mongo/Redis/Turnstile/object-store and browser acceptance | **NOT RUN/BLOCKED** | No installed full application dependencies, eligible runtime host, real provider contracts or browser setup. |

## Implemented source and synthetic effects

| Issue | Source implementation | Negative / side-effect evidence |
|---|---|---|
| 18.1 | Apex-only admin UI and API, live account record role/security version, command-specific inputs, fresh auth on writes, audited reads | Forged actor role and revoked record denied; stale recent-auth denies before moderation; audit includes no report body. |
| 18.2 | Safe public report on released route, bounded reasons/plaintext, shared Redis admission, conditional real Turnstile, restricted admin queue/detail | Malformed URL, control characters, extra fields, prototype input, non-released route denied; report ID never returned anonymously; expired reports hidden from queue. |
| 18.3 | Live whole-portfolio suspension/lift, transactional security-version CAS and audit, prior-state restoration | Cached previously permitted release re-evaluated and denied; releases remain byte-identical; stale policy fails; failed audit rolls back status and policy; pre-disabled remains disabled after lift. |
| 18.4 | Live `deny_public` per released content ID, transaction + generation, current derived-public suppression | Guessed foreign/unpublished item refused, published project removed from filtered public projection and restored after lift; immutable release unmodified. |
| 18.5 | Conditional report review transitions, separate suspended-owner appeal, limited restricted audit | Old status fails, cross-owner appeal fails, duplicate pending appeal does not create another, appeal cannot lift suspension. |
| 18.6 | Compact admin-only status of bounded counts, provider health labelled unknown | No account identifiers in status projection; nonadmin denied; privileged access recorded. |
| 18.7 | Source-specific privacy notice and existing owner approvals/consent linked to live policy | Notice explicitly identifies actual contact/analytics/AI/data retention behavior and missing legal/provider acceptance; no ungrounded compliance claim. Independent legal verification BLOCKED. |
| 18.8 | Recent-auth, owner-scoped private deterministic ZIP with digest manifest, verified available original media only; revision/release/hash rechecks | Two-tenant ZIP isolation; no internal storage paths/tokens in archive; oversize, duplicate name and traversal rejection; absent/foreign media recorded missing, not copied. |
| 18.9 | Single-txn immediate account + portfolio `deleting`, session generation revoke, disabled public/AI/contact/discovery; idempotent journal; bounded multi-step operator retry | Cross-owner/old-auth denied; concurrent publish and read cannot claim allowed after suppression; failure keeps retryable stage; read-after-delete catches phantom provider acknowledgement; forged completed checkpoint denied; slug claims retained to prevent impersonation. |
| 18.10 | Combined existing and new tests with source gate | **669/669** offline success, 0 failure. Real CDN, database, provider, browser, legal and full app build checks remain **BLOCKED**. |

**Requirement mapping:** `IAM-006`, `ADM-001`, `ADM-002`, `ADM-003`, `ACC-001`, `ACC-002`, `SEC-002`, `SEC-009`, `SEC-010`, `SEC-012`, `TEN-002`, `TEN-009`, `AI-004`, `AI-002`, `PUB-008`, `OPS-006`, `OPS-007`. **Canonical tests:** `T-ADM-01..03`, `T-ACC-01..02`, `T-IAM-06`, `T-SEC-02`, `T-SEC-09`, `T-SEC-10`, `T-SEC-12`, `T-TEN-02`, `T-TEN-09`, `T-AI-04`, `T-PUB-08`. **Threats:** `TH-26`, `TH-32`, `TH-37`; plus inherited stale authorization, XSS, upload, spoofed origin and tenant cross-access threats. **Relevant decisions:** `ADR-031`, `ADR-035`, `ADR-036` and existing session/audit/publishing decisions.

## Production and external assurance blockers

1. **Actual Next.js runtime and browser:** complete offline/npm dependency install with pinned lockfile, full TypeScript and production Next build; manual keyboard/zoom/screen reader, Turnstile challenge focus, real Cookie/CSRF/cross-subdomain and CSP behavior. The current environment lacks those dependencies.
2. **Authoritative hosted MongoDB:** collection validator acceptance for modified moderation/report/deletion records, TTL, same-session transaction rollback when audit fails, concurrent CAS, exact delete checkpoint progress across multiple workers, active release enforcement and asynchronous publication/upload/media generation on real provider.
3. **Real object storage and erasure:** storage provider adapter must be attached in actual production and support verified delete/read-after-delete across original/staging/variants. The production bootstrap deliberately supplies no unverified object-store adapter, leaving cleanup **retryable**, not complete. Check eventual consistency, CDN, backup retention and media references before claiming erasure.
4. **Anonymous abuse dependencies:** Redis/Lua atomic quotas and trusted client IP/hard spending cap, optional Turnstile action/host/replay/time binding on every canonical and wildcard hostname, risk of report spam with feature off, and no hidden unmetered fallback.
5. **Human legal/privacy/provider evaluation:** policy notice, rights fulfillment, retention/deletion exceptions, reserved slug tombstones, audit minimization, media rights/licensing, trained-model opt-out, cloud provider free eligibility, data residency and no-charge constraints. No formal compliance certification is asserted.
6. **Cross-surface suppression:** verify real edge/CDN invalidation plus live policy for sitemap, OG/search, all media, directory and AI while caches are warm, including in-flight publisher and last-minute owner export race. No cached immutable release alone can authorize a read.
7. **Inherited launch gates** from Issues 1–17 and open `SPEC-CONFLICT-001` (409/412) remain unresolved for live deployment.

## Consequence / use

This is **source-implemented with synthetic evidence**, not a hosted production feature. Public reports require a verified abuse store or they fail closed. An account deletion request immediately revokes current-policy access if its transaction commits, but physical cleanup **may need explicit operator reconciliation**; the frontend and the API deliberately communicate that distinction. No user-facing export is staged on public storage, and no new services, costs, credit cards or production user data were used to obtain these results.
