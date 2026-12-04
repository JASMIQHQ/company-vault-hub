import { describe, expect, test } from "bun:test";
import { isChristmasSeason } from "./seasonal-branding";

describe("isChristmasSeason", () => {
  test("starts on December 1 and remains active through December 31", () => {
    expect(isChristmasSeason(new Date(2026, 11, 1))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 31))).toBe(true);
  });

  test("remains active through January 6", () => {
    expect(isChristmasSeason(new Date(2027, 0, 1))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 6))).toBe(true);
  });

  test("is disabled before December and after January 6", () => {
    expect(isChristmasSeason(new Date(2026, 10, 30))).toBe(false);
    expect(isChristmasSeason(new Date(2027, 0, 7))).toBe(false);
  });
});
