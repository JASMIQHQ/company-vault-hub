import {
  buildProposalDraft,
  buildRequirementMatrixCsv,
  isCurrentVerifiedEvidence,
  type ProposalEvidenceDocument,
  type ProposalRequirement,
} from "../../../src/lib/proposal-studio-contract.ts";

const asOf = new Date("2026-11-28T12:00:00.000Z");

function requirement(overrides: Partial<ProposalRequirement> = {}): ProposalRequirement {
  return {
    requirement_name: "Valid tax clearance",
    requirement_text: "Provide a current tax clearance certificate.",
    category: "corporate",
    status: "matched",
    match_basis: "VERIFIED_FACT",
    matched_document_id: "doc-a",
    lot_id: null,
    ...overrides,
  };
}

function document(overrides: Partial<ProposalEvidenceDocument> = {}): ProposalEvidenceDocument {
  return {
    id: "doc-a",
    organization_id: "org-a",
    company_id: "company-a",
    document_name: "Tax Clearance Certificate",
    original_filename: "tax-clearance.pdf",
    verification_status: "verified",
    deleted_at: null,
    document_status: "active",
    expiry_date: "2027-06-30",
    ...overrides,
  };
}

Deno.test("only matched VERIFIED_FACT with current same-company evidence qualifies", () => {
  if (!isCurrentVerifiedEvidence(requirement(), [document()], "org-a", "company-a", asOf)) {
    throw new Error("A current verified same-company document should qualify.");
  }
});

Deno.test("procedural declarations never count as verified evidence", () => {
  const item = requirement({ match_basis: "PROCEDURAL_DECLARATION" });
  if (isCurrentVerifiedEvidence(item, [document()], "org-a", "company-a", asOf)) {
    throw new Error("Procedural actions must not be treated as Vault evidence.");
  }
});

Deno.test("unverified, expired, deleted, inactive and cross-company documents are excluded", () => {
  const invalidDocuments = [
    document({ verification_status: "unverified" }),
    document({ expiry_date: "2026-11-27" }),
    document({ deleted_at: "2026-11-28T10:00:00.000Z" }),
    document({ document_status: "archived" }),
    document({ document_status: null }),
    document({ company_id: "company-b" }),
    document({ organization_id: "org-b" }),
  ];
  for (const candidate of invalidDocuments) {
    if (isCurrentVerifiedEvidence(requirement(), [candidate], "org-a", "company-a", asOf)) {
      throw new Error("An ineligible evidence document was accepted: " + JSON.stringify(candidate));
    }
  }
});

Deno.test("proposal draft separates evidence gaps from procedural actions", () => {
  const items = [
    requirement(),
    requirement({
      requirement_name: "OEM authorisation",
      requirement_text: "Provide OEM authorisation.",
      matched_document_id: "doc-missing",
      status: "missing",
      match_basis: null,
    }),
    requirement({
      requirement_name: "Attend site inspection",
      requirement_text: "Attend the mandatory site inspection.",
      matched_document_id: null,
      match_basis: "PROCEDURAL_DECLARATION",
      status: "pending",
    }),
  ];
  const draft = buildProposalDraft({
    tenderTitle: "Solar Installation Tender",
    companyName: "Net-Trix Solutions Ltd",
    requirements: items,
    documents: [document()],
    organizationId: "org-a",
    companyId: "company-a",
    preparedAt: asOf,
  });
  if (!draft.includes("Tax Clearance Certificate")) {
    throw new Error("Verified evidence should appear in the evidence register.");
  }
  if (!draft.includes("OEM authorisation — current status: missing")) {
    throw new Error("Missing evidence should appear in the review section.");
  }
  if (!draft.includes("Attend site inspection")) {
    throw new Error("Procedural actions should appear in the submission actions section.");
  }
  if (draft.includes("| Attend site inspection |")) {
    throw new Error("Procedural actions must not appear in the verified evidence register.");
  }
  if (!draft.includes("No experience or personnel claims have been generated.")) {
    throw new Error("Unsupported company claims must remain human-completion placeholders.");
  }
  if (!draft.includes("No prices have been inferred.")) {
    throw new Error("Commercial values must remain human-completion placeholders.");
  }
});

Deno.test("compliance CSV escapes quotes and neutralises spreadsheet formulas", () => {
  const rows = [
    requirement({
      requirement_name: '=HYPERLINK("https://bad.example","Open")',
      requirement_text: "Formula test",
    }),
    requirement({
      requirement_name: "Normal, quoted requirement",
      requirement_text: "Quoted test",
      matched_document_id: "doc-b",
      match_basis: null,
      status: "review",
    }),
    requirement({
      requirement_name: "+SUM(1,1)",
      requirement_text: "Formula prefix test",
      matched_document_id: null,
      match_basis: null,
      status: "missing",
    }),
  ];
  const csv = buildRequirementMatrixCsv(rows, [document()], "org-a", "company-a", asOf);
  if (!csv.includes(`"'=HYPERLINK(""https://bad.example"",""Open"")"`)) {
    throw new Error("Formula-like values must be prefixed and CSV quotes escaped.");
  }
  if (!csv.includes('"Normal, quoted requirement"')) {
    throw new Error("CSV commas must remain inside quoted cells.");
  }
  if (!csv.includes("'+SUM(1,1)")) {
    throw new Error("Formula-like plus-prefixed values must be neutralised.");
  }
});

Deno.test("CSV does not disclose evidence from another company", () => {
  const csv = buildRequirementMatrixCsv(
    [requirement()],
    [document({ company_id: "company-b", document_name: "Company B confidential evidence" })],
    "org-a",
    "company-a",
    asOf,
  );
  if (csv.includes("Company B confidential evidence")) {
    throw new Error("Cross-company document names must not appear in the matrix.");
  }
  if (!csv.includes('"No linked evidence"')) {
    throw new Error("Cross-company evidence should be represented as unlinked.");
  }
});
