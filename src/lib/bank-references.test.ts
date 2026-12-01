import { describe, expect, test } from "bun:test";
import {
  effectiveStatus,
  nextBankReferenceStatuses,
  type BankReferenceListItem,
} from "./bank-references";

function item(overrides: Partial<BankReferenceListItem> = {}): BankReferenceListItem {
  return {
    id: "request-1",
    bank_name: "QA Bank",
    status: "draft",
    request_date: "2026-12-01",
    expected_date: null,
    received_date: null,
    expiry_date: null,
    notes: null,
    created_at: "2026-12-01T00:00:00Z",
    is_template: false,
    company_id: "company-1",
    company_name: "QA Company",
    tender_id: null,
    tender_title: null,
    request_metadata: {},
    ...overrides,
  };
}

describe("bank reference lifecycle", () => {
  test("draft can be requested or cancelled", () => {
    expect(nextBankReferenceStatuses(item({ status: "draft" }))).toEqual([
      "requested",
      "cancelled",
    ]);
  });

  test("legacy pending rows retain safe next actions", () => {
    expect(nextBankReferenceStatuses(item({ status: "pending" }))).toEqual([
      "requested",
      "processing",
      "received",
      "cancelled",
    ]);
  });

  test("requested can move to processing, received or cancelled", () => {
    expect(nextBankReferenceStatuses(item({ status: "requested" }))).toEqual([
      "processing",
      "received",
      "cancelled",
    ]);
  });

  test("processing can move to received or cancelled", () => {
    expect(nextBankReferenceStatuses(item({ status: "processing" }))).toEqual([
      "received",
      "cancelled",
    ]);
  });

  test("received, expired and cancelled are terminal in the UI", () => {
    expect(nextBankReferenceStatuses(item({ status: "received" }))).toEqual([]);
    expect(nextBankReferenceStatuses(item({ status: "expired" }))).toEqual([]);
    expect(nextBankReferenceStatuses(item({ status: "cancelled" }))).toEqual([]);
  });

  test("an expired received reference is displayed as expired and cannot be advanced", () => {
    const expired = item({ status: "received", expiry_date: "2000-01-01" });
    expect(effectiveStatus(expired)).toBe("EXPIRED");
    expect(nextBankReferenceStatuses(expired)).toEqual([]);
  });

  test("templates do not expose operational status transitions", () => {
    expect(nextBankReferenceStatuses(item({ is_template: true }))).toEqual([]);
  });
});
