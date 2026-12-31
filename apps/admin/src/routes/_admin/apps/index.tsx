import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { orpc } from "@/lib/orpc";
import { fmtNumber } from "@/lib/format";
import { listSearch, oneOf, pageInput, patchSearch, validate } from "@/lib/list-search";
import { PageHeader, Pill, Section, Time } from "@/components/common";
import { ListTable } from "@/components/data-table";
import { Filters, SearchBox, SelectFilter } from "@/components/filters";

const schema = z.object({
  ...listSearch,
  status: oneOf(["used", "unused", "disabled"]),
  sort: oneOf(["users", "writes", "lastUsedAt", "createdAt"]),
});
type Search = z.output<typeof schema>;

export const Route = createFileRoute("/_admin/apps/")({
  validateSearch: validate(schema),
  component: AppsPage,
});

function AppsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (patch: Partial<Search>) => void navigate({ search: (prev) => patchSearch(prev, patch), replace: true });
  const { q, status, sort, dir } = search;
  const query = useQuery({
    ...orpc.apps.list.queryOptions({ input: { search: q, status, sort, dir, ...pageInput(search) } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader title="Connected apps" description="Apps people gave access to their account through MCP." />
      <Filters onReset={q || status ? () => set({ q: undefined, status: undefined }) : undefined}>
        <SearchBox value={q} onChange={(v) => set({ q: v })} placeholder="App name, address or id" />
        <SelectFilter
          label="Show"
          any="All apps"
          value={status}
          options={[
            { value: "used", label: "Connected to someone" },
            { value: "unused", label: "Connected to nobody" },
            { value: "disabled", label: "Turned off" },
          ]}
          onChange={(v) => set({ status: v })}
        />
      </Filters>
      <Section flush>
        <ListTable
          query={query}
          state={search}
          defaultSort="users"
          onChange={(patch) => set(patch as Partial<Search>)}
          rowKey={(a) => a.clientId}
          empty={q || status ? "No apps match." : "No app has registered yet."}
          columns={[
            {
              key: "app",
              header: "App",
              cell: (a) => (
                <div>
                  <div className="flex items-center gap-2">
                    <Link
                      to="/apps/$clientId"
                      params={{ clientId: a.clientId }}
                      className="row-link block max-w-64 truncate font-medium"
                    >
                      {a.label}
                    </Link>
                    {a.verifiedAs && <Pill tone="positive">Verified</Pill>}
                    {a.disabled && <Pill tone="negative">Off</Pill>}
                  </div>
                  {a.host && <div className="text-xs text-muted-foreground">{a.host}</div>}
                </div>
              ),
            },
            { key: "users", header: "Users", sort: "users", align: "right", cell: (a) => fmtNumber(a.users) },
            { key: "writes", header: "Entries added", sort: "writes", align: "right", cell: (a) => fmtNumber(a.writes) },
            { key: "webhooks", header: "Webhooks", align: "right", cell: (a) => fmtNumber(a.webhooks) },
            { key: "used", header: "Last used", sort: "lastUsedAt", cell: (a) => <Time value={a.lastUsedAt} /> },
            {
              key: "created",
              header: "Registered",
              sort: "createdAt",
              cell: (a) => <Time value={a.createdAt} exact="date" className="text-muted-foreground" />,
            },
          ]}
        />
      </Section>
    </>
  );
}
