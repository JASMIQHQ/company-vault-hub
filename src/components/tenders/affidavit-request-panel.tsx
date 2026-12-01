import { useState, type ChangeEvent, type FormEvent } from "react";
import { FileCheck2, FileUp, Loader2, Plus, Send, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  useAffidavitRequests,
  useAttachAffidavitFile,
  useCreateAffidavitRequest,
  useSubmitAffidavitRequest,
  type AffidavitRequest,
  type AffidavitStatus,
} from "@/hooks/use-affidavit-requests";
import { supabase } from "@/integrations/supabase/client";
import { hasPdfSignature } from "@/lib/affidavit-requests";

const AFFIDAVIT_TYPES = [
  "Non-Collusion / Non-Conspiracy",
  "Non-Conviction",
  "No Bankruptcy / Insolvency",
  "Authenticity of Documents",
  "Conflict of Interest Disclosure",
  "Other / Tender-Specific",
];

const MAX_PDF_SIZE = 20 * 1024 * 1024;
const AFFIDAVIT_INTRO_COPY =
  "Prepare, sign and track tender affidavits. Use solicitor-approved wording before submission.";
const AFFIDAVIT_LEGAL_NOTICE =
  "PDF only, maximum 20 MB. The signed file is stored privately under this company and tender. This tracker does not replace legal review or witnessing before a Commissioner for Oaths.";

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function statusLabel(status: string | null) {
  return (status ?? "draft").replaceAll("_", " ");
}

