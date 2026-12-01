import { useMemo, useState, type FormEvent } from "react";
import { CalendarClock, CheckCircle2, ClipboardList, Loader2, Plus, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  nextProcurementTaskStatuses,
  useCreateTenderTask,
  useTenderTaskAssignees,
  useTenderTasks,
  useUpdateTenderTaskStatus,
  type ProcurementTaskPriority,
  type ProcurementTaskStatus,
} from "@/hooks/use-procurement-tasks";

function displayDate(value: string | null) {
  if (!value) return "No deadline";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Invalid date"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

function statusLabel(status: string | null) {
  return (status ?? "pending").replaceAll("_", " ");
}

export function TenderTaskPanel({
  organizationId,
  tenderId,
}: {
  organizationId: string;
  tenderId: string;
}) {
  const tasksQuery = useTenderTasks(organizationId, tenderId);
  const assigneesQuery = useTenderTaskAssignees(tenderId);
  const createTask = useCreateTenderTask(organizationId, tenderId);
  const updateStatus = useUpdateTenderTaskStatus(organizationId, tenderId);
  const [task, setTask] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<ProcurementTaskPriority>("normal");
  const [assignedTo, setAssignedTo] = useState("");

  const assigneeNames = useMemo(
    () =>
      new Map(
        (assigneesQuery.data ?? []).map((item) => [
          item.profile_id,
          item.display_name ?? "Team member",
        ]),
      ),
    [assigneesQuery.data],
  );

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!task.trim()) {
      toast.error("Enter a task before saving.");
      return;
    }
    try {
      await createTask.mutateAsync({
        task: task.trim(),
        dueDate: dueDate ? new Date(dueDate).toISOString() : null,
        priority,
        assignedTo: assignedTo || null,
      });
      setTask("");
      setDueDate("");
      setPriority("normal");
      setAssignedTo("");
      toast.success("Tender task created.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create tender task.");
    }
  };

  const changeStatus = async (id: string, status: ProcurementTaskStatus) => {
    try {
      await updateStatus.mutateAsync({ id, status });
      toast.success("Task status updated.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update task status.");
    }
  };

  const tasks = tasksQuery.data ?? [];
  const openTaskCount = tasks.filter(
    (item) => item.status !== "completed" && item.status !== "cancelled",
  ).length;

  return (
    <section className="glass-panel mt-5 overflow-hidden rounded-2xl">
      <div className="flex flex-col gap-2 border-b border-border/50 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardList className="size-5 text-primary" />
            <h2 className="text-lg font-semibold">Tender action tracker</h2>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Assign owners, set deadlines and track the work required to complete this bid.
          </p>
        </div>
        <Badge variant="outline" className="w-fit rounded-full">
          {openTaskCount}{" "}
          open
        </Badge>
      </div>

      <form
        onSubmit={submit}
        className="grid gap-3 border-b border-border/50 bg-muted/10 p-5 sm:p-6"
      >
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_180px_180px]">
          <Input
            value={task}
            onChange={(event) => setTask(event.target.value)}
            placeholder="e.g. Obtain bank reference letter"
            aria-label="Task description"
            maxLength={1000}
          />
          <select
            className="h-10 rounded-xl border border-input bg-background px-3 text-sm"
            value={priority}
            onChange={(event) => setPriority(event.target.value as ProcurementTaskPriority)}
            aria-label="Task priority"
          >
            <option value="low">Low priority</option>
            <option value="normal">Normal priority</option>
            <option value="high">High priority</option>
            <option value="urgent">Urgent priority</option>
          </select>
          <select
            className="h-10 rounded-xl border border-input bg-background px-3 text-sm"
            value={assignedTo}
            onChange={(event) => setAssignedTo(event.target.value)}
            aria-label="Assign task to"
            disabled={assigneesQuery.isPending || Boolean(assigneesQuery.error)}
          >
            <option value="">Unassigned</option>
            {(assigneesQuery.data ?? []).map((member) => (
              <option key={member.profile_id} value={member.profile_id}>
                {member.display_name ?? "Team member"}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <CalendarClock className="size-4" />
            Deadline
            <input
              type="datetime-local"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              className="h-9 rounded-lg border border-input bg-background px-2 text-sm text-foreground"
            />
          </label>
          <Button type="submit" size="sm" className="rounded-xl" disabled={createTask.isPending}>
            {createTask.isPending ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Plus className="mr-2 size-4" />
            )}
            Add task
          </Button>
        </div>
        {assigneesQuery.error ? (
          <p className="text-xs text-warning">
            Team members could not be loaded. You can still create an unassigned task.
          </p>
        ) : null}
      </form>

      {tasksQuery.isPending ? (
        <div className="p-6 text-sm text-muted-foreground">Loading tender tasks…</div>
      ) : tasksQuery.error ? (
        <div className="p-6 text-sm text-destructive">{(tasksQuery.error as Error).message}</div>
      ) : tasks.length === 0 ? (
        <div className="p-8 text-center">
          <ClipboardList className="mx-auto size-7 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium">No tasks have been added yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Add the first action to start coordinating this tender.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border/50">
          {tasks.map((item) => {
            const next = nextProcurementTaskStatuses(item.status);
            const overdue =
              item.due_date &&
              new Date(item.due_date).getTime() < Date.now() &&
              item.status !== "completed" &&
              item.status !== "cancelled";
            return (
              <article
                key={item.id}
                className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="rounded-full capitalize">
                      {statusLabel(item.status)}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={`rounded-full capitalize ${item.priority === "urgent" ? "border-destructive/30 text-destructive" : item.priority === "high" ? "border-warning/30 text-warning" : ""}`}
                    >
                      {item.priority ?? "normal"}
                    </Badge>
                    {overdue ? (
                      <Badge variant="destructive" className="rounded-full">
                        Overdue
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-2 text-sm font-medium">{item.task}</p>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="size-3.5" />
                      {displayDate(item.due_date)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <UserRound className="size-3.5" />
                      {item.assigned_to
                        ? (assigneeNames.get(item.assigned_to) ?? "Assigned team member")
                        : "Unassigned"}
                    </span>
                    {item.status === "completed" ? (
                      <span className="inline-flex items-center gap-1 text-success">
                        <CheckCircle2 className="size-3.5" />
                        Completed {displayDate(item.completed_at)}
                      </span>
                    ) : null}
                  </div>
                </div>
                {next.length > 0 ? (
                  <select
                    aria-label={`Update status for ${item.task ?? "task"}`}
                    className="h-9 w-full rounded-xl border border-input bg-background px-3 text-xs sm:w-44"
                    value=""
                    disabled={updateStatus.isPending && updateStatus.variables?.id === item.id}
                    onChange={(event) => {
                      const value = event.target.value as ProcurementTaskStatus;
                      if (value) void changeStatus(item.id, value);
                    }}
                  >
                    <option value="" disabled>
                      Update status
                    </option>
                    {next.map((value) => (
                      <option key={value} value={value}>
                        {value.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Badge variant="outline" className="w-fit rounded-full">
                    Closed
                  </Badge>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
