import { describe, expect, test } from "bun:test";
import { nextProcurementTaskStatuses } from "./procurement-tasks";

describe("tender task lifecycle", () => {
  test("pending tasks can start, complete or be cancelled", () => {
    expect(nextProcurementTaskStatuses("pending")).toEqual([
      "in_progress",
      "completed",
      "cancelled",
    ]);
  });

  test("in-progress tasks can be returned to pending, completed or cancelled", () => {
    expect(nextProcurementTaskStatuses("in_progress")).toEqual([
      "pending",
      "completed",
      "cancelled",
    ]);
  });

  test("completed tasks can only be reopened to in progress", () => {
    expect(nextProcurementTaskStatuses("completed")).toEqual(["in_progress"]);
  });

  test("cancelled tasks can only be reopened to pending", () => {
    expect(nextProcurementTaskStatuses("cancelled")).toEqual(["pending"]);
  });

  test("unknown states expose no transition", () => {
    expect(nextProcurementTaskStatuses("unknown")).toEqual([]);
  });

  test("null legacy state uses pending transitions", () => {
    expect(nextProcurementTaskStatuses(null)).toEqual([
      "in_progress",
      "completed",
      "cancelled",
    ]);
  });
});
