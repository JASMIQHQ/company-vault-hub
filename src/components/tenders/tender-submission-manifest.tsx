import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  FileText,
  Landmark,
  Scale,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";

type Props = {
  tenderId: string;
  organizationId: string;
  companyId: string;
  requiresBankReference: boolean;
  requiresAffidavit: boolean;
  submissionDeadline: string | null;
};

function displayStatus(value: string | null | undefined) {
  return (value ?? "not recorded").replaceAll("_", " ");
}

function isFutureDeadline(value: string) {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const deadline = new Date(dateOnly ? `${value}T23:59:59` : value).getTime();
  return Number.isFinite(deadline) && deadline > Date.now();
}

function ChecklistRow({
  icon,
  title,
  detail,
  status,
}: {
  icon: ReactNode;
  title: string;
  detail: string;
  status: "ready" | "review" | "missing" | "info";
}) {
  const styles = {
    ready: "border-success/25 bg-success-soft/20 text-success",
    review: "border-warning/25 bg-warning-soft/20 text-warning",
    missing: "border-destructive/25 bg-destructive/5 text-destructive",
    info: "border-border/60 bg-muted/15 text-muted-foreground",
  };

  return (
    <div className="flex items-start gap-3 rounded-xl border border-border/60 bg-background/30 p-3">
      <div className="mt-0.5 text-muted-foreground">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
      </div>
      <Badge
        variant="outline"
        className={`shrink-0 rounded-full capitalize ${styles[status]}`}
      >
        {status === "ready"
          ? "Recorded"
          : status === "missing"
            ? "Missing"
            : status === "review"
              ? "Review"
              : "Info"}
      </Badge>
    </div>
  );
}

