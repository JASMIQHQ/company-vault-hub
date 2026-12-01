import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock3,
  FileStack,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrganization } from "@/hooks/use-active-organization";
import { useSession } from "@/hooks/use-vault";

export const Route = createFileRoute("/_authenticated/deadlines")({
  head: () => ({
    meta: [
      { title: "Deadlines | JASMIQ Procurement AI" },
      {
        name: "description",
        content:
          "Track tender closing dates and procurement task deadlines across your active workspace.",
      },
    ],
  }),
  component: DeadlineCommandPage,
});

type Filter = "all" | "overdue" | "today" | "week" | "later";

type DeadlineItem = {
  id: string;
  kind: "tender" | "task";
  title: string;
  dueAt: string;
  tenderId: string | null;
  status: string;
  priority: string | null;
};

function dateLabel(value: string) {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(dateOnly ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return "Invalid date";
  return new Intl.DateTimeFormat("en-NG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(dateOnly ? {} : { hour: "numeric", minute: "2-digit" }),
  }).format(date);
}

function classify(value: string, now: number) {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const due = new Date(dateOnly ? `${value}T00:00:00` : value).getTime();
  if (!Number.isFinite(due)) return "later";
  const startToday = new Date();
  startToday.setHours(0, 0, 0, 0);
  const startTomorrow = new Date(startToday);
  startTomorrow.setDate(startTomorrow.getDate() + 1);
  if (due < startToday.getTime() || (!dateOnly && due < now)) return "overdue";
  if (due < startTomorrow.getTime()) return "today";
  if (due <= now + 7 * 24 * 60 * 60 * 1000) return "week";
  return "later";
}

