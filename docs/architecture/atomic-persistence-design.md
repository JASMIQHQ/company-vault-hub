# Atomic persistence design — tender matching and proposal versions

Status: design proposal only. No migration or database object is created by this document.

## Verified staging schema facts

Read-only inspection of staging project `rmtoaaxnuwsecmajhwjx` on 2026-12-01 confirmed:

- `tenders` carries `id`, `organization_id`, and `company_id`.
- `tender_requirements` carries `id`, `tender_id`, `organization_id`, `status`, `matched_document_id`, `confidence_score`, `explanation`, and `match_basis`.
- `compliance_matches` carries `organization_id`, `tender_id`, `document_id`, `requirement`, `requirement_type`, `status`, `confidence`, and `notes`; it does not carry a requirement ID or company ID.
- `company_documents` is the evidence source and includes organization/company scope, lifecycle and verification fields.
- `generated_documents` carries `organization_id`, nullable `tender_id`, `document_type`, `title`, `content_markdown`, nullable `version`, `approved`, and `created_by`. It has no company ID and no uniqueness constraint for proposal version allocation.
- A separate `proposal_versions` table exists, but the current Proposal Studio reads and writes `generated_documents`; do not silently switch data models as part of this fix.

Additional staging-only findings:

- The `compliance_matches_company_access` authenticated policy requires a match row to join to a document in the same organization and company as the tender. A row with a null `document_id` is therefore not visible under that policy. The replacement RPC must not broaden this policy just to make missing/procedural rows readable: canonical missing/procedural states belong in `tender_requirements`; `compliance_matches` should contain only rows that satisfy its existing evidence-linked policy contract, unless a separately reviewed policy redesign proves necessary.
- `proposal_versions` is a small metadata table (`organization_id`, `tender_id`, `version_number`, `storage_path`, `generated_by`, timestamps) with an organization-member SELECT policy. It does not hold proposal content and is not equivalent to `generated_documents`. It must not be substituted as the Proposal Studio persistence store.
- `generated_documents_company_access` is already company-scoped through the tender's company membership. Preserve that policy and add no organisation-wide read/write bypass.

These observations are staging-only and must be rechecked against the repository migration chain before any migration is authored.

## Migration-history finding: do not resurrect the old matcher RPC

The staging migration ledger includes these historical entries:

- `20260904143352_add_matcher_write_transaction_rpc`
- `20260904143403_harden_matcher_write_transaction_rpc_caller_boundary`
- `20260904143428_remove_unused_matcher_write_transaction_rpc`

The repository history confirms that `public.matcher_write_requirement_and_match(...)` was introduced to update one requirement and insert/upsert one compliance-match row, then removed as unused. It was not an atomic whole-tender replacement boundary and did not update the tender summary. The current Edge Function also performs a separate delete, per-row inserts, per-row requirement updates and final tender update; notably, its delete response is not checked for an error.

Therefore, do not simply restore the retired function. Design a new whole-tender replacement RPC, reconcile it against the current private-schema and trusted-trigger conventions, and make the transaction cover the complete result set plus summary.

## Additional blocker: service-role writes and compliance trigger authorization

A separate staging read-only check found a likely execution blocker in the current matcher path:

- `match-tender-evidence` writes through a client initialized with `SUPABASE_SERVICE_ROLE_KEY`.
- Updates to `tender_requirements` fire `trg_refresh_compliance`, which calls `public.refresh_compliance()`, then `public.calculate_tender_compliance(uuid)`.
- The current calculator calls `private.is_company_member(company_id)`, which resolves membership through `auth.uid()`; it has no service-role claim branch and does not inspect the `app.trusted_internal_call` GUC that `refresh_compliance` sets.
- A read-only SQL simulation of service-role claims returned null `auth.uid()` and false membership for both QA companies.

