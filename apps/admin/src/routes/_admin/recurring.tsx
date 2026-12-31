import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { orpc } from "@/lib/orpc";
import { fmtDate, fmtNumber } from "@/lib/format";
import { listSearch, oneOf, pageInput, patchSearch, text, validate } from "@/lib/list-search";
import { PageHeader, Section, Stat, StatGrid, Time } from "@/components/common";
import { DataTable, ListTable } from "@/components/data-table";
import { Filters, SearchBox, SelectFilter } from "@/components/filters";
import { ruleColumns, TabLink } from "@/components/ledger";
import { ScopeFilters } from "@/components/scope";

const schema = z.object({
  q: listSearch.q,
  page: listSearch.page,
  size: listSearch.size,
  userId: text,
  tabId: text,
  status: oneOf(["active", "paused_user", "paused_needs_fix", "overdue"]),
});
type Search = z.output<typeof schema>;

export const Route = createFileRoute("/_admin/recurring")({
  validateSearch: validate(schema),
  component: RecurringPage,
});

function RecurringPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (patch: Partial<Search>) => void navigate({ search: (prev) => patchSearch(prev, patch), replace: true });
  const { userId, tabId } = search;
  const filtered = !!(search.q || search.status || userId || tabId);
  const overview = useQuery(orpc.recurring.overview.queryOptions());
  const rules = useQuery({
    ...orpc.recurring.rules.queryOptions({
      input: { search: search.q, userId, tabId, status: search.status, ...pageInput(search) },
    }),
    placeholderData: keepPreviousData,
  });
  const count = (s: string) => fmtNumber(overview.data?.byStatus.find((b) => b.status === s)?.count ?? 0);
  const fix = overview.data?.byStatus.find((b) => b.status === "paused_needs_fix")?.count ?? 0;

  return (
    <>
      <PageHeader title="Repeating expenses" description="Expenses that post themselves, and the rates they use." />
      <StatGrid className="mb-4">
        <Stat label="Active" value={overview.data ? count("active") : "…"} />
        <Stat label="Paused by their owner" value={overview.data ? count("paused_user") : "…"} />
        <Stat
          label="Need a fix"
          value={overview.data ? count("paused_needs_fix") : "…"}
          tone={fix > 0 ? "warning" : "neutral"}
        />
        <Stat
          label="Newest exchange rates"
          value={overview.data?.fxSnapshots[0] ? fmtDate(overview.data.fxSnapshots[0].rateDate) : "None"}
        />
      </StatGrid>
      <Filters
        onReset={
          filtered
            ? () => set({ q: undefined, status: undefined, userId: undefined, tabId: undefined })
            : undefined
        }
      >
        <SearchBox value={search.q} onChange={(q) => set({ q })} placeholder="Description, tab or owner" />
        <SelectFilter
          label="Status"
          any="Any status"
          value={search.status}
          options={[
            { value: "active", label: "Active" },
            { value: "overdue", label: "Overdue" },
            { value: "paused_needs_fix", label: "Needs a fix" },
            { value: "paused_user", label: "Paused by owner" },
          ]}
          onChange={(status) => set({ status })}
        />
        <ScopeFilters userId={userId} tabId={tabId} onChange={set} />
      </Filters>
      <div className="space-y-4">
        <Section flush>
          <ListTable
            query={rules}
            state={search}
            onChange={(patch) => set(patch as Partial<Search>)}
            rowKey={(r) => r.id}
            columns={ruleColumns({ tab: !tabId })}
            empty={filtered ? "Nothing matches." : "Nobody has a repeating expense yet."}
          />
        </Section>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Section title="Last posted" flush>
            <DataTable
              rows={overview.data?.recentOccurrences}
              loading={overview.isPending}
              rowKey={(o) => o.id}
              empty={overview.error?.message ?? "Nothing has been posted yet."}
              columns={[
                {
                  key: "expense",
                  header: "Expense",
                  cell: (o) =>
                    o.expenseId ? (
                      <Link
                        to="/expenses/$expenseId"
                        params={{ expenseId: o.expenseId }}
                        className="row-link block max-w-48 truncate font-medium"
                      >
                        {o.description || "No description"}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">Skipped</span>
                    ),
                },
                { key: "tab", header: "Tab", cell: (o) => <TabLink id={o.tabId} name={o.tabName} /> },
                { key: "due", header: "Due", cell: (o) => o.occurrenceKey },
                {
                  key: "at",
                  header: "Posted",
                  cell: (o) => <Time value={o.createdAt} className="text-muted-foreground" />,
                },
              ]}
            />
          </Section>
          <Section title="Exchange rates" flush>
            <DataTable
              rows={overview.data?.fxSnapshots}
              loading={overview.isPending}
              rowKey={(f) => f.id}
              empty={overview.error?.message ?? "No rates stored yet."}
              columns={[
                { key: "base", header: "From", cell: (f) => <span className="font-medium">{f.base}</span> },
                { key: "date", header: "Rates of", cell: (f) => fmtDate(f.rateDate) },
                { key: "count", header: "Currencies", align: "right", cell: (f) => f.currencyCount },
                {
                  key: "fetched",
                  header: "Fetched",
                  cell: (f) => <Time value={f.fetchedAt} className="text-muted-foreground" />,
                },
              ]}
            />
          </Section>
        </div>
      </div>
    </>
  );
}
