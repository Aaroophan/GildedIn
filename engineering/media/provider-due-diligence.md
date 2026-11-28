# Provider evidence ledger — Issue 12.1 and source 10

**Decision:** no production media provider selected. **Upload feature remains disabled in production.** No payment method, paid service, storage account, cloud bucket, public media URL, external media processing or customer data was activated or submitted. This is a decision record, **not** a current market-pricing claim.

| Required proof | Status | Actual evidence / next responsible action |
| --- | --- | --- |
| Free managed object storage available for intended public SaaS and content | **BLOCKED** | Check current official terms/eligibility of candidate(s) under source 10 F-01/F-03 before selecting one; do not assume a familiar free tier allows the use case |
| No required payment card, metered overage or uncontrolled billing | **BLOCKED** | Review actual provider account limits and hard server/provider stops; disable when proof absent |
| Private staging and narrow, expiring upload capability | **BLOCKED** | Verify actual bucket ACL, signed operations, clock skew, object overwrite rules, revocation and denial of raw object URL |
| Verified physical original/variant/staging sizes and stored byte limit | **PARTIAL — synthetic only** | Local reservation ledger models worst-case staging/derivative bytes, Sharp emitted concrete small WebP variants; no managed-provider byte accounting proven |
| Public image bandwidth/egress and cache/revocation | **BLOCKED** | Verify actual zero-charge egress ceilings, 404 after policy deny/erasure, and CDN/no-store behavior before enabling published media |
| Provider privacy/data locality, AI training policies, retention/backup | **BLOCKED** | Obtain current terms/setting screenshots and perform jurisdiction-specific legal/privacy notice review; avoid guarantees |
| Provider deletion and failure semantics | **BLOCKED** | Test delete/404, transient errors, retry, unknown outcomes, clock skew and retention under chosen provider; maintain tombstone until proved |
| Local standalone adapter privacy | **SOURCE IMPLEMENTED — NOT production evidence** | Private filesystem and synthetic in-memory adapters use server-defined keys; `.gildedin-local-media/` is excluded from Git/artifacts |
| Actual tier capacity for planned 100–500 owners | **BLOCKED** | Measure bytes/variants/egress and document realistic service-level limit; 500×15 MiB is **not** assumed free |

**Local budget model:** one stored-original per owner maximum 15 MiB total and 30 files; a single image ≤1 MiB and PDF ≤2 MiB. Global `MEDIA_GLOBAL_SAFE_BYTES` is conservative and treated as a *cap*, not capacity promised by any provider. Reservations account for temporary staging duplicate, original and derivatives; finalize adjusts to verified costs. No private data becomes publicly eligible because a provider returns a successful HTTP status alone.

**Next decision:** owner and deploy operator jointly select a viable provider **only after** current written terms, hard-stop/no-card billing settings, physical/egress capacity, isolation, security privacy and test-run evidence. If no suitable free provider exists, keep uploads **OFF** and record provider infeasibility; do not bypass the requirement or quietly shift to a billable service. The local adapter is a development tool and must not be used as production storage.

**Sources:** normative docs 02 §limits/`MED-003`, 08 §media, 10 provider feasibility, 12 ADR-017 and the issue plan §12.1. All unknown external facts intentionally remain `BLOCKED` without a live verification.