function DeadlineCommandPage() {
  const { session, isLoading: sessionLoading } = useSession();
  const org = useActiveOrganization(session, sessionLoading);
  const [filter, setFilter] = useState<Filter>("all");
  const organizationId = org.activeOrgId;

  const deadlinesQuery = useQuery({
    queryKey: ["deadline-command", organizationId],
    enabled: Boolean(session) && Boolean(organizationId),
    queryFn: async (): Promise<DeadlineItem[]> => {
      const [tasksResult, tendersResult] = await Promise.all([
        supabase
          .from("procurement_tasks")
          .select("id, tender_id, task, due_date, status, priority")
          .eq("organization_id", organizationId!)
          .not("due_date", "is", null),
        supabase
          .from("tenders")
          .select("id, title, submission_deadline, status")
          .eq("organization_id", organizationId!)
          .not("submission_deadline", "is", null),
      ]);
      if (tasksResult.error) throw tasksResult.error;
      if (tendersResult.error) throw tendersResult.error;

      const tasks: DeadlineItem[] = (tasksResult.data ?? [])
        .filter((task) =>
          !["completed", "done", "cancelled"].includes((task.status ?? "").toLowerCase()),
        )
        .map((task) => ({
          id: task.id,
          kind: "task",
          title: task.task?.trim() || "Untitled procurement task",
          dueAt: task.due_date!,
          tenderId: task.tender_id,
          status: task.status ?? "pending",
          priority: task.priority,
        }));

      const tenders: DeadlineItem[] = (tendersResult.data ?? [])
        .filter((tender) =>
          !["cancelled", "archived"].includes(String(tender.status ?? "").toLowerCase()),
        )
        .map((tender) => ({
          id: tender.id,
          kind: "tender",
          title: tender.title,
          dueAt: tender.submission_deadline!,
          tenderId: tender.id,
          status: String(tender.status ?? "active"),
          priority: null,
        }));

      return [...tasks, ...tenders].sort(
        (a, b) =>
          new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime(),
      );
    },
  });

  const now = Date.now();
  const items = deadlinesQuery.data ?? [];
  const counts = items.reduce(
    (result, item) => {
      const bucket = classify(item.dueAt, now);
      result[bucket as keyof typeof result] += 1;
      return result;
    },
    { overdue: 0, today: 0, week: 0, later: 0 },
  );
  const visible = items.filter((item) => filter === "all" || classify(item.dueAt, now) === filter);

  const bootstrapping = org.bootstrapping;
  const orgMissing =
    !bootstrapping && !org.error && Boolean(session) && !organizationId;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-primary">
            <CalendarClock className="size-5" />
            <span className="text-xs font-semibold uppercase tracking-[0.16em]">
              Execution control
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            Deadline Command
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
            One live view of tender closing dates and assigned procurement task deadlines
            for this workspace.
          </p>
        </div>
        <Button
          variant="outline"
          className="rounded-xl"
          onClick={() => void deadlinesQuery.refetch()}
          disabled={deadlinesQuery.isFetching}
        >
          <RefreshCw className={`mr-2 size-4 ${deadlinesQuery.isFetching ? "animate-spin" : ""}`} />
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
        <div className="glass-panel mt-6 p-8 text-sm text-destructive">{org.error.message}</div>
      ) : (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              label="Overdue"
              value={counts.overdue}
              tone="danger"
              icon={<AlertTriangle className="size-4" />}
            />
            <SummaryCard
              label="Due today"
              value={counts.today}
              tone="warning"
              icon={<Clock3 className="size-4" />}
            />
            <SummaryCard
              label="Next 7 days"
              value={counts.week}
              tone="info"
              icon={<CalendarClock className="size-4" />}
            />
            <SummaryCard
              label="Later"
              value={counts.later}
              tone="neutral"
              icon={<CheckCircle2 className="size-4" />}
            />
          </div>

          <section className="glass-panel mt-5 overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 p-4 sm:p-5">
              <div>
                <h2 className="font-semibold">Upcoming commitments</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Sorted by earliest due date. Completed and cancelled tasks are excluded.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(["all", "overdue", "today", "week", "later"] as Filter[]).map(
                  (value) => (
                    <Button
                      key={value}
                      size="sm"
                      variant={filter === value ? "default" : "outline"}
                      className="h-8 rounded-lg px-2.5 text-xs capitalize"
                      onClick={() => setFilter(value)}
                    >
                      {value === "week" ? "Next 7 days" : value}
                    </Button>
                  ),
                )}
              </div>
            </div>

            {bootstrapping || deadlinesQuery.isPending ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                Loading workspace deadlines…
              </div>
            ) : deadlinesQuery.error ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-destructive">
                  Deadlines could not be loaded.
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {(deadlinesQuery.error as Error).message}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4 rounded-xl"
                  onClick={() => void deadlinesQuery.refetch()}
                >
                  Try again
                </Button>
              </div>
            ) : visible.length === 0 ? (
              <div className="p-10 text-center">
                <CheckCircle2 className="mx-auto size-7 text-success" />
                <p className="mt-3 text-sm font-medium">
                  {items.length === 0
                    ? "No recorded deadlines yet"
                    : "Nothing in this time range"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {items.length === 0
                    ? "Add a submission deadline to a tender or a due date to a procurement task to see it here."
                    : "Choose another filter to review your other commitments."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border/50">
                {visible.map((item) => {
                  const bucket = classify(item.dueAt, now);
                  return (
                    <article
                      key={`${item.kind}-${item.id}`}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="mt-0.5 rounded-xl border border-border/60 bg-muted/20 p-2">
                          {item.kind === "tender" ? (
                            <FileStack className="size-4 text-primary" />
                          ) : (
                            <CheckCircle2 className="size-4 text-muted-foreground" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline" className="rounded-full">
                              {item.kind === "tender"
                                ? "Tender closing"
                                : "Task due"}
                            </Badge>
                            <Badge
                              variant="outline"
                              className={`rounded-full ${bucket === "overdue" ? "border-destructive/30 text-destructive" : bucket === "today" ? "border-warning/30 text-warning" : "text-muted-foreground"}`}
                            >
                              {bucket === "week" ? "Next 7 days" : bucket}
                            </Badge>
                            {item.priority ? (
                              <span className="text-xs text-muted-foreground">
                                Priority: {item.priority}
                              </span>
                            ) : null}
                          </div>
                          <h3 className="mt-2 truncate text-sm font-semibold">
                            {item.title}
                          </h3>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {dateLabel(item.dueAt)}
                          </p>
                        </div>
                      </div>
                      {item.tenderId ? (
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="shrink-0 rounded-xl"
                        >
                          <Link
                            to="/tenders/$tenderId"
                            params={{ tenderId: item.tenderId }}
                          >
                            Open tender
                          </Link>
                        </Button>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
          <p className="mt-4 text-xs text-muted-foreground">
            This view reads existing tender and task records. It does not send
            email or create reminder notifications; automated reminders will be
            added only after the notification delivery and scheduling controls
            are verified.
          </p>
        </>
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  tone,
  icon,
}: {
  label: string;
  value: number;
  tone: "danger" | "warning" | "info" | "neutral";
  icon: ReactNode;
}) {
  const styles = {
    danger: "border-destructive/25 bg-destructive/5 text-destructive",
    warning: "border-warning/25 bg-warning-soft/30 text-warning",
    info: "border-info/25 bg-info-soft/30 text-info",
    neutral: "border-border/60 bg-muted/20 text-muted-foreground",
  };
  return (
    <div className={`rounded-2xl border p-4 ${styles[tone]}`}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wide">{label}</p>
        {icon}
      </div>
      <p className="mt-3 text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}
