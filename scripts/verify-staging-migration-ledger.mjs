import { readFileSync, writeFileSync } from "node:fs";

const mode = process.argv[2];
const inputPath = process.argv[3];
const allowlistPath = process.argv[4] ?? "scripts/staging-migration-repair-allowlist.json";

if (!["plan", "post-repair", "post-apply"].includes(mode) || !inputPath) {
  console.error(
    "Usage: node scripts/verify-staging-migration-ledger.mjs <plan|post-repair|post-apply> <migration-list.txt> [allowlist.json]",
  );
  process.exit(2);
}

const allowlist = JSON.parse(readFileSync(allowlistPath, "utf8"));
const source = readFileSync(inputPath, "utf8");

if (process.env.STAGING_REF && allowlist.project_ref !== process.env.STAGING_REF) {
  console.error(
    "Migration repair allowlist project_ref does not match the hard-pinned staging target.",
  );
  process.exit(1);
}

const rows = [];

for (const line of source.split(/\r?\n/)) {
  const cells = line.split(/[│|]/).map((cell) => cell.trim().replace(/^`|`$/g, "").trim());
  if (cells.length < 2) continue;

  const local = /^\d{14}$/.test(cells[0]) ? cells[0] : null;
  const remote = /^\d{14}$/.test(cells[1]) ? cells[1] : null;
  if (local || remote) rows.push({ local, remote });
}

if (rows.length === 0) {
  console.error("Could not parse any migration rows from Supabase CLI output; failing closed.");
  process.exit(1);
}

const localVersions = rows.map((row) => row.local).filter(Boolean);
const remoteVersions = rows.map((row) => row.remote).filter(Boolean);
const fingerprint = {
  localVersions: [...new Set(localVersions)].sort(),
  remoteVersions: [...new Set(remoteVersions)].sort(),
};

writeFileSync("migration-ledger-fingerprint.json", JSON.stringify(fingerprint, null, 2) + "\n");

const expectedLocalCount = allowlist.expected_local_version_count;
const expectedRemoteCount =
  mode === "plan"
    ? allowlist.expected_remote_version_count
    : mode === "post-repair"
      ? allowlist.expected_post_repair_remote_version_count
      : allowlist.expected_post_apply_remote_version_count;

if (localVersions.length !== expectedLocalCount || remoteVersions.length !== expectedRemoteCount) {
  console.error("Unexpected migration ledger version counts; failing closed.");
  console.error("Expected local:", expectedLocalCount, "Actual local:", localVersions.length);
  console.error("Expected remote:", expectedRemoteCount, "Actual remote:", remoteVersions.length);
  process.exit(1);
}

const localOnly = rows
  .filter((row) => row.local && !row.remote)
  .map((row) => row.local)
  .sort();
const remoteOnly = rows
  .filter((row) => !row.local && row.remote)
  .map((row) => row.remote)
  .sort();
const expectedRepair = allowlist.repair_versions.map((item) => item.version).sort();
const expectedApply = allowlist.apply_versions.map((item) => item.version).sort();
const expectedRemoteOnly = [...allowlist.remote_only_versions].sort();
const expectedPending =
  mode === "plan"
    ? [...expectedRepair, ...expectedApply].sort()
    : mode === "post-repair"
      ? expectedApply
      : [];

function sameSet(actual, expected) {
  return (
    actual.length === expected.length && actual.every((value, index) => value === expected[index])
  );
}

if (
  new Set(localVersions).size !== localVersions.length ||
  new Set(remoteVersions).size !== remoteVersions.length
) {
  console.error("Duplicate migration version detected in CLI output; failing closed.");
  process.exit(1);
}

if (!sameSet(remoteOnly, expectedRemoteOnly)) {
  console.error("Unexpected remote-only migration versions.");
  console.error("Expected:", expectedRemoteOnly.join(", "));
  console.error("Actual:  ", remoteOnly.join(", "));
  process.exit(1);
}

if (!sameSet(localOnly, expectedPending)) {
  console.error("Unexpected local-only migration versions; no unreviewed apply is permitted.");
  console.error("Expected pending versions:", expectedPending.join(", ") || "(none)");
  console.error("Actual pending versions:  ", localOnly.join(", ") || "(none)");
  process.exit(1);
}

if (mode !== "plan") {
  const requiredRemote = [...expectedRepair, ...(mode === "post-apply" ? expectedApply : [])];
  for (const version of requiredRemote) {
    if (!remoteVersions.includes(version)) {
      console.error("Expected version is missing from remote migration history:", version);
      process.exit(1);
    }
  }
}

if (mode === "plan") {
  console.log("STAGING MIGRATION PLAN: PASS");
  console.log("Pending versions exactly match the reviewed repair and apply allowlists:");
  for (const item of allowlist.repair_versions) {
    console.log("- LEDGER REPAIR " + item.version + ": " + item.reason);
  }
  for (const item of allowlist.apply_versions) {
    console.log("- SQL APPLY " + item.version + ": " + item.reason);
  }
  console.log("Remote-only alias versions preserved: " + expectedRemoteOnly.join(", "));
  process.exit(0);
}

if (mode === "post-repair") {
  console.log("STAGING LEDGER REPAIR: PASS");
  console.log(
    "Seven history entries are recorded; only the one reviewed SQL migration remains pending.",
  );
  process.exit(0);
}

console.log("STAGING POST-APPLY LEDGER: PASS");
console.log("Every local migration version is recorded remotely.");
console.log(
  "Only the two documented staging alias versions remain remote-only: " +
    expectedRemoteOnly.join(", "),
);
