export type ProcurementTaskStatus = "pending" | "in_progress" | "completed" | "cancelled";
export type ProcurementTaskPriority = "low" | "normal" | "high" | "urgent";

export function nextProcurementTaskStatuses(status: string | null): ProcurementTaskStatus[] {
  switch (status ?? "pending") {
    case "pending":
      return ["in_progress", "completed", "cancelled"];
    case "in_progress":
      return ["pending", "completed", "cancelled"];
    case "completed":
      return ["in_progress"];
    case "cancelled":
      return ["pending"];
    default:
      return [];
  }
}
