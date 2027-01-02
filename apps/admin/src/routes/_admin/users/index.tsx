import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { adminRpc, orpc } from "@/lib/orpc";
import { fmtNumber } from "@/lib/format";
import { listSearch, oneOf, pageInput, patchSearch, validate } from "@/lib/list-search";
import { PageHeader, Pill, Section, Time } from "@/components/common";
import { ExportButton, ListTable } from "@/components/data-table";
import { Filters, SearchBox, SelectFilter } from "@/components/filters";
import { PersonCell } from "@/components/person";

const FILTERS = [
  { value: "active7d", label: "Active this week" },
  { value: "inactive30d", label: "Away for 30 days" },
  { value: "unfinished", label: "Unfinished profile" },
  { value: "noTabs", label: "In no tab" },
  { value: "push", label: "With push on" },
  { value: "banned", label: "Banned" },
  { value: "admins", label: "Admins" },
] as const;

const schema = z.object({
  ...listSearch,
  filter: oneOf(["active7d", "inactive30d", "unfinished", "noTabs", "push", "banned", "admins"]),
  sort: oneOf(["createdAt", "lastSeenAt", "expenseCount", "tabCount", "name"]),
});
type Search = z.output<typeof schema>;

export const Route = createFileRoute("/_admin/users/")({
  validateSearch: validate(schema),
  component: UsersPage,
});

function UsersPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (patch: Partial<Search>) => void navigate({ search: (prev) => patchSearch(prev, patch), replace: true });
  const filters = { search: search.q, filter: search.filter, sort: search.sort, dir: search.dir };
  const query = useQuery({
    ...orpc.users.list.queryOptions({ input: { ...filters, ...pageInput(search) } }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Users"
        description={query.data && `${fmtNumber(query.data.total)} ${search.q || search.filter ? "match" : "in all"}`}
        actions={
          <ExportButton
            name="users"
            total={query.data?.total}
            fetchPage={(page) => adminRpc.users.list({ ...filters, ...page })}
            columns={[
              ["Id", (u) => u.id],
              ["Name", (u) => u.name],
              ["Username", (u) => u.username],
              ["Email", (u) => u.email],
              ["Currency", (u) => u.defaultCurrency],
              ["Tabs", (u) => u.tabCount],
              ["Expenses added", (u) => u.expenseCount],
              ["Joined", (u) => u.createdAt],
              ["Last seen", (u) => u.lastSeenAt],
              ["Banned", (u) => u.banned],
            ]}
          />
        }
      />
      <Filters
        onReset={
          search.q || search.filter ? () => set({ q: undefined, filter: undefined }) : undefined
        }
      >
        <SearchBox value={search.q} onChange={(q) => set({ q })} placeholder="Name, username, email or id" />
        <SelectFilter
          label="Show"
          any="Everyone"
          value={search.filter}
          options={[...FILTERS]}
          onChange={(filter) => set({ filter })}
        />
      </Filters>
      <Section flush>
        <ListTable
          query={query}
          state={search}
          defaultSort="createdAt"
          onChange={(patch) => set(patch as Partial<Search>)}
          rowKey={(u) => u.id}
          empty="No users match."
          columns={[
            {
              key: "user",
              header: "User",
              sort: "name",
              cell: (u) => (
                <div className="flex items-center gap-2">
                  <PersonCell user={u} />
                  {u.role === "admin" && <Pill tone="primary">Admin</Pill>}
                  {u.banned && <Pill tone="negative">Banned</Pill>}
                </div>
              ),
            },
            {
              key: "username",
              header: "Username",
              cell: (u) => (u.username ? `@${u.username}` : <Pill tone="warning">Not picked</Pill>),
            },
            { key: "currency", header: "Currency", cell: (u) => u.defaultCurrency ?? "—" },
            { key: "tabs", header: "Tabs", sort: "tabCount", align: "right", cell: (u) => fmtNumber(u.tabCount) },
            {
              key: "expenses",
              header: "Expenses",
              sort: "expenseCount",
              align: "right",
              cell: (u) => fmtNumber(u.expenseCount),
            },
            { key: "seen", header: "Last seen", sort: "lastSeenAt", cell: (u) => <Time value={u.lastSeenAt} /> },
            {
              key: "joined",
              header: "Joined",
              sort: "createdAt",
              cell: (u) => <Time value={u.createdAt} exact="date" className="text-muted-foreground" />,
            },
          ]}
        />
      </Section>
    </>
  );
}
