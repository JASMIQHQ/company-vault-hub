import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Award, BarChart3, CircleAlert, RefreshCw, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrganization } from "@/hooks/use-active-organization";
import { useSession } from "@/hooks/use-vault";

export const Route = createFileRoute("/_authenticated/performance")({
  head: () => ({
    meta: [
      { title: "Performance Insights | JASMIQ Procurement AI" },
      {
        name: "description",
        content: "Review recorded tender outcomes, win rate, awarded value and lessons learned.",
      },
    ],
  }),
  component: PerformanceInsightsPage,
});

type OutcomeFilter = "all" | "won" | "lost" | "pending";

function money(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "Not recorded";
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(value);
}

function PerformanceInsightsPage() {
  const { session, isLoading: sessionLoading } = useSession();
  const org = useActiveOrganization(session, sessionLoading);
  const [filter, setFilter] = useState<OutcomeFilter>("all");
  const organizationId = org.activeOrgId;

  const outcomesQuery = useQuery({
    queryKey: ["procurement-performance", organizationId],
    enabled: Boolean(session) && Boolean(organizationId),
    queryFn: async () => {
      const { data: outcomes, error: outcomeError } = await supabase
        .from("tender_outcomes")
        .select(
          "id, tender_id, outcome, contract_value, winning_company, reason_for_loss, lessons_learned, created_at",
        )
        .eq("organization_id", organizationId!)
        .order("created_at", { ascending: false });
      if (outcomeError) throw outcomeError;

      const rows = outcomes ?? [];
      const tenderIds = [...new Set(rows.map((row) => row.tender_id))];
      if (tenderIds.length === 0) return [];

      const { data: tenders, error: tenderError } = await supabase
        .from("tenders")
        .select("id, title, procuring_entity, reference_number, submission_deadline")
        .eq("organization_id", organizationId!)
        .in("id", tenderIds);
      if (tenderError) throw tenderError;

      const tenderById = new Map((tenders ?? []).map((tender) => [tender.id, tender]));
      return rows.map((row) => ({
        ...row,
        tender: tenderById.get(row.tender_id) ?? null,
      }));
    },
  });

  const rows = outcomesQuery.data ?? [];
  const won = rows.filter((row) => row.outcome === "won");
  const lost = rows.filter((row) => row.outcome === "lost");
  const pending = rows.filter((row) => row.outcome === "pending");
  const decided = won.length + lost.length;
  const winRate = decided > 0 ? Math.round((won.length / decided) * 100) : null;
  const awardedValue = won.reduce(
    (total, row) => total + Number(row.contract_value ?? 0),
    0,
  );
  const visible = rows.filter(
    (row) =>
      filter === "all" ||
      (filter === "pending"
        ? row.outcome === "pending"
        : row.outcome === filter),
  );

  const bootstrapping = org.bootstrapping;
  const orgMissing =
    !bootstrapping && !org.error && Boolean(session) && !organizationId;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-primary">
            <BarChart3 className="size-5" />
            <span className="text-xs font-semibold uppercase tracking-[0.16em]">
              Procurement intelligence
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            Performance Insights
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
            Learn from recorded bid outcomes and build a clearer picture of your procurement performance.
          </p>
        </div>
        <Button
          variant="outline"
          className="rounded-xl"
          onClick={() => void outcomesQuery.refetch()}
          disabled={outcomesQuery.isFetching}
        >
          <RefreshCw
            className={`mr-2 size-4 ${outcomesQuery.isFetching ? "animate-spin" : ""}`}
          />
          Refresh
        </Button>
      </header>

      {orgMissing ? (
        <div className="glass-panel mt-6 p-10 text-center">
          <p className="font-medium">No active company workspace</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Join an organization or ask an administrator to grant access.
          </p>
        </div>
      ) : org.error ? (
        <div className="glass-panel mt-6 p-8 text-sm text-destructive">
          {org.error.message}
        </div>
      ) : (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Recorded outcomes"
              value={String(rows.length)}
              note="All recorded statuses"
              icon={<Award className="size-4" />}
            />
            <MetricCard
              label="Win rate"
              value={winRate === null ? "—" : `${winRate}%`}
              note={`${won.length} won / ${decided} decided`}
              icon={<TrendingUp className="size-4" />}
            />
            <MetricCard
              label="Awarded value"
              value={money(awardedValue)}
              note="Won tenders with recorded value"
              icon={<Award className="size-4" />}
            />
            <MetricCard
              label="Awaiting result"
              value={String(pending.length)}
              note="Not included in win-rate calculation"
              icon={<CircleAlert className="size-4" />}
            />
          </div>

          <section className="glass-panel mt-5 overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 p-4 sm:p-5">
              <div>
                <h2 className="font-semibold">Tender outcome history</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Win rate excludes pending, cancelled and withdrawn outcomes.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(["all", "won", "lost", "pending"] as OutcomeFilter[]).map(
                  (value) => (
                    <Button
                      key={value}
                      size="sm"
                      variant={filter === value ? "default" : "outline"}
                      className="h-8 rounded-lg px-2.5 text-xs capitalize"
                      onClick={() => setFilter(value)}
                    >
                      {value}
                    </Button>
                  ),
                )}
              </div>
            </div>

            {bootstrapping || outcomesQuery.isPending ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                Loading procurement outcomes…
              </div>
            ) : outcomesQuery.error ? (
              <div className="p-10 text-center text-sm text-destructive">
                {(outcomesQuery.error as Error).message}
              </div>
            ) : visible.length === 0 ? (
              <div className="p-10 text-center">
                <Award className="mx-auto size-7 text-muted-foreground" />
                <p className="mt-3 text-sm font-medium">
                  {rows.length === 0
                    ? "No tender outcomes recorded yet"
                    : "No outcomes in this filter"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Record a tender result in its workspace to start building your performance history.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border/50">
                {visible.map((row) => (
                  <article key={row.id} className="p-5 sm:p-6">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant="outline"
                            className="rounded-full capitalize"
                          >
                            {String(row.outcome).replaceAll("_", " ")}
                          </Badge>
                          {row.contract_value !== null ? (
                            <span className="text-xs font-medium text-muted-foreground">
                              {money(Number(row.contract_value))}
                            </span>
                          ) : null}
                        </div>
                        <h3 className="mt-2 text-sm font-semibold">
                          {row.tender?.title ?? "Tender record unavailable"}
                        </h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {[row.tender?.procuring_entity, row.tender?.reference_number]
                            .filter(Boolean)
                            .join(" · ") || "Procuring entity and reference not recorded"}
                        </p>
                        {row.winning_company ? (
                          <p className="mt-2 text-xs text-muted-foreground">
                            Winning company: {row.winning_company}
                          </p>
                        ) : null}
                        {row.reason_for_loss ? (
                          <p className="mt-2 text-sm text-muted-foreground">
                            <span className="font-medium text-foreground">Reason recorded:</span>{" "}
                            {row.reason_for_loss}
                          </p>
                        ) : null}
                        {row.lessons_learned ? (
                          <p className="mt-2 rounded-xl border border-border/60 bg-muted/15 p-3 text-sm leading-6">
                            <span className="font-medium">Lesson learned:</span>{" "}
                            {row.lessons_learned}
                          </p>
                        ) : null}
                      </div>
                      {row.tender ? (
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="shrink-0 rounded-xl"
                        >
                          <Link
                            to="/tenders/$tenderId"
                            params={{ tenderId: row.tender_id }}
                          >
                            Open tender
                          </Link>
                        </Button>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
          <p className="mt-4 text-xs text-muted-foreground">
            These metrics reflect only outcomes entered into JASMIQ. They are not independently verified market statistics, and missing contract values are not estimated.
          </p>
        </>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  note,
  icon,
}: {
  label: string;
  value: string;
  note: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-border/60 bg-background/35 p-4">
      <div className="flex items-center justify-between text-muted-foreground">
        <p className="text-xs font-medium uppercase tracking-wide">{label}</p>
        {icon}
      </div>
      <p className="mt-3 break-words text-2xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </div>
  );
}
