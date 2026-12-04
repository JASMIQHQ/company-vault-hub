# JASMIQ Staging Read-Only Verification — 2026-12-04

**Status:** READ-ONLY CHECKS PASS; staging migration apply remains pending review and approval. This is not a production release approval.

## Environment and scope

- Staging project: `jasmiq-staging` (`rmtoaaxnuwsecmajhwjx`), region `eu-west-1`, status `ACTIVE_HEALTHY`.
- Source branch: `integration/mvp-staging-20261202`.
- Source commit inspected: `68c884cbd0b2ef2a83db32271c3f9fdd32d9f30a` (PR #164 candidate head following PR #167 merge).
- All Supabase queries in this check were read-only SELECT/catalog queries.
- No migration, ledger repair, Storage write, Edge Function deployment, or Production operation was performed.

## Migration provenance — independently reconciled

The integration branch contains **82 SQL migration files**. The staging migration ledger contains **76 versions**.

The exact set comparison produced:

- **Eight local-only versions:** seven reviewed history-repair candidates plus one SQL migration awaiting apply.
- **Two remote-only versions:** documented staging aliases `20261123151050` and `20261123151207`.
- The seven repair versions exactly match `scripts/staging-migration-repair-allowlist.json`.
- The one SQL migration awaiting apply is `20261202094818_harden_authenticated_security_definer_search_paths.sql`.
- No unexpected local-only or remote-only versions were found.

The five legacy Storage-policy migration versions are history-only repair candidates because their policy names are absent from the live catalog and the final G42 policy assertions pass. The two tender-details alias versions have live function and grant contracts documented in the reviewed source and staging evidence.

## Read-only staging regression results

| Check | Result |
|---|---|
| `staging_migration_reconciliation_regression.sql` | **PASS** |
| `bank_reference_lifecycle_regression.sql` | **PASS** — read-only catalog assertions completed without exception |
| `tender_task_workflow_regression.sql` | **PASS** — read-only catalog assertions completed without exception |
| `affidavit_request_workflow_regression.sql` | **PASS** — read-only catalog assertions completed without exception |
| `security_definer_search_path_regression.sql` before migration `20261202094818` | **EXPECTED FAIL** — exactly the ten functions targeted by the pending hardening migration |
| Migration version-set comparison | **PASS** — exact allowlist match |

The pending security migration sets an empty search path on ten authenticated SECURITY DEFINER helpers and schema-qualifies referenced objects. It has **not** been applied. The pre-apply regression failure is expected and must become PASS after the separately reviewed staging apply.

## Bid-preparation feature inventory

The current integration source contains and the staging catalog records:

- Bank Reference lifecycle and company-scope migration `20261201123202`.
- Tender task workflow migration `20261201125111` and completion timestamp hardening `20261201161053`.
- Affidavit request workflow migration `20261201162100`.
- Tender outcome learning migration `20261201162517`.
- The tender detail route imports both `TenderTaskPanel` and `AffidavitRequestPanel`.
- The Deadline Command page reads tender closing dates and task due dates.

These facts establish code and schema presence, **not** full authenticated UI acceptance. The controlled task/affidavit runtime and cross-company regression evidence must remain linked to their original test runs and be rerun on the final candidate where required.

## Notifications and reminders — not complete

Read-only catalog inspection confirms:

- `notifications`, `procurement_notifications`, and `notification_queue` exist.
- Their staging row counts are currently zero.
- The two notification tables currently have organisation-wide SELECT policies, not recipient-specific policies.
- Read-only privilege checks found no table-level SELECT/INSERT/UPDATE/DELETE privileges for `anon`, `authenticated`, or `service_role` on either notification table or the queue. Therefore the current policies do not currently expose these tables through the API roles.
- The queue has no browser-facing RLS policy and should remain server-only.
- The repository tree contains a Deadline Command page but no dedicated notification route or reminder worker path.
- The Deadline Command page explicitly states that it does not send email or create reminder notifications.

Required work remains: recipient-level notification access and read-state updates, server-side queue/worker scheduling, idempotent reminder generation, and authenticated regression tests for recipient isolation and duplicate suppression.

## Candidate CI

After PR #167 merged the migration-ledger parser correction into the integration branch, PR #164's current-head checks completed successfully:

- Quality Gate
- G25-G30 build verification
- Release gate
- Route tree drift check
- Tender readiness test
- TanStack Start Security Floor

CI success does not replace the staging apply, post-apply security proof, tenant-isolation certification, or real-file Vault acceptance.

## Next controlled gates

1. Run the updated **Staging migration plan (read-only)** workflow on the integration branch and inspect its immutable artifact and hashes.
2. Independently review the exact seven history repairs and the single pending security migration.
3. Obtain the configured independent staging environment approval before the separate apply workflow.
4. Apply only to staging; rerun the security-definer regression and the required authenticated acceptance suites.
5. Complete a real private-file Vault fixture: upload, register, preview, download, delete, and cross-company denial.
6. Complete NUPRC and NITDA deterministic matcher acceptance and repeat-run idempotency.
7. Implement recipient-scoped notifications and scheduled reminders with a server-side-only queue/worker.
8. Keep Production frozen until every release gate has evidence and explicit release approval.

**Production impact: NONE.**
