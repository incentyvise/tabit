import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { orpc } from "@/lib/orpc";
import { fmtCompact, fmtMs, fmtNumber, fmtPercent } from "@/lib/format";
import { listSearch, number, oneOf, pageInput, patchSearch, text, validate } from "@/lib/list-search";
import { DailyBars, Legend, type Series } from "@/components/charts";
import { ErrorState, LoadingBlock, PageHeader, Section, Stat, StatGrid, StatusPill, Time } from "@/components/common";
import { DataTable, ListTable } from "@/components/data-table";
import { Filters, RANGES, Segmented, SelectFilter } from "@/components/filters";
import { PersonLink } from "@/components/person";
import { ScopeFilters } from "@/components/scope";

const { q: _q, dir: _dir, ...paging } = listSearch;
const schema = z.object({
  ...paging,
  days: number,
  outcome: oneOf(["success", "failed", "low_confidence", "parse_error", "error"]),
  userId: text,
});
type Search = z.output<typeof schema>;

export const Route = createFileRoute("/_admin/ai")({
  validateSearch: validate(schema),
  component: AiPage,
});

const SERIES: Series[] = [
  { key: "success", label: "Worked", color: "var(--primary)" },
  { key: "failed", label: "Didn’t", color: "var(--warning)" },
];

function AiPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (patch: Partial<Search>) => void navigate({ search: (prev) => patchSearch(prev, patch), replace: true });
  const days = RANGES.some((r) => r.value === search.days) ? search.days! : 30;
  const { outcome, userId } = search;
  const stats = useQuery({ ...orpc.ai.stats.queryOptions({ input: { days } }), placeholderData: keepPreviousData });
  const calls = useQuery({
    ...orpc.ai.calls.queryOptions({ input: { days, outcome, userId, ...pageInput(search) } }),
    placeholderData: keepPreviousData,
  });
  const t = stats.data?.totals;

  return (
    <>
      <PageHeader
        title="AI usage"
        description="How well typed and spoken expenses are understood. What people said isn’t stored."
        actions={
          <Segmented
            label="Period"
            value={days}
            options={RANGES}
            onChange={(d) => set({ days: d === 30 ? undefined : d })}
          />
        }
      />
      {stats.isError && !stats.data ? (
        <ErrorState error={stats.error} onRetry={() => void stats.refetch()} />
      ) : !stats.data || !t ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-4">
          <StatGrid>
            <Stat
              label="Calls"
              value={fmtNumber(t.calls)}
              compare={{ value: t.calls, previous: stats.data.previousCalls }}
            />
            <Stat label="Worked" value={fmtPercent(t.success, t.calls)} hint={`${fmtNumber(t.success)} calls`} />
            <Stat label="People" value={fmtNumber(t.users)} />
            <Stat label="Usual wait" value={fmtMs(t.p50LatencyMs)} hint={`1 in 20 take over ${fmtMs(t.p95LatencyMs)}`} />
            <Stat
              label="Tokens"
              value={fmtCompact(t.inputTokens + t.outputTokens)}
              hint={`${fmtCompact(t.inputTokens)} in, ${fmtCompact(t.outputTokens)} out`}
            />
            <Stat
              label="Average confidence"
              value={t.avgConfidence == null ? "—" : `${Math.round(t.avgConfidence * 100)}%`}
            />
          </StatGrid>
          <Section title="Calls per day" actions={<Legend series={SERIES} />}>
            <DailyBars data={stats.data.daily} series={SERIES} label="AI calls per day, by whether they worked" />
          </Section>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Section title="Models" flush>
              <DataTable
                rows={stats.data.models}
                rowKey={(m) => m.model}
                empty="No calls in this period."
                columns={[
                  { key: "model", header: "Model", cell: (m) => <span className="whitespace-nowrap font-medium">{m.model}</span> },
                  { key: "calls", header: "Calls", align: "right", cell: (m) => fmtNumber(m.calls) },
                  { key: "ok", header: "Worked", align: "right", cell: (m) => fmtPercent(m.success, m.calls) },
                  { key: "ms", header: "Average wait", align: "right", cell: (m) => fmtMs(m.avgLatencyMs) },
                ]}
              />
            </Section>
            <Section title="Who uses it most" flush>
              <DataTable
                rows={stats.data.topUsers}
                rowKey={(u) => u.userId}
                empty="No calls in this period."
                columns={[
                  { key: "user", header: "User", cell: (u) => <PersonLink id={u.userId} name={u.name} /> },
                  { key: "calls", header: "Calls", align: "right", cell: (u) => fmtNumber(u.calls) },
                  { key: "ok", header: "Worked", align: "right", cell: (u) => fmtPercent(u.success, u.calls) },
                ]}
              />
            </Section>
          </div>
          <div>
            <Filters onReset={outcome || userId ? () => set({ outcome: undefined, userId: undefined }) : undefined}>
              <h2 className="mr-2 font-display text-lg font-semibold">Calls</h2>
              <SelectFilter
                label="Result"
                any="Any result"
                value={outcome}
                options={[
                  { value: "success", label: "Worked" },
                  { value: "failed", label: "Anything that didn’t" },
                  { value: "low_confidence", label: "Unsure" },
                  { value: "parse_error", label: "Unreadable answer" },
                  { value: "error", label: "Error" },
                ]}
                onChange={(v) => set({ outcome: v })}
              />
              <ScopeFilters userId={userId} onChange={set} />
            </Filters>
            <Section flush>
              <ListTable
                query={calls}
                state={search}
                onChange={(patch) => set(patch as Partial<Search>)}
                rowKey={(c) => c.id}
                empty="No calls match."
                columns={[
                  {
                    key: "outcome",
                    header: "Result",
                    cell: (c) => (
                      <div className="space-y-0.5">
                        <StatusPill code={c.outcome} />
                        {c.errorMessage && (
                          <div className="max-w-xs break-words text-xs text-muted-foreground">{c.errorMessage}</div>
                        )}
                      </div>
                    ),
                  },
                  { key: "user", header: "User", cell: (c) => <PersonLink id={c.userId} name={c.userName} /> },
                  { key: "model", header: "Model", cell: (c) => <span className="whitespace-nowrap text-muted-foreground">{c.model}</span> },
                  {
                    key: "confidence",
                    header: "Confidence",
                    align: "right",
                    cell: (c) => (c.confidence == null ? "—" : `${Math.round(c.confidence * 100)}%`),
                  },
                  { key: "took", header: "Took", align: "right", cell: (c) => fmtMs(c.latencyMs) },
                  {
                    key: "expense",
                    header: "Made",
                    cell: (c) =>
                      c.expenseId ? (
                        <Link
                          to="/expenses/$expenseId"
                          params={{ expenseId: c.expenseId }}
                          className="text-link hover:underline"
                        >
                          Expense
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">Nothing</span>
                      ),
                  },
                  { key: "at", header: "When", cell: (c) => <Time value={c.createdAt} className="text-muted-foreground" /> },
                ]}
              />
            </Section>
          </div>
        </div>
      )}
    </>
  );
}
