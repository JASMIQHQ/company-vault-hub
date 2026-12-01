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

/** Lightweight browser-side signature check; server authorization remains authoritative. */
export function hasPdfSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}
