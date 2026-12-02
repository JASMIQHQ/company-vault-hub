# JASMIQ Release Evidence Register

**Purpose:** Record evidence, not assurances. A successful build alone is not database, security or feature acceptance. Production remains frozen unless a separate release approval is recorded.

## Current release gates

| Gate / Work package | Status | Evidence / tracking | Remaining requirement |
|---|---|---|---|
| R0 Release controls | NOT PROVEN | [PR #69](https://github.com/JASMIQHQ/company-vault-hub/pull/69) | Confirm required checks, review rules, CODEOWNERS enforcement and environment protections |
| A2 Migration provenance | BLOCKED | [Issue #70](https://github.com/JASMIQHQ/company-vault-hub/issues/70), [PR #56](https://github.com/JASMIQHQ/company-vault-hub/pull/56) | Review migration SQL content and hashes against actual ledger; filename parity is not proof |
| A2 Staging reconstruction | BLOCKED | [Issue #73](https://github.com/JASMIQHQ/company-vault-hub/issues/73), [PR #67](https://github.com/JASMIQHQ/company-vault-hub/pull/67) | Validate separate plan/apply controls, reviewer protection and staging-only secrets |
| A3 Verification integrity | NOT PROVEN | [Issue #71](https://github.com/JASMIQHQ/company-vault-hub/issues/71); main commit `8a45b815ae4bf8615f4f8db5a100c47fab966216` | Deploy correct function to staging and run success, mismatch, failure, retry and history tests |
| A4 Tenant isolation | BLOCKED | [Issue #72](https://github.com/JASMIQHQ/company-vault-hub/issues/72) | Pass positive and negative tests across RLS, RPC, Storage and Edge Functions |
| Vault acceptance | NOT PROVEN | [PR #159](https://github.com/JASMIQHQ/company-vault-hub/pull/159), [PR #161](https://github.com/JASMIQHQ/company-vault-hub/pull/161) | Authenticated staging upload, preview, download, delete and cross-company denial |
| Tender acceptance | NOT PROVEN | [Issue #12](https://github.com/JASMIQHQ/company-vault-hub/issues/12) | NUPRC and NITDA fixtures, repeat-run determinism and final requirement states |
| Release readiness | NOT APPROVED | `docs/roadmap/features.json` | All required MVP gates must have evidence and be reviewed |

## Evidence entry template

- **Feature / gate ID:**
- **Commit SHA:**
- **Environment and project ref:** (never include secrets)
- **Workflow run URL:**
- **Test suite / command:**
- **Result:** PASS / FAIL / NOT PROVEN
- **Security / tenant isolation result:**
- **Reviewer and timestamp:**
- **Known exceptions / follow-up:**
- **Production impact:** NONE / separately approved

## Historical evidence retained from PR #61 (2026-10-22)

These entries are historical snapshots only. They are not current release approval and must not be reused as current staging evidence.

- Repository build run #204 passed `bun install --frozen-lockfile` and `bun run build` for commit `5604080726507ea0d6b44e522bca3d0ef92ca432`. This proves only that recorded commit's build.
- The recorded lint run #104 was blocked by the then-existing lint baseline; this is not a current lint result.
- The authenticated two-user isolation job was skipped on the recorded PR event. A skipped test is NOT PROVEN.
- Migration semantic replay, Vault end-to-end, Storage signed-URL safety, verification integrity, matcher acceptance, production commit identity and privileged-function review were not proven in that historical register.
- PR #60's proposed company/organisation hardening was not production-applied in that historical snapshot.

## Release rule

No gate is PASS based only on a PR, code presence, preview build, migration filename parity, screenshot or verbal confirmation. The exact commit and successful test/workflow URL must be recorded. `staging_verified` and `released` statuses in the feature JSON are rejected without evidence URLs.

Production remains unchanged until the release gate is satisfied and a separate production release is explicitly approved.
