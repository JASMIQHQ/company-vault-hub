# JASMIQ staging security review — 2026-12-02

## Scope and safety

- Target inspected: dedicated staging project `rmtoaaxnuwsecmajhwjx`.
- All checks in this review were read-only catalog, privilege and Security Advisor queries.
- No schema, grant, Auth setting, Storage object or business row was changed during the review.
- Production project `itqepknvdiedldcyunig` was not modified.

## Security Advisor findings

| Finding | Observed state | Assessment / action |
|---|---|---|
| Authenticated SECURITY DEFINER functions | 19 callable by `authenticated`; none callable by `anon` | These are intentional RPC/helper surfaces, but each must retain tenant/owner checks. Ten had a non-empty `search_path` and are hardened by migration `20261202094818`. Nine already use an empty search path and explicit auth/company/organization checks. |
| RLS enabled without policies | 17 public tables | Privilege inspection found no `anon` or `authenticated` table privileges on any of the 17. `audit_logs` has service-role INSERT only; `vault_storage_cleanup` has service-role CRUD. The other 15 have no anon/authenticated/service-role table privileges. They are inaccessible through the API roles; do not add policies unless a real product requirement is established. |
| Public schema CREATE | `anon` and `authenticated` have USAGE but not CREATE | This reduces public-schema object injection risk, but temporary-schema shadowing still warrants an empty search path for exposed definer functions. |
| Extensions in public | `citext`, `vector` | No move performed. Review dependencies and extension relocation separately; do not move extensions as part of this release without a dependency plan. |
| Leaked-password protection | Disabled | Enable in staging Auth settings if the current Supabase plan supports it. Supabase documents this feature as available on Pro and above; do not upgrade solely for this setting without an explicit cost decision. The available Supabase connector does not expose this Auth setting, so this remains a dashboard action. See [Supabase password security](https://supabase.com/docs/guides/auth/password-security). |

## SECURITY DEFINER functions hardened by the candidate migration

Migration `20261202094818_harden_authenticated_security_definer_search_paths.sql` replaces the following ten function definitions with `SET search_path TO ''` and schema-qualified table/helper references:

- `public.active_tender_count()`
- `public.calculate_company_completion(uuid)`
- `public.check_duplicate_document(uuid,text)`
- `public.current_role_id()`
- `public.document_exists(text)`
- `public.expiring_document_count(integer)`
- `public.get_dashboard_summary(uuid)`
- `public.get_organization_dashboard_stats(uuid)`
- `public.organization_document_count()`
- `public.verified_document_count()`

The migration preserves their existing return types, tenant filters and authenticated execute grants. It does not broaden access or revoke the existing RPC surface. The other nine flagged functions already use an empty search path and include explicit authentication, organization membership, company membership or owner checks.

## Regression evidence

- `staging_migration_reconciliation_regression.sql`: PASS before the hardening migration.
- `security_definer_search_path_regression.sql`: expected FAIL before the migration for exactly the ten functions listed above. This establishes the pre-change condition; it must return PASS after the migration is applied.
- The migration has not yet been applied. The guarded apply workflow will only apply it after the exact migration plan, seven-entry history repair, protected environment review and post-repair ledger check succeed.

## Remaining release actions

1. Refresh the rejected `SUPABASE_ACCESS_TOKEN` GitHub environment secret with a valid Supabase Personal Access Token.
2. Ensure `jasmiq-staging` has a required independent reviewer and `prevent_self_review=true`.
3. Dispatch and review the read-only migration plan from the exact integration commit.
4. Run the guarded staging apply workflow; it repairs seven historical ledger entries and applies only migration `20261202094818`, then verifies the regression tests.
5. Enable leaked-password protection in staging Auth settings.
6. Re-run the Security Advisor and record the remaining intentional authenticated SECURITY DEFINER exceptions.
7. Complete real file lifecycle and NUPRC/NITDA end-to-end acceptance before any Production release.
