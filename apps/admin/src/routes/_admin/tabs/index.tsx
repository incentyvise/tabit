import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { adminRpc, orpc } from "@/lib/orpc";
import { fmtMoney, fmtNumber, plural, tabTitle } from "@/lib/format";
import { listSearch, oneOf, pageInput, patchSearch, text, validate } from "@/lib/list-search";
import { PageHeader, Pill, Section, Time } from "@/components/common";
import { ExportButton, ListTable } from "@/components/data-table";
import { Filters, SearchBox, SelectFilter } from "@/components/filters";
import { useCurrencyOptions } from "@/components/currencies";

const schema = z.object({
  ...listSearch,
  type: oneOf(["group", "direct"]),
  status: oneOf(["active30d", "quiet90d", "empty", "archived"]),
  currency: text,
  sort: oneOf(["createdAt", "lastActivityAt", "expenseCount", "volume", "memberCount", "name"]),
});
type Search = z.output<typeof schema>;

export const Route = createFileRoute("/_admin/tabs/")({
  validateSearch: validate(schema),
  component: TabsPage,
});

function TabsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (patch: Partial<Search>) => void navigate({ search: (prev) => patchSearch(prev, patch), replace: true });
  const currencies = useCurrencyOptions();
  const { q, type, status, currency, sort, dir } = search;
  const filters = { search: q, type, status, currency, sort, dir };
  const query = useQuery({
    ...orpc.tabs.list.queryOptions({ input: { ...filters, ...pageInput(search) } }),
    placeholderData: keepPreviousData,
  });
  const filtered = !!(q || type || status || currency);

  return (
    <>
      <PageHeader
        title="Tabs"
        description={query.data && `${fmtNumber(query.data.total)} ${filtered ? "match" : "in all"}`}
        actions={
          <ExportButton
            name="tabs"
            total={query.data?.total}
            fetchPage={(page) => adminRpc.tabs.list({ ...filters, ...page })}
            columns={[
              ["Id", (t) => t.id],
              ["Name", (t) => tabTitle(t)],
              ["Type", (t) => (t.isDirect ? "Friends" : "Group")],
              ["Currency", (t) => t.currency],
              ["Members", (t) => t.memberCount],
              ["Placeholders", (t) => t.placeholderCount],
              ["Expenses", (t) => t.expenseCount],
              ["Total spent", (t) => t.volume],
              ["Still owed", (t) => t.outstanding],
              ["Last activity", (t) => t.lastActivityAt],
              ["Created", (t) => t.createdAt],
            ]}
          />
        }
      />
      <Filters
        onReset={
          filtered
            ? () => set({ q: undefined, type: undefined, status: undefined, currency: undefined })
            : undefined
        }
      >
        <SearchBox value={q} onChange={(v) => set({ q: v })} placeholder="Tab name, member or id" />
        <SelectFilter
          label="Type"
          any="Groups and friends"
          value={type}
          options={[
            { value: "group", label: "Groups" },
            { value: "direct", label: "Friends" },
          ]}
          onChange={(v) => set({ type: v })}
        />
        <SelectFilter
          label="Activity"
          any="Any activity"
          value={status}
          options={[
            { value: "active30d", label: "Active in 30 days" },
            { value: "quiet90d", label: "Quiet for 90 days" },
            { value: "empty", label: "No expenses" },
            { value: "archived", label: "Archived" },
          ]}
          onChange={(v) => set({ status: v })}
        />
        <SelectFilter
          label="Currency"
          any="All currencies"
          value={currency}
          options={currencies}
          onChange={(v) => set({ currency: v })}
        />
      </Filters>
      <Section flush>
        <ListTable
          query={query}
          state={search}
          defaultSort="createdAt"
          onChange={(patch) => set(patch as Partial<Search>)}
          rowKey={(t) => t.id}
          empty="No tabs match."
          columns={[
            {
              key: "tab",
              header: "Tab",
              sort: "name",
              cell: (t) => (
                <div className="flex items-center gap-2">
                  <Link
                    to="/tabs/$tabId"
                    params={{ tabId: t.id }}
                    className="row-link block max-w-64 truncate font-medium"
                  >
                    {tabTitle(t)}
                  </Link>
                  {t.isDirect && <Pill>Friends</Pill>}
                  {t.archivedAt && <Pill>Archived</Pill>}
                </div>
              ),
            },
            {
              key: "people",
              header: "People",
              sort: "memberCount",
              align: "right",
              cell: (t) => (
                <span title={t.placeholderCount ? plural(t.placeholderCount, "placeholder") : undefined}>
                  {t.memberCount}
                  {t.placeholderCount > 0 && <span className="text-muted-foreground"> +{t.placeholderCount}</span>}
                </span>
              ),
            },
            {
              key: "expenses",
              header: "Expenses",
              sort: "expenseCount",
              align: "right",
              cell: (t) => fmtNumber(t.expenseCount),
            },
            {
              key: "volume",
              header: "Total spent",
              sort: "volume",
              align: "right",
              cell: (t) => <span className="whitespace-nowrap">{fmtMoney(t.volume, t.currency)}</span>,
            },
            {
              key: "owed",
              header: "Still owed",
              align: "right",
              cell: (t) =>
                t.outstanding > 0 ? (
                  <span className="whitespace-nowrap">{fmtMoney(t.outstanding, t.currency)}</span>
                ) : (
                  <span className="text-muted-foreground">Settled</span>
                ),
            },
            {
              key: "activity",
              header: "Last activity",
              sort: "lastActivityAt",
              cell: (t) => <Time value={t.lastActivityAt} />,
            },
            {
              key: "created",
              header: "Created",
              sort: "createdAt",
              cell: (t) => <Time value={t.createdAt} exact="date" className="text-muted-foreground" />,
            },
          ]}
        />
      </Section>
    </>
  );
}
