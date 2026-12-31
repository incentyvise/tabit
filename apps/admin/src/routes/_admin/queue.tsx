import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pause, Play, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { adminRpc, orpc, type AdminData, type Rows } from "@/lib/orpc";
import { fmtNumber, plural } from "@/lib/format";
import { sentence } from "@/lib/labels";
import { listSearch, oneOf, pageInput, patchSearch, validate } from "@/lib/list-search";
import { ErrorState, JsonView, KeyValue, LoadingBlock, PageHeader, Pill, Section, Time } from "@/components/common";
import { ConfirmButton } from "@/components/confirm";
import { ListTable, type Column } from "@/components/data-table";
import { Segmented } from "@/components/filters";
import { TabLink } from "@/components/ledger";
import { PersonLink } from "@/components/person";
import { RefreshButton } from "@/components/refresh";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const QUEUES = ["notifications", "webhook-fanout", "webhook-delivery"] as const;
const STATES = ["failed", "waiting", "active", "delayed", "completed"] as const;
type Queue = (typeof QUEUES)[number];

const ABOUT: Record<Queue, [string, string]> = {
  notifications: ["Notifications", "Push and in-app messages to people"],
  "webhook-fanout": ["Webhook events", "Decides which apps hear about a change"],
  "webhook-delivery": ["Webhook deliveries", "Calls the connected apps"],
};
const STATE_LABELS: Record<(typeof STATES)[number], string> = {
  failed: "Failed",
  waiting: "Waiting",
  active: "Running",
  delayed: "Retrying later",
  completed: "Done",
};

const { q: _q, dir: _dir, ...paging } = listSearch;
const schema = z.object({ ...paging, queue: oneOf(QUEUES), state: oneOf(STATES) });
type Search = z.output<typeof schema>;
type Job = Rows<AdminData["queue"]["jobs"]>;

export const Route = createFileRoute("/_admin/queue")({
  validateSearch: validate(schema),
  component: QueuePage,
});

