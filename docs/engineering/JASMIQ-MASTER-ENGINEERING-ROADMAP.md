# JASMIQ engineering roadmap — historical archive

The live, machine-readable feature roadmap is maintained in `docs/roadmap/features.json`.
The readable page is generated at `docs/ROADMAP.md` by `bun scripts/roadmap.ts render`.

The original engineering plan and its safety principles informed the current roadmap. Do not edit this historical file to change feature status. Use the JSON source of truth and keep release evidence in `docs/release/EVIDENCE.md`.

**Safety baseline:** no production migrations, data changes, storage changes or Edge Function deployments without explicit approval and proven staging acceptance. A code change is not staging verification.
