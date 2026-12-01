import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type ProcurementTask = Database["public"]["Tables"]["procurement_tasks"]["Row"];
export type ProcurementTaskStatus = "pending" | "in_progress" | "completed" | "cancelled";
export type ProcurementTaskPriority = "low" | "normal" | "high" | "urgent";
export type ProcurementTaskAssignee = {
  profile_id: string;
  display_name: string | null;
};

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

export function useTenderTasks(organizationId: string | null, tenderId: string) {
  return useQuery({
    queryKey: ["procurement_tasks", organizationId, tenderId],
    enabled: Boolean(organizationId && tenderId),
    queryFn: async (): Promise<ProcurementTask[]> => {
      const { data, error } = await supabase
        .from("procurement_tasks")
        .select("*")
        .eq("organization_id", organizationId!)
        .eq("tender_id", tenderId)
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useTenderTaskAssignees(tenderId: string) {
  return useQuery({
    queryKey: ["tender_task_assignees", tenderId],
    enabled: Boolean(tenderId),
    queryFn: async (): Promise<ProcurementTaskAssignee[]> => {
      const { data, error } = await supabase.rpc("list_tender_task_assignees", {
        p_tender_id: tenderId,
      });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useCreateTenderTask(organizationId: string, tenderId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      task: string;
      dueDate: string | null;
      priority: ProcurementTaskPriority;
      assignedTo: string | null;
    }) => {
      const { data, error } = await supabase
        .from("procurement_tasks")
        .insert({
          organization_id: organizationId,
          tender_id: tenderId,
          task: input.task.trim(),
          due_date: input.dueDate,
          priority: input.priority,
          assigned_to: input.assignedTo,
          status: "pending",
        })
        .select("id")
        .single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["procurement_tasks", organizationId, tenderId],
      });
    },
  });
}

export function useUpdateTenderTaskStatus(organizationId: string, tenderId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { id: string; status: ProcurementTaskStatus }) => {
      const { error } = await supabase
        .from("procurement_tasks")
        .update({ status: input.status })
        .eq("id", input.id)
        .eq("organization_id", organizationId)
        .eq("tender_id", tenderId)
        .select("id")
        .single();
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["procurement_tasks", organizationId, tenderId],
      });
    },
  });
}