This is a strongly indicated authorization incompatibility, not a confirmed runtime failure: staging has no tender fixtures and no write was attempted. Track it in [issue #111](https://github.com/JASMIQHQ/company-vault-hub/issues/111).

A candidate safe design, subject to full migration/grant review, is to keep the public `calculate_tender_compliance(uuid)` membership-guarded for direct user calls, but have the SECURITY DEFINER trigger function call a separate `private` helper owned by `postgres`, with an empty search path and EXECUTE granted only to `postgres`. The private helper would only recalculate the tender aggregate; it would not accept caller-supplied organization/company scope or perform general data writes. The trigger itself can invoke it as its owner after an authorized row mutation. This avoids relying on the caller-settable `app.trusted_internal_call` GUC and avoids granting authenticated users a generic bypass.

This candidate must be proven against the full migration and grant history before implementation. Add regression coverage for direct authenticated member calls, non-member rejection, service-role-trigger update, cross-company tender/document rejection, and inability of authenticated/service-role callers to execute the private helper directly. No trigger/function authorization change should be made until the complete migration and grant history is reconciled.

## Trigger authorization: migration history reconciled

The staging ledger and repository migration files now establish the regression path:

- G34 migration `20260928124236_g34_harden_risk_functions_and_read_paths.sql` replaced `public.calculate_tender_compliance(uuid)` with a company-membership-only guard using `private.is_company_member`.
- Earlier migrations `20260904142508`, `20260904142810`, and `20260904142826` had explicitly supported service-role execution. The latter detected the JWT role from both `request.jwt.claim.role` and `request.jwt.claims`.
- Migration `20260904143422` made the SECURITY DEFINER trigger set `app.trusted_internal_call` before calling the public calculator.
- G34 did not preserve either service-role detection or the trusted-GUC bypass in the calculator, while the trigger still sets the GUC. The current trigger therefore calls a calculator that ignores the context established for it.
- Current staging catalog confirms: `public.refresh_compliance()` is SECURITY DEFINER, owned by `postgres`, and has EXECUTE for `postgres,service_role`; `public.calculate_tender_compliance(uuid)` is SECURITY DEFINER, owned by `postgres`, and has EXECUTE for `postgres,authenticated,service_role`; `private.is_company_member(uuid)` is SECURITY DEFINER, owned by `postgres`, and has EXECUTE for `postgres,authenticated`. Both public functions use an empty search path except the trigger currently uses `public, pg_temp`.
- The current trigger is attached AFTER INSERT/UPDATE/DELETE on `tender_requirements`. No tender fixtures exist in staging, so no write-path runtime test has been attempted.

This is now a confirmed migration/catalog mismatch, while the actual Edge Function write failure remains unobserved because staging has no tender fixtures.

### Implementation direction

Do not restore the historical caller-settable GUC bypass or service-role role-claim bypass. Both would make a public calculator callable through a generic privileged context. Instead, the narrow fix should:

1. Keep `public.calculate_tender_compliance(uuid)` membership-guarded for authenticated direct calls.
2. Add a private aggregate-only helper, owned by `postgres`, with a fixed empty search path and EXECUTE revoked from PUBLIC, anon, authenticated, and service_role; grant EXECUTE only to postgres.
3. Have the existing SECURITY DEFINER trigger call that helper as its owner. The helper derives all aggregate data from the tender ID and does not accept tenant scope or mutate requirement/match rows.
4. Remove the now-misleading `app.trusted_internal_call` GUC from this trigger path.
5. Test: authenticated company member can call the public calculator; non-member is rejected; a service-role update to a requirement can complete the trigger refresh; cross-company data cannot be introduced by the matcher RPC; authenticated and service_role cannot execute the private helper directly.

The helper/trigger migration is suitable for a separate feature PR only after these regression tests are authored and reviewed. It must not be applied to staging until the isolated staging workflow is explicitly accepted.

## A. Tender matching: one transaction

### Current failure mode

The Edge Function deletes prior `compliance_matches`, inserts result rows one by one, updates each `tender_requirements` row separately, then updates the tender summary. A failure between requests can leave a partial state. The delete error is not currently checked before subsequent writes.

### Proposed write boundary

Add one narrowly scoped database function, tentatively:

`private.replace_tender_evidence_match_results(p_tender_id uuid, p_results jsonb)`

The exact schema, owner, return type, and grants must be reconciled with existing private-RPC conventions before implementation.

Within one transaction, the function should:

1. Lock the tender row by ID (`FOR UPDATE`) and derive organization/company scope from that row. Never trust organization or company IDs supplied in the JSON payload.
2. Reject a missing tender, invalid status, malformed payload, duplicate requirement IDs, or a result set that does not cover the complete current requirement set.
3. Verify every requirement ID belongs to this tender and organization.
4. Verify every non-null matched document belongs to the tender's company and organization, is not deleted, and is eligible for the stated result. A candidate in `manual_review` may be linked for review but must not count as satisfied.
5. Replace this tender's evidence-linked `compliance_matches` rows (only rows permitted by the existing company-access policy), update every `tender_requirements` state including missing/procedural outcomes, and update the tender compliance percentage/matching status in the same transaction.
6. Derive summary counts from the validated payload in the database. Only `matched` requirements count as satisfied.
7. Raise on any failed check so PostgreSQL rolls back the entire replacement and preserves the previous complete result set.

The Edge Function remains responsible for deterministic classification and matching decisions. The RPC is a persistence boundary, not a second AI or matching engine.

### Required security

- Fixed `search_path`; fully qualified object references.
- Explicit execution grants; no `anon` or `authenticated` execution if the Edge Function invokes it with service role.
- Do not expose service-role credentials to the browser.
- Validate the tender's company/organization relationship inside the function.
- Preserve the repository's trusted internal trigger context only where its audited pattern requires it; do not set trusted GUCs from browser-controlled input.
- Keep existing RLS and policies intact; do not broaden browser access.

### Required regression tests

- Full replacement succeeds and all three data areas agree.
- Injected invalid requirement/document causes rollback; previous match rows, requirement states and tender summary remain unchanged.
- Cross-company document ID is rejected.
- A requirement from another tender is rejected.
- Missing/duplicate requirement IDs are rejected.
- Procedural declarations remain unlinked and do not inflate evidence readiness.
- Metadata-only candidates remain review-only.
- Expired verified evidence remains expired, not matched.
- A failed delete/insert/update cannot produce a partial visible result.

## B. Proposal Studio: atomic version allocation

### Current failure mode

`src/components/tenders/proposal-studio.tsx` calculates `MAX(version) + 1` from the client query and inserts into `generated_documents`. Two concurrent saves can select the same next version.

### Proposed write boundary

Replace client-side version calculation and direct insert with one authenticated RPC, tentatively:

`public.save_generated_proposal_version(p_tender_id uuid, p_title text, p_content_markdown text, p_request_id uuid)`

The final function name/schema must follow repository conventions. The RPC should:

1. Resolve the caller's profile from `auth.uid()`; do not accept a caller-supplied profile ID.
2. Lock the tender row and derive organization/company scope from the tender.
3. Require an active company membership for the tender's company and organization, using the repository's established authorization helper/policy contract.
4. Allocate the next version while holding the tender lock, scoped to the established proposal identity (at minimum organization + tender + document_type; title handling must be explicitly decided and tested).
5. Insert a new unapproved `generated_documents` row and return its ID/version.
6. Preserve all prior versions; never overwrite a saved version.
7. Use a request/idempotency key so a network retry cannot accidentally create an unintended extra version. If adding such a key requires a column or companion table, include that in the reviewed migration plan.
8. Keep reads protected by existing RLS; the RPC must not become a general-purpose write bypass.

Do not move to `proposal_versions` in this change without proving its current semantics, RLS, and intended relationship to `generated_documents`.

### Required regression tests

- First save receives version 1; sequential saves receive increasing versions.
- Two concurrent saves for the same tender/proposal identity receive distinct versions.
- Retrying the same request ID returns the original committed version.
- A user without active membership cannot save.
- A tender from another organization/company cannot be used.
- Every saved proposal remains unapproved by default and prior versions remain readable under existing RLS.

## Delivery and release gates

1. Review the complete migration history and existing SECURITY DEFINER/RPC grant patterns before writing DDL.
2. Confirm the exact proposal identity/version tuple from product requirements and existing data before adding a unique index.
3. Add migration and SQL regression tests on a feature branch only after this design is reviewed.
4. Apply to staging only after migration-ledger reconciliation and explicit staging acceptance.
5. Re-run Deno, Edge Function type checks, SQL regressions, build, route-tree, lint-parity and security-floor checks.
6. Exercise the workflows with controlled staging fixtures.
7. Keep protected Production project `itqepknvdiedldcyunig` read-only. No Production migration, write, deployment, promotion, Storage or RLS change is permitted.

## Explicit non-goals

- No AI provider calls.
- No changes to matching/classification rules in this persistence task.
- No schema migration or Edge Function deployment as part of this design-only PR.
- No mock backend or client-side service-role access.
