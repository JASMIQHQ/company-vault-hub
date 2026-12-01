# JASMIQ Legal Acceptance — Implementation Plan

**Status:** Architecture proposal only. No schema or runtime changes are authorized by this document.

## 1. Objective

Make the legal documents enforceable through a clear, auditable acceptance flow rather than relying on footer links. Acceptance must be tied to the exact published document version, authenticated user, and company workspace where applicable.

This is an implementation design, not legal advice. Qualified Nigerian counsel must approve the final Terms, Privacy Notice, DPA, effective dates, and acceptance wording before publication.

## 2. Documents and acceptance scopes

| Document | Scope | Who accepts |
|---|---|---|
| Terms of Service | Platform/user access | Each user |
| Privacy Notice | Notice/acknowledgement, not a substitute for a lawful basis or consent | Each user |
| AI & Procurement Disclaimer | Platform decision-support limitations | Each user |
| Data Processing Agreement (DPA) | Controller–processor obligations where applicable | Authorized representatives of the contracting entities |

Do not treat a normal workspace user clicking the Terms checkbox as signing a company DPA. DPA execution needs a separate contracting workflow and authority checks.

## 3. Proposed data model (not yet migrated)

### `legal_document_versions`

- `id` UUID primary key.
- `document_key` constrained to the supported document types.
- `version` immutable human-readable version identifier.
- `content_sha256` digest of the exact published content.
- `status` constrained to draft, published, or retired.
- `effective_at` nullable until approved and scheduled.
- `created_at` and `created_by` database-owned/audited fields.
- Unique constraint on (`document_key`, `version`).

Published content and its digest must be immutable. A material change creates a new version; never overwrite an accepted version.

### `legal_acceptances`

- `id` UUID primary key.
- `user_id` references the authenticated user.
- `organization_id` references the workspace where acceptance is required.
- `document_version_id` references the exact published version.
- `accepted_at` database-generated timestamp.
- `acceptance_channel` limited to supported channels (for example web or mobile).
- Unique constraint on (`user_id`, `organization_id`, `document_version_id`).

Do not collect IP addresses, precise location, device fingerprints, or other extra telemetry by default. Add such data only after a documented necessity, privacy assessment, retention rule, and counsel review.

## 4. Write and access security

- Derive `user_id` from the authenticated database session; never trust a client-supplied user ID.
- Derive and validate organization membership against the active membership record.
- Accept only currently published, effective versions.
- Generate timestamps in the database; reject client-supplied acceptance timestamps.
- Prevent clients from updating or deleting acceptance records.
- Keep acceptance records append-only. Corrections must be explicit, separately audited events—not silent edits.
- Scope reads to the accepting user and the relevant organization.
- Revoke direct table writes from ordinary API roles if acceptance is performed through a narrowly scoped database function.
- Any SECURITY DEFINER function must have a fixed search_path, minimal privileges, explicit membership checks, and no caller-settable bypass/GUC.
- Do not weaken existing tenant RLS or use a service-role key in the browser.

## 5. User experience and route gating

1. Authenticate the user and resolve their active organization membership.
2. Fetch the current required published versions from the server.
3. Compare those versions with the user's recorded acceptances for that organization.
4. If any required version is missing, block protected workspace routes and show the exact document version, effective date, and full content.
5. Require an unchecked acknowledgement control and an explicit action. No pre-checked consent.
6. Record acceptance server-side and verify the persisted record before releasing the user into the workspace.
7. If a material document update is published, require acceptance of the new version before further protected use.
8. Preserve access to account support, privacy requests, and sign-out while the user is gated.

A Privacy Notice acknowledgement must not be mislabeled as consent where another lawful basis applies. Separate optional consent must be granular, specific, unbundled, and withdrawable where required.

## 6. Change management and publication gates

A document cannot move from draft to published until all of the following are complete:

- Operator legal name and registered address confirmed.
- Privacy contact and DPO details confirmed where applicable.
- Processing purposes and lawful bases reviewed under the Nigeria Data Protection Act 2023.
- Processor/subprocessor list and international-transfer position completed.
- Retention, backup, deletion, and incident-notification schedules documented.
- Liability, indemnity, dispute resolution, governing law, and effective date reviewed by qualified Nigerian counsel.
- DPA and controller/processor role allocation approved where applicable.
- Final content hashed and versioned.
- Product owner and legal reviewer approve publication.

A footer link alone does not create acceptance. Draft documents must remain clearly labelled and must not be presented as effective.

## 7. Required regression tests before any migration is approved

- Unauthenticated user cannot accept.
- User cannot accept for another user.
- User without active membership cannot accept for an organization.
- User in Organization A cannot read or alter Organization B acceptance records.
- Draft, retired, future-effective, and unknown versions cannot be accepted.
- Client cannot forge `accepted_at`, `user_id`, or organization membership.
- Duplicate submission is safely idempotent.
- Acceptance cannot be updated or deleted by normal authenticated roles.
- A new material version re-gates users who accepted only the old version.
- Removed members cannot accept or continue accessing the organization's protected workspace.
- Privacy Notice acknowledgement is not treated as consent for unrelated optional processing.
- DPA execution is limited to verified authorized signatories and is separately recorded.

## 8. Rollout sequence

1. Counsel and product owner approve document content and scope.
2. Review this schema/RLS/function plan against the live non-production schema.
3. Produce a migration and rollback plan; do not apply it to Production.
4. Implement server-side acceptance and route gating behind a controlled feature flag.
5. Run tenant-isolation, authorization, timestamp, immutability, and re-acceptance regressions in staging.
6. Conduct a privacy/security review and user-acceptance test.
7. Obtain explicit release approval before any Production migration or deployment.

**Current state:** This plan adds no tables, policies, functions, migrations, or runtime gates. Production remains untouched.
