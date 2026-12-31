import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { adminRpc, orpc } from "@/lib/orpc";
import { ledgerAction } from "@/lib/labels";
import { dateInput, dateSearch, listSearch, oneOf, pageInput, patchSearch, text, validate } from "@/lib/list-search";
import { PageHeader, Section } from "@/components/common";
import { ExportButton, ListTable } from "@/components/data-table";
import { DateFilter, Filters, SelectFilter } from "@/components/filters";
import { auditColumns } from "@/components/ledger";
import { ScopeFilters } from "@/components/scope";

const schema = z.object({
  ...listSearch,
  ...dateSearch,
  source: oneOf(["expense", "settlement", "tab"]),
  action: text,
  userId: text,
  tabId: text,
  via: oneOf(["app", "mcp"]),
});
type Search = z.output<typeof schema>;

export const Route = createFileRoute("/_admin/audit")({
  validateSearch: validate(schema),
  component: AuditPage,
});

function AuditPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (patch: Partial<Search>) => void navigate({ search: (prev) => patchSearch(prev, patch), replace: true });
  const { source, action, userId, tabId, via } = search;
  const filters = { source, action, userId, tabId, via, ...dateInput(search) };
  const query = useQuery({
    ...orpc.audit.list.queryOptions({ input: { ...filters, ...pageInput(search) } }),
    placeholderData: keepPreviousData,
  });
  const actions = useQuery(orpc.audit.actions.queryOptions());
  const filtered = !!(source || action || userId || tabId || via || search.from || search.to);

  return (
    <>
      <PageHeader
        title="Ledger history"
        description="Every change people made to expenses, payments and tabs."
        actions={
          <ExportButton
            name="ledger-history"
            total={query.data?.total}
            fetchPage={(page) => adminRpc.audit.list({ ...filters, ...page })}
            columns={[
              ["When", (a) => a.at],
              ["What", (a) => ledgerAction(a.source, a.action).label],
              ["Expense or payment id", (a) => a.entityId],
              ["Description", (a) => a.entityLabel],
              ["Tab", (a) => a.tabName],
              ["Tab id", (a) => a.tabId],
              ["By", (a) => a.userName],
              ["Email", (a) => a.userEmail],
              ["With app", (a) => a.clientName],
              ["Details", (a) => (a.details ? JSON.stringify(a.details) : null)],
            ]}
          />
        }
      />
      <Filters
        onReset={
          filtered
            ? () =>
                set({
                  source: undefined,
                  action: undefined,
                  userId: undefined,
                  tabId: undefined,
                  via: undefined,
                  from: undefined,
                  to: undefined,
                })
            : undefined
        }
      >
        <SelectFilter
          label="What happened"
          any="Any change"
          value={source && action ? `${source}:${action}` : source}
          options={[
            { value: "expense", label: "Any expense change" },
            { value: "settlement", label: "Any payment change" },
            { value: "tab", label: "Any tab change" },
            ...(actions.data ?? []).map((a) => ({
              value: `${a.source}:${a.action}`,
              label: ledgerAction(a.source, a.action).label,
            })),
          ]}
          onChange={(v) => {
            const [s, a] = v?.split(":") ?? [];
            set({ source: s as Search["source"], action: a });
          }}
        />
        <DateFilter label="Changed" from={search.from} to={search.to} onChange={set} />
        <SelectFilter
          label="Changed with"
          any="Changed any way"
          value={via}
          options={[
            { value: "app", label: "In the app" },
            { value: "mcp", label: "By a connected app" },
          ]}
          onChange={(v) => set({ via: v })}
        />
        <ScopeFilters userId={userId} tabId={tabId} onChange={set} />
      </Filters>
      <Section flush>
        <ListTable
          query={query}
          state={search}
          onChange={(patch) => set(patch as Partial<Search>)}
          rowKey={(a) => `${a.source}-${a.id}`}
          empty={filtered ? "No changes match." : "Nobody has changed anything yet."}
          columns={auditColumns({ people: query.data?.people ?? {}, tab: !tabId, user: !userId })}
        />
      </Section>
    </>
  );
}
