export type AffidavitStatus = "draft" | "prepared" | "signed" | "submitted";

export function nextAffidavitStatuses(status: string | null): AffidavitStatus[] {
  switch (status ?? "draft") {
    case "draft":
      return ["prepared"];
    case "prepared":
      return ["signed"];
    case "signed":
      return ["submitted"];
    default:
      return [];
  }
}
