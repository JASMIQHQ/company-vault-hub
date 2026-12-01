import { describe, expect, test } from "bun:test";
import { hasPdfSignature, nextAffidavitStatuses } from "./affidavit-requests";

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

describe("affidavit PDF file validation", () => {
  test("accepts a PDF header", () => {
    expect(hasPdfSignature(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]))).toBe(true);
  });

  test("rejects a spoofed MIME payload without a PDF header", () => {
    expect(hasPdfSignature(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(false);
  });

  test("rejects truncated file headers", () => {
    expect(hasPdfSignature(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBe(false);
  });
});
