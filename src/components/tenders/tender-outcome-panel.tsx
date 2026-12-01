import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type TenderOutcome = Database["public"]["Tables"]["tender_outcomes"]["Row"];
type OutcomeValue = "pending" | "won" | "lost" | "cancelled" | "withdrawn";

const outcomeLabels: Record<OutcomeValue, string> = {
  pending: "Awaiting result",
  won: "Won",
  lost: "Lost",
  cancelled: "Cancelled",
  withdrawn: "Withdrawn",
};

function validOutcome(value: string): OutcomeValue {
  return value in outcomeLabels ? (value as OutcomeValue) : "pending";
}

export function TenderOutcomePanel({
  tenderId,
  organizationId,
}: {
  tenderId: string;
  organizationId: string;
}) {
  const queryClient = useQueryClient();
  const outcomeQuery = useQuery({
    queryKey: ["tender-outcome", organizationId, tenderId],
    enabled: Boolean(organizationId && tenderId),
    queryFn: async (): Promise<TenderOutcome | null> => {
      const { data, error } = await supabase
        .from("tender_outcomes")
        .select("*")
        .eq("organization_id", organizationId)
        .eq("tender_id", tenderId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const [outcome, setOutcome] = useState<OutcomeValue>("pending");
  const [contractValue, setContractValue] = useState("");
  const [winningCompany, setWinningCompany] = useState("");
  const [reasonForLoss, setReasonForLoss] = useState("");
  const [lessonsLearned, setLessonsLearned] = useState("");

  useEffect(() => {
    const saved = outcomeQuery.data;
    if (!saved) return;
    setOutcome(validOutcome(saved.outcome));
    setContractValue(saved.contract_value === null ? "" : String(saved.contract_value));
    setWinningCompany(saved.winning_company ?? "");
    setReasonForLoss(saved.reason_for_loss ?? "");
    setLessonsLearned(saved.lessons_learned ?? "");
  }, [outcomeQuery.data]);

  const saveOutcome = useMutation({
    mutationFn: async () => {
      if (outcome === "lost" && !reasonForLoss.trim()) {
        throw new Error("Please record why the bid was lost.");
      }
      const parsedValue = contractValue.trim() ? Number(contractValue) : null;
      if (parsedValue !== null && (!Number.isFinite(parsedValue) || parsedValue < 0)) {
        throw new Error("Enter a valid non-negative contract value.");
      }
      const { data, error } = await supabase
        .from("tender_outcomes")
        .upsert(
          {
            tender_id: tenderId,
            organization_id: organizationId,
            outcome,
            contract_value: parsedValue,
            winning_company: winningCompany.trim() || null,
            reason_for_loss: reasonForLoss.trim() || null,
            lessons_learned: lessonsLearned.trim() || null,
          },
          { onConflict: "tender_id" },
        )
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["tender-outcome", organizationId, tenderId],
      });
      toast.success("Tender outcome saved.");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Could not save tender outcome.");
    },
  });

  const saved = outcomeQuery.data;
  const isSaved = Boolean(saved);

  return (
    <section className="glass-panel mt-5 overflow-hidden rounded-2xl">
      <div className="flex flex-col gap-2 border-b border-border/50 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <div className="flex items-center gap-2">
            <Award className="size-5 text-primary" />
            <h2 className="text-lg font-semibold">Tender outcome & learning</h2>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Record the official result and capture lessons to improve future bids.
          </p>
        </div>
        <Badge variant="outline" className="w-fit rounded-full">
          {isSaved ? outcomeLabels[validOutcome(saved!.outcome)] : "Not recorded"}
        </Badge>
      </div>

      {outcomeQuery.isPending ? (
        <div className="p-6 text-sm text-muted-foreground">Loading tender outcome…</div>
      ) : outcomeQuery.error ? (
        <div className="p-6 text-sm text-destructive">
          {(outcomeQuery.error as Error).message}
        </div>
      ) : (
        <form
          className="grid gap-4 p-5 sm:p-6"
          onSubmit={(event) => {
            event.preventDefault();
            saveOutcome.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm">
              Result
              <select
                value={outcome}
                onChange={(event) => setOutcome(validOutcome(event.target.value))}
                className="h-10 rounded-xl border border-input bg-background px-3"
              >
                {Object.entries(outcomeLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm">
              Contract value (NGN)
              <Input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={contractValue}
                onChange={(event) => setContractValue(event.target.value)}
                placeholder="Optional"
              />
            </label>
            <label className="grid gap-1.5 text-sm sm:col-span-2">
              Winning company (if known)
              <Input
                value={winningCompany}
                onChange={(event) => setWinningCompany(event.target.value)}
                maxLength={200}
                placeholder="Enter the awarded company, if publicly confirmed"
              />
            </label>
            {outcome === "lost" ? (
              <label className="grid gap-1.5 text-sm sm:col-span-2">
                Reason for loss <span className="text-destructive">*</span>
                <Textarea
                  value={reasonForLoss}
                  onChange={(event) => setReasonForLoss(event.target.value)}
                  maxLength={4000}
                  rows={3}
                  placeholder="Record the confirmed reason, not an assumption."
                  required
                />
              </label>
            ) : (
              <label className="grid gap-1.5 text-sm sm:col-span-2">
                Reason for loss (if applicable)
                <Textarea
                  value={reasonForLoss}
                  onChange={(event) => setReasonForLoss(event.target.value)}
                  maxLength={4000}
                  rows={2}
                  placeholder="Optional context"
                />
              </label>
            )}
            <label className="grid gap-1.5 text-sm sm:col-span-2">
              Lessons learned
              <Textarea
                value={lessonsLearned}
                onChange={(event) => setLessonsLearned(event.target.value)}
                maxLength={6000}
                rows={4}
                placeholder="What should the team repeat, improve or prepare earlier next time?"
              />
            </label>
          </div>

          {saved ? (
            <p className="text-xs text-muted-foreground">
              Last recorded {saved.updated_at ? new Date(saved.updated_at).toLocaleString() : "date unavailable"}.
              {" "}
              The record is attributed to the authenticated user and changes are audited.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Only an authorized member of the tender's company can record or update this result.
            </p>
          )}
          <div className="flex justify-end">
            <Button type="submit" className="rounded-xl" disabled={saveOutcome.isPending}>
              {saveOutcome.isPending ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Save className="mr-2 size-4" />
              )}
              {isSaved ? "Update outcome" : "Save outcome"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
