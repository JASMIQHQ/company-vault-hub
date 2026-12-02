# JASMIQ Staging Acceptance Evidence — 2026-12-02

**Status:** PARTIAL staging acceptance. This document records read-only checks and one staging Edge Function deployment. It is not a production release approval.

## Environment

- [GitHub staging verification record](https://github.com/JASMIQHQ/company-vault-hub/pull/164#issuecomment-7351425688).
- Repository main commit at evidence capture: `c58b309121367e4990e4aff853ea125a104881c2`.
- Supabase staging project: `rmtoaaxnuwsecmajhwjx` (`jasmiq-staging`), status `ACTIVE_HEALTHY`.
- Production was not queried for writes, and no production database, Storage, Edge Function, or environment setting was changed.
- No AI request was made. The `analyze-document` function was deployed but not invoked.
- Automated read-only plan run [#46921170988](https://github.com/JASMIQHQ/company-vault-hub/actions/runs/46921170988) passed the repository migration-source audit (81 SQL files; 68 baseline versions plus 13 forward migrations) but stopped at `supabase link` because the GitHub environment secret `SUPABASE_ACCESS_TOKEN` was rejected as invalid. The workflow did not connect to Supabase; no database or function changes occurred. Refresh the secret in the `jasmiq-staging` GitHub environment before retrying.

## Read-only regression suites — PASS

All scripts below execute catalog/contract assertions and did not insert, update, or delete business data. The reconciliation proof returns exactly `PASS` when all assertions hold.

| Suite | Result |
|---|---|
| `vault_upload_security_regression.sql` | PASS |
| `atomic_tender_match_replacement_regression.sql` | PASS |
| `tender_compliance_trigger_authorization_regression.sql` | PASS |
| `proposal_versioning_regression.sql` | PASS |
| `bank_reference_lifecycle_regression.sql` | PASS |
| `company_membership_provenance_regression.sql` | PASS |
| `document_verification_audit_regression.sql` | PASS |
| `tender_task_workflow_regression.sql` | PASS |
| `affidavit_request_workflow_regression.sql` | PASS |
| `tender_outcome_learning_regression.sql` | PASS |
| `staging_migration_reconciliation_regression.sql` | PASS |
| `security_definer_search_path_regression.sql` | EXPECTED FAIL before migration `20261202094818`; must PASS after apply |

These are structural and privilege-boundary checks. They do not prove complete user-facing workflow acceptance.

## Two-company RLS check — PASS (limited scope)

Two seeded staging QA identities were simulated in separate transactions using the `authenticated` database role and their existing JWT subject claims.

| Observation | QA Company Alpha | QA Company Beta |
|---|---:|---:|
| Companies visible | 1 | 1 |
| Organizations visible | 1 | 1 |
| Company memberships visible | 1 | 1 |
| Organization memberships visible | 1 | 1 |
| Own company membership | true | true |
| Other company's membership | false | false |
| Storage objects visible | 0 | 0 |

This proves the tested company/organization membership read boundaries for these two QA users. It does **not** certify every table, RPC, Edge Function, Storage path, write, or signed URL.

## Staging Edge Function inventory and source parity

| Function | Staging version | JWT verification | Source comparison |
|---|---:|---:|---|
| `analyze-document` | 1 | true | Exact match to current main; deployed during this verification |
| `analyze-tender` | 1 | false | Exact match to open PR #102 OCR branch; differs from current main |
| `match-tender-evidence` | 2 | true | Exact match to open PR #157 integration branch |
| `verify-document` | 1 | false | Exact match to current main |
| `detect-tender-bid-structure` | 1 | false | Exact match to current main |
| `document-access` | 1 | true | Exact match to open PR #161 integration branch |

The staging `analyze-tender` function contains the OCR implementation from PR #102, but that source is not yet on main. Preserve and reconcile this implementation before any function deployment from main.

## Migration provenance — BLOCKED pending reconciliation

- Staging migration ledger: 76 versions.
- Current main SQL migration files at capture: 76.
- Seven staging versions do not have the same version prefix on main:
  - `20261123151050`
  - `20261123151207`
  - `20261127145548`
  - `20261201121643`
  - `20261201121728`
  - `20261201121831`
  - `20261201122317`
- Seven main migration versions are not recorded on staging:
  - `20260729140358`
  - `20260730124656`
  - `20260925150643`
  - `20260928124639`
  - `20260928124650`
  - `20261124155808`
  - `20261124155809`

### Verified version aliases

- Staging `20261123151050` corresponds to main `20261124155808`. The main migration explicitly records that it was validated in staging under the earlier version. The live staging `update_tender_details` function definition matches the main migration contract: postgres-owned SECURITY DEFINER, empty search_path, authenticated execution only, and company/organization owner checks.
- Staging `20261123151207` corresponds to main `20261124155809`. Live staging privileges confirm authenticated users cannot perform table-level UPDATE on `public.tenders`; they can update `company_id` only, and cannot update `title` or `submission_deadline` directly.

The five feature migrations absent from main are consolidated in [PR #164](https://github.com/JASMIQHQ/company-vault-hub/pull/164). PR #162 restored the Bank Reference forward-fix migration source to main. [PR #165](https://github.com/JASMIQHQ/company-vault-hub/pull/165) adds a guarded, staging-only ledger reconciliation workflow. It requires the exact seven-version allowlist, read-only SQL proof, unchanged migration fingerprint, plan digest, an independent environment reviewer and explicit confirmation. Its first automated plan attempt was blocked by the invalid GitHub `SUPABASE_ACCESS_TOKEN` secret; no Supabase connection or writes occurred. Do not dispatch its apply workflow until the secret is refreshed and the plan artifact has been reviewed.

## Remaining acceptance work

1. Reconcile the migration ledger and source files using a read-only plan; review every pending migration before any staging apply.
2. Integrate the already-staged OCR source from PR #102 into the canonical source tree.
3. Run a real, controlled staging file fixture through upload, registration, preview, download, delete, and cross-company denial. Current staging has zero Storage objects.
4. Run authenticated Edge Function positive/negative tests for Alpha and Beta, including invalid JWT and removed-membership cases.
5. Run NUPRC and NITDA tender fixtures twice and compare deterministic readiness results.
6. Review the remaining Supabase security warnings and decide which SECURITY DEFINER functions are intentionally callable by authenticated users; enable leaked-password protection after configuration review.
7. Record the exact staging Preview commit and confirm it uses the staging URL and publishable key.

**Release rule:** no production deployment, production migration, or production Edge Function change is approved by this evidence record.
