import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FilePlus2, FileSpreadsheet, FileText, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { TenderRequirementWithLot } from "@/hooks/use-tenders";
import type { CompanyDocument } from "@/lib/vault";
import {
  buildProposalDraft,
  buildRequirementMatrixCsv,
  isCurrentVerifiedEvidence,
} from "@/lib/proposal-studio-contract";

type SavedProposal = {
  id: string;
  title: string | null;
  document_type: string;
  content_markdown: string | null;
  version: number | null;
  approved: boolean | null;
  created_at: string | null;
};

function downloadMarkdown(content: string, filename: string) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function downloadRequirementMatrix(
  requirements: TenderRequirementWithLot[],
  documents: CompanyDocument[],
  organizationId: string,
  companyId: string,
  tenderTitle: string,
) {
  const csv = buildRequirementMatrixCsv(
    requirements,
    documents,
    organizationId,
    companyId,
  );
  const blob = new Blob(["\\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${tenderTitle.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-compliance-matrix.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ProposalStudio({
  tenderId,
  tenderTitle,
  organizationId,
  companyName,
  requirements,
  documents,
  companyId,
}: {
  tenderId: string;
  tenderTitle: string;
  organizationId: string;
  companyId: string;
  companyName: string;
  requirements: TenderRequirementWithLot[];
  documents: CompanyDocument[];
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const savedQuery = useQuery({
    queryKey: ["generated_documents", organizationId, tenderId],
    enabled: Boolean(organizationId && tenderId),
    queryFn: async (): Promise<SavedProposal[]> => {
      const { data, error } = await supabase
        .from("generated_documents")
        .select("id, title, document_type, content_markdown, version, approved, created_at")
        .eq("organization_id", organizationId)
        .eq("tender_id", tenderId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as SavedProposal[];
    },
  });

  const verifiedEvidenceCount = useMemo(
    () =>
      requirements.filter((requirement) =>
        isCurrentVerifiedEvidence(requirement, documents, organizationId, companyId),
      ).length,
    [requirements, documents, organizationId, companyId],
  );

  const saveDraft = useMutation({
    mutationFn: async () => {
      if (!draft.trim()) {
        throw new Error("Generate or write a proposal draft before saving.");
      }
      const nextVersion =
        Math.max(0, ...(savedQuery.data ?? []).map((item) => item.version ?? 0)) + 1;
      const { data, error } = await supabase
        .from("generated_documents")
        .insert({
          organization_id: organizationId,
          tender_id: tenderId,
          document_type: "technical_proposal",
          title: `Technical Proposal — ${tenderTitle}`,
          content_markdown: draft,
          version: nextVersion,
          approved: false,
        })
        .select("id")
        .single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: async (id) => {
      setActiveId(id);
      await queryClient.invalidateQueries({
        queryKey: ["generated_documents", organizationId, tenderId],
      });
      toast.success("Proposal draft saved to this tender.");
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not save proposal draft."),
  });

  const startDraft = () => {
    setDraft(
      buildProposalDraft({
        tenderTitle,
        companyName,
        requirements,
        documents,
        organizationId,
        companyId,
      }),
    );
    setActiveId(null);
  };
  const loadSaved = (item: SavedProposal) => {
    setDraft(item.content_markdown ?? "");
    setActiveId(item.id);
  };

  return (
    <section className="glass-panel mt-5 overflow-hidden rounded-2xl">
      <div className="flex flex-col gap-4 border-b border-border/50 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">Bid document studio</h2>
            <Badge variant="outline" className="rounded-full">
              Deterministic draft
            </Badge>
          </div>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Build a structured technical proposal from this tender&apos;s requirements and verified
            Vault evidence. Unsupported company claims remain explicit placeholders.
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5 text-success" />
            {verifiedEvidenceCount} requirement(s) currently backed by verified Vault evidence
          </p>
        </div>
        <Button
          type="button"
          onClick={startDraft}
          className="shrink-0 rounded-xl"
          disabled={requirements.length === 0}
        >
          <FilePlus2 className="mr-2 size-4" />
          Build proposal draft
        </Button>
      </div>

      {savedQuery.isError ? (
        <div className="flex items-center gap-2 border-b border-border/50 px-5 py-3 text-sm text-destructive">
          Saved proposal drafts could not be loaded. Check your access and retry.
          <Button variant="ghost" size="sm" onClick={() => void savedQuery.refetch()}>
            Retry
          </Button>
        </div>
      ) : null}

      {(savedQuery.data ?? []).length ? (
        <div className="flex flex-wrap gap-2 border-b border-border/50 px-5 py-4">
          {(savedQuery.data ?? []).map((item) => (
            <Button
              key={item.id}
              type="button"
              size="sm"
              variant={activeId === item.id ? "secondary" : "outline"}
              className="rounded-xl"
              onClick={() => loadSaved(item)}
            >
              <FileText className="mr-1.5 size-3.5" />
              {item.title ?? `Proposal v${item.version ?? 1}`}
              <span className="ml-1 text-xs text-muted-foreground">v{item.version ?? 1}</span>
            </Button>
          ))}
        </div>
      ) : null}

      <div className="space-y-3 p-5 sm:p-6">
        <Textarea
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setActiveId(null);
          }}
          rows={18}
          className="min-h-[420px] font-mono text-xs leading-6"
          placeholder="Build a proposal draft to start. The draft will use verified evidence only and clearly mark sections that require your team's input."
          aria-label="Technical proposal draft in Markdown"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {activeId
              ? "Editing a saved version. Saving creates a new version."
              : "Unsaved changes are not stored until you save."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-xl"
              disabled={requirements.length === 0}
              onClick={() =>
                downloadRequirementMatrix(
                  requirements,
                  documents,
                  organizationId,
                  companyId,
                  tenderTitle,
                )
              }
            >
              <FileSpreadsheet className="mr-2 size-4" />
              Export compliance CSV
            </Button>
            <Button
              type="button"
              variant="outline"
              className="rounded-xl"
              disabled={!draft.trim()}
              onClick={() => downloadMarkdown(draft, "jasmiq-technical-proposal.md")}
            >
              <Download className="mr-2 size-4" />
              Export Markdown
            </Button>
            <Button
              type="button"
              className="rounded-xl"
              disabled={!draft.trim() || saveDraft.isPending}
              onClick={() => saveDraft.mutate()}
            >
              <Save className="mr-2 size-4" />
              {saveDraft.isPending ? "Saving…" : "Save new version"}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