async function sha256(file: File) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function AffidavitRequestPanel({
  organizationId,
  tenderId,
  companyId,
}: {
  organizationId: string;
  tenderId: string;
  companyId: string;
}) {
  const requestsQuery = useAffidavitRequests(organizationId, tenderId);
  const createRequest = useCreateAffidavitRequest(organizationId, tenderId);
  const attachFile = useAttachAffidavitFile(organizationId, tenderId);
  const submitRequest = useSubmitAffidavitRequest(organizationId, tenderId);
  const [affidavitType, setAffidavitType] = useState(AFFIDAVIT_TYPES[0]);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      await createRequest.mutateAsync(affidavitType);
      toast.success("Affidavit request created.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create affidavit request.");
    }
  };

  const handleUpload = async (
    request: AffidavitRequest,
    status: "prepared" | "signed",
    file: File,
  ) => {
    if (file.size <= 0 || file.size > MAX_PDF_SIZE) {
      toast.error("Choose a PDF file up to 20 MB.");
      return;
    }

    const uploadKey = `${request.id}:${status}`;
    setUploadingId(uploadKey);

    try {
      const signature = new Uint8Array(await file.slice(0, 5).arrayBuffer());
      if (!hasPdfSignature(signature)) {
        toast.error("The selected file does not contain a valid PDF header.");
        return;
      }

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-180) || "affidavit.pdf";
      const storagePath = `${companyId}/${tenderId}/affidavits/${request.id}/${status}-${Date.now()}-${safeName}`;
      const hash = await sha256(file);
      const { error: uploadError } = await supabase.storage
        .from("tender-files")
        .upload(storagePath, file, {
          contentType: "application/pdf",
          upsert: false,
        });
      if (uploadError) throw uploadError;
      try {
        await attachFile.mutateAsync({
          requestId: request.id,
          status,
          storagePath,
          fileName: safeName,
          mimeType: "application/pdf",
          fileSize: file.size,
          sha256Hash: hash,
        });
      } catch (attachError) {
        const { data: current, error: readError } = await supabase
          .from("affidavit_requests")
          .select("status, storage_path")
          .eq("id", request.id)
          .eq("organization_id", organizationId)
          .single();

        if (!readError && current?.status === status && current.storage_path === storagePath) {
          await requestsQuery.refetch();
          toast.success(
            status === "prepared" ? "Prepared affidavit saved." : "Signed affidavit saved.",
          );
          return;
        }

        if (!readError) {
          await supabase.storage.from("tender-files").remove([storagePath]);
        }
        throw attachError;
      }

      toast.success(
        status === "prepared" ? "Prepared affidavit saved." : "Signed affidavit saved.",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not upload affidavit PDF.");
    } finally {
      setUploadingId(null);
    }
  };

  const handleFileChange = (
    request: AffidavitRequest,
    status: "prepared" | "signed",
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void handleUpload(request, status, file);
  };

  const handleSubmit = async (requestId: string) => {
    setSubmittingId(requestId);
    try {
      await submitRequest.mutateAsync(requestId);
      toast.success("Affidavit marked as submitted.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not submit affidavit.");
    } finally {
      setSubmittingId(null);
    }
  };

  const openLatestFile = async (request: AffidavitRequest) => {
    if (!request.storage_path) return;
    const previewWindow = window.open("about:blank", "_blank");
    if (previewWindow) previewWindow.opener = null;

    const { data, error } = await supabase.storage
      .from("tender-files")
      .createSignedUrl(request.storage_path, 60);
    if (error) {
      previewWindow?.close();
      toast.error(error.message);
      return;
    }

    if (previewWindow) {
      previewWindow.location.href = data.signedUrl;
    } else {
      window.location.assign(data.signedUrl);
    }
  };

  const requests = requestsQuery.data ?? [];

  return (
    <section className="glass-panel mt-5 overflow-hidden rounded-2xl">
      <div className="flex flex-col gap-2 border-b border-border/50 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-primary" />
            <h2 className="text-lg font-semibold">Affidavit requests</h2>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{AFFIDAVIT_INTRO_COPY}</p>
        </div>
        <Badge variant="outline" className="w-fit rounded-full">
          {requests.length} total
        </Badge>
      </div>

      <form
        onSubmit={handleCreate}
        className="flex flex-col gap-3 border-b border-border/50 bg-muted/10 p-5 sm:flex-row sm:items-center sm:p-6"
      >
        <select
          className="h-10 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-sm"
          value={affidavitType}
          onChange={(event) => setAffidavitType(event.target.value)}
          aria-label="Affidavit type"
        >
          {AFFIDAVIT_TYPES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <Button type="submit" size="sm" className="rounded-xl" disabled={createRequest.isPending}>
          {createRequest.isPending ? (
            <Loader2 className="mr-2 size-4 animate-spin" />
          ) : (
            <Plus className="mr-2 size-4" />
          )}
          Create request
        </Button>
      </form>

      <div className="border-b border-border/50 bg-muted/5 px-5 py-3 text-xs text-muted-foreground sm:px-6">
        {AFFIDAVIT_LEGAL_NOTICE}
      </div>

      {requestsQuery.isPending ? (
        <div className="p-6 text-sm text-muted-foreground">Loading affidavit requests…</div>
      ) : requestsQuery.error ? (
        <div className="p-6 text-sm text-destructive">{(requestsQuery.error as Error).message}</div>
      ) : requests.length === 0 ? (
        <div className="p-8 text-center">
          <FileCheck2 className="mx-auto size-7 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium">No affidavit requests yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Create the first request for this tender.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border/50">
          {requests.map((request) => {
            const status = (request.status ?? "draft") as AffidavitStatus;
            const isUploading =
              uploadingId === `${request.id}:prepared` || uploadingId === `${request.id}:signed`;
            return (
              <article key={request.id} className="flex flex-col gap-3 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{request.affidavit_type ?? "Affidavit"}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Created {formatDate(request.created_at)}
                    </p>
                  </div>
                  <Badge variant="outline" className="rounded-full capitalize">
                    {statusLabel(status)}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {request.storage_path ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="rounded-xl"
                      onClick={() => void openLatestFile(request)}
                    >
                      <FileCheck2 className="mr-2 size-4" />
                      View latest PDF
                    </Button>
                  ) : null}

                  {status === "draft" ? (
                    <label className="inline-flex h-9 cursor-pointer items-center rounded-xl border border-input px-3 text-xs font-medium hover:bg-muted">
                      <FileUp className="mr-2 size-4" />
                      {isUploading ? "Uploading…" : "Upload prepared PDF"}
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="sr-only"
                        disabled={isUploading}
                        onChange={(event) => handleFileChange(request, "prepared", event)}
                      />
                    </label>
                  ) : null}

                  {status === "prepared" ? (
                    <label className="inline-flex h-9 cursor-pointer items-center rounded-xl border border-input px-3 text-xs font-medium hover:bg-muted">
                      <FileUp className="mr-2 size-4" />
                      {isUploading ? "Uploading…" : "Upload signed PDF"}
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="sr-only"
                        disabled={isUploading}
                        onChange={(event) => handleFileChange(request, "signed", event)}
                      />
                    </label>
                  ) : null}

                  {status === "signed" ? (
                    <Button
                      type="button"
                      size="sm"
                      className="rounded-xl"
                      disabled={submittingId === request.id}
                      onClick={() => void handleSubmit(request.id)}
                    >
                      {submittingId === request.id ? (
                        <Loader2 className="mr-2 size-4 animate-spin" />
                      ) : (
                        <Send className="mr-2 size-4" />
                      )}
                      Mark submitted
                    </Button>
                  ) : null}

                  {status === "submitted" ? (
                    <Badge variant="secondary" className="rounded-full">
                      Submission recorded
                    </Badge>
                  ) : null}
                </div>
                <div className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-3">
                  <span>Prepared: {formatDate(request.prepared_at)}</span>
                  <span>Signed: {formatDate(request.signed_at)}</span>
                  <span>Submitted: {formatDate(request.submitted_at)}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
