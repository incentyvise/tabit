import type { ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, CircleMinus, XCircle } from "lucide-react";
import { toast } from "sonner";
import { adminRpc, orpc } from "@/lib/orpc";
import { fmtDuration, fmtNumber } from "@/lib/format";
import { BarList, ErrorState, KeyValue, LoadingBlock, PageHeader, Section, Time } from "@/components/common";
import { ConfirmButton } from "@/components/confirm";
import { DataTable } from "@/components/data-table";
import { RefreshButton } from "@/components/refresh";
import { Card } from "@/components/ui/card";

export const Route = createFileRoute("/_admin/system")({
  component: SystemPage,
});

function Health({ name, ok, detail }: { name: string; ok: boolean | null; detail: ReactNode }) {
  const Icon = ok === null ? CircleMinus : ok ? CircleCheck : XCircle;
  const tone = ok === null ? "text-muted-foreground" : ok ? "text-positive-text" : "text-danger-text";
  return (
    <Card className="flex min-w-0 items-start gap-3 px-4 py-3.5">
      <Icon className={`mt-0.5 size-5 shrink-0 ${tone}`} aria-label={ok === null ? "Off" : ok ? "Working" : "Not working"} />
      <div className="min-w-0">
        <div className="font-display text-lg font-semibold leading-6">{name}</div>
        <div className="break-words text-[13px] text-muted-foreground">{detail}</div>
      </div>
    </Card>
  );
}

function SystemPage() {
  const query = useQuery({ ...orpc.system.queryOptions(), refetchInterval: 15_000 });
  const header = (
    <PageHeader
      title="System"
      description="Updates every 15 seconds."
      actions={<RefreshButton query={query} />}
    />
  );
  if (query.isError && !query.data) {
    return (
      <>
        {header}
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      </>
    );
  }
  if (!query.data) {
    return (
      <>
        {header}
        <LoadingBlock />
      </>
    );
  }
  const { api, config, database: db, queue, background } = query.data;
  const stopped = background.workers.filter((w) => !w.running);
  const failedJobs = background.jobs.filter((j) => j.lastError);

  return (
    <>
      {header}
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Health name="API" ok detail={`Up for ${fmtDuration(api.uptimeSeconds)}`} />
          <Health name="Database" ok={db.ok} detail={db.ok ? `Answers in ${db.dbLatencyMs} ms` : db.error} />
          <Health
            name="Job queues"
            ok={queue.ok}
            detail={
              queue.ok ? (
                <Link to="/queue" className="hover:underline">
                  Answer in {queue.latencyMs} ms
                </Link>
              ) : (
                ("error" in queue && queue.error) || "They don’t answer"
              )
            }
          />
          <Health
            name="Background work"
            ok={background.mode === "off" ? null : background.ok}
            detail={
              background.mode === "off"
                ? "Off on this server"
                : stopped.length || failedJobs.length
                  ? [...stopped.map((w) => `${w.name} stopped`), ...failedJobs.map((j) => `${j.name} failed`)].join(", ")
                  : background.mode === "queues"
                    ? "Queues only, no scheduled jobs"
                    : "Queues and scheduled jobs"
            }
          />
        </div>

        <Section
          title="Scheduled jobs"
          description={background.mode === "all" ? "Each also runs on its own." : undefined}
          flush={background.jobs.length > 0}
        >
          {background.jobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">They don’t run on this server.</p>
          ) : (
            <DataTable
              rows={background.jobs}
              rowKey={(j) => j.name}
              columns={[
                { key: "name", header: "Job", cell: (j) => <span className="font-medium">{j.name}</span> },
                {
                  key: "schedule",
                  header: "Schedule",
                  cell: (j) => <span className="font-mono text-xs text-muted-foreground">{j.schedule}</span>,
                },
                {
                  key: "last",
                  header: "Last run",
                  cell: (j) => (j.lastRunAt ? <Time value={j.lastRunAt} /> : "Not since the last restart"),
                },
                {
                  key: "result",
                  header: "Result",
                  cell: (j) =>
                    j.lastError ? (
                      <span className="block max-w-md break-words text-danger-text">{j.lastError}</span>
                    ) : j.lastOkAt ? (
                      <span className="text-positive-text">Worked</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    ),
                },
                {
                  key: "run",
                  header: <span className="sr-only">Actions</span>,
                  align: "right",
                  cell: (j) => (
                    <ConfirmButton
                      variant="ghost"
                      size="sm"
                      title={`Run ${j.name} now?`}
                      description="It does the same as on its schedule, for everyone. It won’t start twice."
                      confirmLabel="Run now"
                      onConfirm={async () => {
                        try {
                          const { result } = await adminRpc.runJob({ name: j.name });
                          toast.success(result === "busy" ? "It was already running" : "It ran");
                        } finally {
                          await query.refetch();
                        }
                      }}
                    >
                      Run now
                    </ConfirmButton>
                  ),
                },
              ]}
            />
          )}
        </Section>

        <div className="grid items-start gap-4 lg:grid-cols-3">
          <Section title="Set up">
            <ul className="space-y-2.5 text-sm">
              {config.map((c) => (
                <li key={c.name} className="flex items-center gap-2">
                  {c.ok ? (
                    <CircleCheck className="size-4 text-positive-text" />
                  ) : (
                    <CircleMinus className="size-4 text-muted-foreground" />
                  )}
                  {c.name}
                  {!c.ok && <span className="text-muted-foreground">not set up</span>}
                </li>
              ))}
            </ul>
          </Section>
          <Section title="API">
            <KeyValue
              items={[
                ["Environment", api.env],
                ["Started", <Time key="s" value={api.startedAt} exact="datetime" />],
                ["Node", api.nodeVersion],
                ["Memory", `${fmtNumber(api.rssMb)} MB, ${fmtNumber(api.heapUsedMb)} MB of it in use`],
              ]}
            />
          </Section>
          {db.ok && (
            <Section title="Database">
              <KeyValue
                items={[
                  ["Size", db.databaseSize],
                  ["Connections", `${db.connections} of ${db.maxConnections}`],
                  ["Read from memory", db.cacheHitRate == null ? "—" : `${(db.cacheHitRate * 100).toFixed(1)}%`],
                  ["Version", db.version.split(" ").slice(0, 2).join(" ")],
                  [
                    "Last migration",
                    db.migrations[0] ? (
                      <Time key="m" value={db.migrations[0].createdAt} exact="datetime" />
                    ) : (
                      "None"
                    ),
                  ],
                ]}
              />
            </Section>
          )}
        </div>

        {db.ok && (
          <Section title="Biggest tables" description="Size on disk, and roughly how many rows">
            <BarList
              items={db.tables.slice(0, 12).map((t) => ({
                name: <span className="font-mono text-xs">{t.table}</span>,
                key: t.table,
                value: t.bytes,
                label: t.size,
                hint: `${fmtNumber(t.rows)} rows`,
              }))}
            />
          </Section>
        )}
      </div>
    </>
  );
}
