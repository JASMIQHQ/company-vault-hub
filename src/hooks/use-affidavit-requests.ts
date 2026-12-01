import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type AffidavitRequest = Database["public"]["Tables"]["affidavit_requests"]["Row"];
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

export function useAffidavitRequests(organizationId: string, tenderId: string) {
  return useQuery({
    queryKey: ["affidavit_requests", organizationId, tenderId],
    enabled: Boolean(organizationId && tenderId),
    queryFn: async (): Promise<AffidavitRequest[]> => {
      const { data, error } = await supabase
        .from("affidavit_requests")
        .select("*")
        .eq("organization_id", organizationId)
        .eq("tender_id", tenderId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useCreateAffidavitRequest(organizationId: string, tenderId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (affidavitType: string) => {
      const { data, error } = await supabase
        .from("affidavit_requests")
        .insert({
          organization_id: organizationId,
          tender_id: tenderId,
          affidavit_type: affidavitType,
          status: "draft",
        })
        .select("id")
        .single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["affidavit_requests", organizationId, tenderId],
      });
    },
  });
}

export function useAttachAffidavitFile(organizationId: string, tenderId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      requestId: string;
      status: "prepared" | "signed";
      storagePath: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
      sha256Hash: string;
    }) => {
      const { data, error } = await supabase.rpc("attach_affidavit_file", {
        p_request_id: input.requestId,
        p_status: input.status,
        p_storage_path: input.storagePath,
        p_file_name: input.fileName,
        p_mime_type: input.mimeType,
        p_file_size: input.fileSize,
        p_sha256_hash: input.sha256Hash,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["affidavit_requests", organizationId, tenderId],
      });
    },
  });
}

export function useSubmitAffidavitRequest(organizationId: string, tenderId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (requestId: string) => {
      const { error } = await supabase
        .from("affidavit_requests")
        .update({ status: "submitted" })
        .eq("id", requestId)
        .eq("organization_id", organizationId)
        .eq("tender_id", tenderId)
        .select("id")
        .single();
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["affidavit_requests", organizationId, tenderId],
      });
    },
  });
}