export function TenderSubmissionManifest({
  tenderId,
  organizationId,
  companyId,
  requiresBankReference,
  requiresAffidavit,
  submissionDeadline,
}: Props) {
  const manifestQuery = useQuery({
    queryKey: ["tender-submission-manifest", organizationId, companyId, tenderId],
    enabled: Boolean(organizationId && companyId && tenderId),
    queryFn: async () => {
      const [requirements, bankReferences, affidavits, proposals] =
        await Promise.all([
          supabase
            .from("tender_requirements")
            .select("id, status, requirement_name")
            .eq("organization_id", organizationId)
            .eq("tender_id", tenderId),
          supabase
            .from("bank_reference_requests")
            .select(
              "id, bank_name, status, received_date, expiry_date, is_template, updated_at",
            )
            .eq("organization_id", organizationId)
            .eq("company_id", companyId)
            .eq("tender_id", tenderId)
            .eq("is_template", false)
            .order("updated_at", { ascending: false }),
          supabase
            .from("affidavit_requests")
            .select("id, affidavit_type, status, storage_path, updated_at")
            .eq("organization_id", organizationId)
            .eq("tender_id", tenderId)
            .order("updated_at", { ascending: false }),
          supabase
            .from("proposal_versions")
            .select("id, version_number, storage_path, created_at")
            .eq("organization_id", organizationId)
            .eq("tender_id", tenderId)
            .order("version_number", { ascending: false }),
        ]);

      if (requirements.error) throw requirements.error;
      if (bankReferences.error) throw bankReferences.error;
      if (affidavits.error) throw affidavits.error;
      if (proposals.error) throw proposals.error;

      return {
        requirements: requirements.data ?? [],
        bankReferences: bankReferences.data ?? [],
        affidavits: affidavits.data ?? [],
        proposals: proposals.data ?? [],
      };
    },
  });

  const data = manifestQuery.data;
  const requirementCounts = (data?.requirements ?? []).reduce(
    (acc, row) => {
      const status = String(row.status ?? "pending").toLowerCase();
      if (status === "matched") acc.matched += 1;
      else if (status === "missing") acc.missing += 1;
      else if (status === "expired") acc.expired += 1;
      else if (status === "manual_review") acc.review += 1;
      else acc.pending += 1;
      return acc;
    },
    { matched: 0, missing: 0, expired: 0, review: 0, pending: 0 },
  );

  const latestBank = data?.bankReferences[0];
  const latestAffidavit = data?.affidavits[0];
  const latestProposal = data?.proposals[0];
  const bankStatus = latestBank
    ? latestBank.status === "received" &&
      Boolean(latestBank.received_date) &&
      (!latestBank.expiry_date ||
        latestBank.expiry_date >= new Date().toISOString().slice(0, 10))
      ? "ready"
      : "review"
    : "missing";
  const affidavitStatus = latestAffidavit ? "review" : "missing";
  const deadlineStatus = submissionDeadline
    ? isFutureDeadline(submissionDeadline)
      ? "ready"
      : "review"
    : "missing";

  return (
    <section className="glass-panel mt-5 overflow-hidden rounded-2xl">
      <div className="border-b border-border/50 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FileCheck2 className="size-5 text-primary" />
              <h2 className="text-lg font-semibold">
                Submission package manifest
              </h2>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              A consolidated evidence and preparation checklist for this
              tender. Records are read from their source workflows.
            </p>
          </div>
          <Badge variant="outline" className="rounded-full">
            Read-only control
          </Badge>
        </div>
      </div>

      {manifestQuery.isPending ? (
        <div className="p-8 text-sm text-muted-foreground">
          Checking tender evidence and preparation records…
        </div>
      ) : manifestQuery.error ? (
        <div className="flex items-start gap-3 p-6 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-medium">
              The submission manifest could not be loaded.
            </p>
            <p className="mt-1 text-xs">
              {(manifestQuery.error as Error).message}
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
            <ChecklistRow
              icon={<FileText className="size-4" />}
              title="Tender requirements and evidence"
              detail={`${requirementCounts.matched} matched · ${requirementCounts.review} review · ${requirementCounts.missing} missing · ${requirementCounts.expired} expired · ${requirementCounts.pending} pending`}
              status={
                requirementCounts.missing + requirementCounts.expired > 0
                  ? "missing"
                  : requirementCounts.review + requirementCounts.pending > 0
                    ? "review"
                    : "ready"
              }
            />
            <ChecklistRow
              icon={<Landmark className="size-4" />}
              title="Bank reference"
              detail={
                !requiresBankReference
                  ? "Not stated as a tender requirement."
                  : latestBank
                    ? `${latestBank.bank_name || "Bank not recorded"} · ${displayStatus(latestBank.status)}${latestBank.received_date ? ` · received ${latestBank.received_date}` : ""}`
                    : "Required by the tender, but no linked request is recorded."
              }
              status={!requiresBankReference ? "info" : bankStatus}
            />
            <ChecklistRow
              icon={<Scale className="size-4" />}
              title="Affidavit"
              detail={
                !requiresAffidavit
                  ? "Not stated as a tender requirement."
                  : latestAffidavit
                    ? `${latestAffidavit.affidavit_type || "Affidavit type not recorded"} · ${displayStatus(latestAffidavit.status)} · ${latestAffidavit.storage_path ? "file attached" : "no file attached"}`
                    : "Required by the tender, but no linked affidavit request is recorded."
              }
              status={!requiresAffidavit ? "info" : affidavitStatus}
            />
            <ChecklistRow
              icon={<FileCheck2 className="size-4" />}
              title="Proposal version"
              detail={
                latestProposal
                  ? `Latest recorded version: v${latestProposal.version_number ?? "?"} · ${latestProposal.storage_path ? "file path recorded" : "no file path recorded"} · ${data?.proposals.length ?? 0} version(s) total`
                  : "No proposal version is recorded for this tender."
              }
              status={latestProposal?.storage_path ? "review" : "missing"}
            />
            <ChecklistRow
              icon={<CalendarClock className="size-4" />}
              title="Submission deadline"
              detail={
                submissionDeadline
                  ? new Date(submissionDeadline).toLocaleString("en-NG")
                  : "No submission deadline is recorded."
              }
              status={deadlineStatus}
            />
          </div>
          <div className="border-t border-border/50 bg-muted/10 p-4 sm:p-5">
            <div className="flex items-center gap-2 text-sm font-medium">
              <CheckCircle2 className="size-4 text-muted-foreground" />
              Preparation controls
            </div>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              This manifest does not approve, sign, certify or submit a bid.
              “Recorded” means a source record exists, not that the document has
              passed human/legal review. Final approval, signed-file validation,
              package export and human-confirmed submission remain separate
              controlled steps.
            </p>
          </div>
        </>
      )}
    </section>
  );
}