function QueuePage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const set = (patch: Partial<Search>) => void navigate({ search: (prev) => patchSearch(prev, patch), replace: true });
  const queue = search.queue ?? "notifications";
  const state = search.state ?? "failed";
  const overview = useQuery({ ...orpc.queue.overview.queryOptions(), refetchInterval: 10_000 });
  const jobs = useQuery({
    ...orpc.queue.jobs.queryOptions({ input: { queue, state, ...pageInput(search) } }),
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  });
  const [shown, setShown] = useState<Job | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: orpc.queue.key() });

  const act = async (job: Job, action: "retry" | "promote" | "remove", done: string) => {
    await adminRpc.queue.act({ queue, jobId: job.id, action });
    toast.success(done);
    setShown(null);
    await refresh();
  };
  const quick = (job: Job, action: "retry" | "promote", done: string) =>
    act(job, action, done).catch((err: unknown) => toast.error(err instanceof Error ? err.message : String(err)));

  const header = (
    <PageHeader
      title="Jobs"
      description="Work that runs in the background. Updates every 10 seconds."
      actions={<RefreshButton query={{ ...overview, refetch: refresh }} />}
    />
  );
  const problem = overview.error ?? (overview.data?.error ? new Error(overview.data.error) : null);
  if (problem) {
    return (
      <>
        {header}
        <ErrorState error={problem} onRetry={() => void refresh()} />
      </>
    );
  }
  if (!overview.data) {
    return (
      <>
        {header}
        <LoadingBlock />
      </>
    );
  }
  const names = jobs.data?.names ?? {};
  const current = overview.data.queues.find((q) => q.name === queue);

  const columns: Column<Job>[] = [
    {
      key: "job",
      header: "Job",
      cell: (j) => (
        <button type="button" className="row-link text-left font-medium" onClick={() => setShown(j)}>
          {j.type ? sentence(j.type) : ABOUT[queue][0]}
        </button>
      ),
    },
    {
      key: "for",
      header: "For",
      cell: (j) =>
        j.userId ? (
          <PersonLink
            id={names[j.userId] ? j.userId : null}
            name={names[j.userId] ?? "Deleted account"}
            className={names[j.userId] ? undefined : "text-muted-foreground"}
          />
        ) : j.tabId && names[j.tabId] ? (
          <TabLink id={j.tabId} name={names[j.tabId]!} />
        ) : (
          "—"
        ),
    },
    ...(state === "failed" || state === "delayed"
      ? [
          {
            key: "error",
            header: "Last error",
            cell: (j: Job) => <span className="line-clamp-2 max-w-sm text-danger-text">{j.failedReason ?? "—"}</span>,
          },
        ]
      : []),
    { key: "tries", header: "Tries", align: "right", cell: (j) => `${j.attemptsMade} of ${j.maxAttempts}` },
    {
      key: "when",
      header: state === "delayed" ? "Next try" : state === "failed" || state === "completed" ? "Finished" : "Added",
      cell: (j) => (
        <Time
          value={state === "delayed" ? j.runsAt : (j.finishedAt ?? j.createdAt)}
          className="text-muted-foreground"
        />
      ),
    },
    ...(state === "failed" || state === "delayed"
      ? [
          {
            key: "act",
            header: <span className="sr-only">Actions</span>,
            align: "right" as const,
            cell: (j: Job) => (
              <Button
                variant="ghost"
                size="sm"
                className="relative z-10"
                onClick={() =>
                  void (state === "failed" ? quick(j, "retry", "Back in the queue") : quick(j, "promote", "Running now"))
                }
              >
                {state === "failed" ? "Retry" : "Run now"}
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      {header}
      <div className="mb-4 grid gap-3 md:grid-cols-3" role="group" aria-label="Queue">
        {overview.data.queues.map((q) => (
          <button
            key={q.name}
            type="button"
            aria-pressed={q.name === queue}
            onClick={() => set({ queue: q.name === "notifications" ? undefined : q.name })}
            className="rounded-2xl text-left focus-visible:outline-2 focus-visible:outline-link"
          >
            <Card className={cn("h-full px-4 py-3.5", q.name === queue && "bg-quiet")}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-lg font-semibold">{ABOUT[q.name][0]}</span>
                {q.isPaused && <Pill tone="warning">Paused</Pill>}
              </div>
              <p className="text-[13px] text-muted-foreground">{ABOUT[q.name][1]}</p>
              <p className="mt-2 text-sm tabular-nums">
                {q.counts.failed > 0 ? (
                  <span className="text-danger-text">{fmtNumber(q.counts.failed)} failed</span>
                ) : (
                  "None failed"
                )}
                <span className="text-muted-foreground">, {fmtNumber(q.counts.waiting + q.counts.delayed)} to do</span>
              </p>
            </Card>
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="State"
          value={state}
          options={STATES.map((s) => ({
            value: s,
            label: (
              <>
                {STATE_LABELS[s]} <span className="tabular-nums opacity-70">{fmtNumber(current?.counts[s] ?? 0)}</span>
              </>
            ),
          }))}
          onChange={(s) => set({ state: s === "failed" ? undefined : s })}
        />
        <div className="flex gap-2">
          {state === "failed" && !!current?.counts.failed && (
            <ConfirmButton
              variant="quiet"
              title={`Retry ${plural(current.counts.failed, "failed job")}?`}
              description={
                queue === "notifications"
                  ? "People get these notifications now, even the old ones."
                  : "They go back in the queue and run again."
              }
              confirmLabel="Retry all"
              onConfirm={async () => {
                const { count } = await adminRpc.queue.retryFailed({ queue });
                toast.success(`${plural(count, "job")} back in the queue`);
                await refresh();
              }}
            >
              <RotateCcw /> Retry all
            </ConfirmButton>
          )}
          {current && (
            <ConfirmButton
              variant="quiet"
              title={current.isPaused ? "Resume this queue?" : "Pause this queue?"}
              description={
                current.isPaused
                  ? `${plural(current.counts.waiting, "waiting job")} will run.`
                  : "New jobs wait until someone resumes it. Nothing is lost."
              }
              confirmLabel={current.isPaused ? "Resume" : "Pause"}
              onConfirm={async () => {
                await adminRpc.queue.setPaused({ queue, paused: !current.isPaused });
                toast.success(current.isPaused ? "Resumed" : "Paused");
                await refresh();
              }}
            >
              {current.isPaused ? <Play /> : <Pause />} {current.isPaused ? "Resume" : "Pause"}
            </ConfirmButton>
          )}
        </div>
      </div>

      <Section flush>
        <ListTable
          query={jobs}
          state={search}
          onChange={(patch) => set(patch as Partial<Search>)}
          rowKey={(j) => j.id}
          empty={state === "failed" ? "No failed jobs." : "No jobs in this state."}
          columns={columns}
        />
      </Section>

      <Dialog open={!!shown} onOpenChange={(o) => !o && setShown(null)}>
        {shown && (
          <DialogContent className="max-h-[90vh] max-w-[min(44rem,95vw)] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{shown.type ? sentence(shown.type) : ABOUT[queue][0]}</DialogTitle>
              <DialogDescription>
                {STATE_LABELS[state]}, tried {shown.attemptsMade} of {shown.maxAttempts} times
              </DialogDescription>
            </DialogHeader>
            <KeyValue
              items={[
                ["Job id", shown.id],
                ["Added", <Time key="a" value={shown.createdAt} exact="datetime" />],
                ...(shown.finishedAt
                  ? ([["Finished", <Time key="f" value={shown.finishedAt} exact="datetime" />]] as Array<
                      [string, React.ReactNode]
                    >)
                  : []),
              ]}
            />
            {(shown.stack ?? shown.failedReason) && (
              <pre className="max-h-52 min-w-0 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-danger-panel p-3 font-mono text-xs text-danger-text">
                {shown.stack ?? shown.failedReason}
              </pre>
            )}
            <div className="min-w-0">
              <JsonView value={shown.data} />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              {state !== "active" && (
                <ConfirmButton
                  variant="ghost"
                  title="Remove this job?"
                  description="It is gone for good and never runs."
                  confirmLabel="Remove"
                  destructive
                  onConfirm={() => act(shown, "remove", "Removed")}
                >
                  Remove
                </ConfirmButton>
              )}
              {state === "failed" && <Button onClick={() => void quick(shown, "retry", "Back in the queue")}>Retry</Button>}
              {state === "delayed" && <Button onClick={() => void quick(shown, "promote", "Running now")}>Run now</Button>}
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
