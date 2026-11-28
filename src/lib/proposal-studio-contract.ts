export type ProposalRequirement = {
  requirement_name: string | null;
  requirement_text: string;
  category: string;
  status: string | null;
  match_basis: string | null;
  matched_document_id: string | null;
  lot_id: string | null;
};

export type ProposalEvidenceDocument = {
  id: string;
  organization_id: string;
  company_id: string;
  document_name: string;
  original_filename: string | null;
  verification_status: "unverified" | "verified" | "mismatch" | "failed";
  deleted_at: string | null;
  document_status: string | null;
  expiry_date: string | null;
};

function isExpired(expiryDate: string | null, asOf: Date): boolean {
  if (!expiryDate) return false;
  const expiry = new Date(`${expiryDate}T00:00:00`);
  const today = new Date(asOf);
  today.setHours(0, 0, 0, 0);
  const days = Math.ceil((expiry.getTime() - today.getTime()) / 86400000);
  return days < 0;
}

export function isCurrentVerifiedEvidence(
  requirement: ProposalRequirement,
  documents: ProposalEvidenceDocument[],
  organizationId: string,
  companyId: string,
  asOf = new Date(),
): boolean {
  if (requirement.status !== "matched" || requirement.match_basis !== "VERIFIED_FACT") {
    return false;
  }

  const document = documents.find((item) => item.id === requirement.matched_document_id);
  return Boolean(
    document &&
    document.organization_id === organizationId &&
    document.company_id === companyId &&
    document.verification_status === "verified" &&
    !document.deleted_at &&
    (!document.document_status || document.document_status === "active") &&
    !isExpired(document.expiry_date, asOf),
  );
}

export function buildProposalDraft({
  tenderTitle,
  companyName,
  requirements,
  documents,
  organizationId,
  companyId,
  preparedAt = new Date(),
}: {
  tenderTitle: string;
  companyName: string;
  requirements: ProposalRequirement[];
  documents: ProposalEvidenceDocument[];
  organizationId: string;
  companyId: string;
  preparedAt?: Date;
}): string {
  const evidence = requirements.filter((requirement) =>
    isCurrentVerifiedEvidence(requirement, documents, organizationId, companyId, preparedAt),
  );
  const gaps = requirements.filter(
    (requirement) =>
      requirement.match_basis !== "PROCEDURAL_DECLARATION" &&
      !isCurrentVerifiedEvidence(requirement, documents, organizationId, companyId, preparedAt),
  );
  const submissionSteps = requirements.filter(
    (requirement) => requirement.match_basis === "PROCEDURAL_DECLARATION",
  );

  const lines = [
    `# Technical Proposal Draft — ${tenderTitle}`,
    "",
    `**Bidder:** ${companyName}`,
    `**Prepared:** ${preparedAt.toISOString().slice(0, 10)}`,
    "**Document status:** Working draft — requires human review and approval",
    "",
    "> This draft is a structured starting point. It does not invent company experience, personnel, project references, prices, certifications or delivery commitments. Complete every marked section using approved company information before submission.",
    "",
    "## 1. Executive Summary",
    "",
    "[Bid team: write a concise summary of the proposed solution, the procuring entity's objectives and the bidder's demonstrable capability. Do not insert unsupported claims.]",
    "",
    "## 2. Understanding of the Requirement",
    "",
    ...requirements.map(
      (item, index) =>
        `${index + 1}. **${item.requirement_name ?? "Requirement"}:** ${item.requirement_text}`,
    ),
    "",
    "## 3. Technical Approach and Methodology",
    "",
    "[Bid team: describe the delivery approach, work packages, implementation method, quality controls and acceptance process. Reference only capabilities the company can substantiate.]",
    "",
    "## 4. Work Plan and Deliverables",
    "",
    "| Phase | Activities | Deliverables | Duration / Owner |",
    "|---|---|---|---|",
    "| Mobilisation | [Complete] | [Complete] | [Complete] |",
    "| Execution | [Complete] | [Complete] | [Complete] |",
    "| Testing and acceptance | [Complete] | [Complete] | [Complete] |",
    "| Handover and close-out | [Complete] | [Complete] | [Complete] |",
    "",
    "## 5. Relevant Experience and Personnel",
    "",
    "[Bid team: insert verified project references, CVs, named personnel and qualifications from approved company records. No experience or personnel claims have been generated.]",
    "",
    "## 6. Compliance Evidence Register",
    "",
    ...(evidence.length
      ? [
          "| Tender requirement | Verified Vault evidence |",
          "|---|---|",
          ...evidence.map((item) => {
            const document = documents.find(
              (candidate) => candidate.id === item.matched_document_id,
            );
            return `| ${item.requirement_name ?? item.requirement_text} | ${document?.document_name ?? document?.original_filename ?? "Verified document"} |`;
          }),
        ]
      : ["No tender requirement currently has qualifying verified Vault evidence."]),
    "",
    "## 7. Outstanding Compliance and Review Items",
    "",
    ...(gaps.length
      ? gaps.map(
          (item) =>
            `- [ ] ${item.requirement_name ?? item.requirement_text} — current status: ${item.status ?? "not assessed"}`,
        )
      : ["No outstanding evidence requirements are recorded by the current matcher."]),
    "",
    "## 8. Submission Actions",
    "",
    ...(submissionSteps.length
      ? submissionSteps.map((item) => `- [ ] ${item.requirement_name ?? item.requirement_text}`)
      : ["No procedural submission actions were classified for this tender."]),
    "",
    "## 9. Commercial and Financial Submission",
    "",
    "[Bid team: complete pricing, taxes, assumptions, validity period, payment terms and bid security strictly from the approved commercial response. No prices have been inferred.]",
    "",
    "## 10. Final Review and Authorisation",
    "",
    "- [ ] All statements are supported by approved company records.",
    "- [ ] All mandatory evidence is current and verified.",
    "- [ ] All submission instructions and procedural actions are completed.",
    "- [ ] Commercial figures have been independently checked.",
    "- [ ] The authorised approver has approved the final submission.",
    "",
    "**Approval name:** [Complete]",
    "",
    "**Approval date:** [Complete]",
    "",
    "**Version:** Working draft",
  ];
  return lines.flat().join("\n");
}

function csvCell(value: string | null | undefined): string {
  const text = value ?? "";
  const safe = /^[=+@-]/.test(text.trimStart()) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function buildRequirementMatrixCsv(
  requirements: ProposalRequirement[],
  documents: ProposalEvidenceDocument[],
  organizationId: string,
  companyId: string,
  asOf = new Date(),
): string {
  const header = [
    "Requirement",
    "Category",
    "Status",
    "Match basis",
    "Evidence document",
    "Evidence trust",
    "Lot ID",
  ];
  const rows = requirements.map((requirement) => {
    const document = documents.find(
      (item) =>
        item.id === requirement.matched_document_id &&
        item.organization_id === organizationId &&
        item.company_id === companyId &&
        !item.deleted_at,
    );
    const trusted = isCurrentVerifiedEvidence(
      requirement,
      documents,
      organizationId,
      companyId,
      asOf,
    );
    return [
      requirement.requirement_name ?? requirement.requirement_text,
      requirement.category,
      requirement.status,
      requirement.match_basis,
      document?.document_name ?? document?.original_filename ?? null,
      trusted ? "Verified evidence" : document ? "Candidate / review only" : "No linked evidence",
      requirement.lot_id,
    ];
  });
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}
