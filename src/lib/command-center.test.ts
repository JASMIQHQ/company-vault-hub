import { describe, expect, test } from "bun:test";
import { buildMissions, buildReadiness, daysUntil } from "./command-center";
import { isAiCreditsExhausted, type TenderListItem } from "./tenders";

describe("date-only deadline handling", () => {
  const now = new Date(2026, 11, 1, 16, 0, 0).getTime();

  test("a date-only deadline due today remains due today", () => {
    expect(daysUntil("2026-12-01", now)).toBe(0);
  });

  test("a date-only deadline thirty days away uses calendar days", () => {
    expect(daysUntil("2026-12-31", now)).toBe(30);
  });

  test("an invalid date is not treated as a valid deadline", () => {
    expect(daysUntil("not-a-date", now)).toBeNull();
  });
});

describe("AI credit exhaustion guard", () => {
  test("recognizes the provider credit exhaustion message", () => {
    expect(isAiCreditsExhausted("AI credits exhausted. Please top up the workspace.")).toBe(true);
  });

  test("does not block retry for unrelated analysis errors", () => {
    expect(isAiCreditsExhausted("The source PDF could not be parsed.")).toBe(false);
  });

  test("pauses the dashboard retry mission when credits are exhausted", () => {
    const tender = {
      id: "nitda-test",
      title: "NITDA_080255",
      procuring_entity: "NITDA",
      analysis_status: "failed",
      analysis_error: "AI credits exhausted. Please top up the workspace.",
      submission_deadline: null,
    } as TenderListItem;

    const [mission] = buildMissions([], [tender], []);

    expect(mission.title).toBe("Tender analysis paused");
    expect(mission.detail).toContain("retry is paused");
  });
});


describe("verified evidence readiness", () => {
  test("does not count legacy or metadata-only matched rows as verified", () => {
    const tender = {
      id: "tender-1",
      analysis_status: "analyzed",
      compliance_percentage: 100,
    } as TenderListItem;

    const readiness = buildReadiness(
      [],
      [tender],
      [
        { tender_id: "tender-1", status: "matched", match_basis: "METADATA" },
        { tender_id: "tender-1", status: "matched", match_basis: null },
      ],
    );

    expect(readiness.requirementsVerified).toBe(0);
    expect(readiness.tenderReadiness).toBe(0);
  });

  test("counts only VERIFIED_FACT matches as verified", () => {
    const tender = {
      id: "tender-2",
      analysis_status: "analyzed",
      compliance_percentage: 0,
    } as TenderListItem;

    const readiness = buildReadiness(
      [],
      [tender],
      [
        { tender_id: "tender-2", status: "matched", match_basis: "VERIFIED_FACT" },
        { tender_id: "tender-2", status: "manual_review", match_basis: "METADATA" },
      ],
    );

    expect(readiness.requirementsVerified).toBe(1);
    expect(readiness.tenderReadiness).toBe(50);
  });
});
