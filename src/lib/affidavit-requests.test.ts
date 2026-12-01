import { describe, expect, test } from "bun:test";
import { nextAffidavitStatuses } from "./affidavit-requests";

describe("affidavit request lifecycle", () => {
  test("draft can only move to prepared", () => {
    expect(nextAffidavitStatuses("draft")).toEqual(["prepared"]);
  });

  test("prepared can only move to signed", () => {
    expect(nextAffidavitStatuses("prepared")).toEqual(["signed"]);
  });

  test("signed can only move to submitted", () => {
    expect(nextAffidavitStatuses("signed")).toEqual(["submitted"]);
  });

  test("submitted is terminal", () => {
    expect(nextAffidavitStatuses("submitted")).toEqual([]);
  });

  test("unknown states expose no transition", () => {
    expect(nextAffidavitStatuses("unknown")).toEqual([]);
  });

  test("null legacy state uses draft transitions", () => {
    expect(nextAffidavitStatuses(null)).toEqual(["prepared"]);
  });
});
