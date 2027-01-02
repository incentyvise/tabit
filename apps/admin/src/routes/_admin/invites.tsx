import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { orpc } from "@/lib/orpc";
import { fmtNumber, fmtPercent } from "@/lib/format";
import { listSearch, oneOf, pageInput, patchSearch, validate } from "@/lib/list-search";
import { PageHeader, Section, Stat, StatGrid, StatusPill, Time } from "@/components/common";
import { ListTable } from "@/components/data-table";
import { Filters, SearchBox, SelectFilter } from "@/components/filters";
import { TabLink } from "@/components/ledger";
import { PersonLink } from "@/components/person";

const KINDS = {
  friend: "Friend request",
  tab: "Invite to a tab",
  friendLink: "Friend link",
  tabLink: "Tab link",
} as const;

const schema = z.object({
  ...listSearch,
  kind: oneOf(["friend", "tab", "friendLink", "tabLink"]),
  status: oneOf(["pending", "accepted", "rejected", "open", "expired"]),
});
type Search = z.output<typeof schema>;

export const Route = createFileRoute("/_admin/invites")({
  validateSearch: validate(schema),
  component: InvitesPage,
});

function InvitesPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (patch: Partial<Search>) => void navigate({ search: (prev) => patchSearch(prev, patch), replace: true });
  const { q, kind, status } = search;
  const query = useQuery({
    ...orpc.invites.list.queryOptions({ input: { search: q, kind, status, ...pageInput(search) } }),
    placeholderData: keepPreviousData,
  });
  const counts = useQuery(orpc.invites.counts.queryOptions());
  const count = (k: keyof typeof KINDS, s?: string) =>
    (counts.data ?? []).filter((c) => c.kind === k && (!s || c.status === s)).reduce((sum, c) => sum + c.count, 0);
  const answered = (k: "friend" | "tab") => count(k) - count(k, "pending");
  const filtered = !!(q || kind || status);

  return (
    <>
      <PageHeader title="Invites" description="Who asked whom to be friends or to join a tab, and links to share." />
      <StatGrid className="mb-4">
        <Stat label="Friend requests waiting" value={fmtNumber(count("friend", "pending"))} />
        <Stat
          label="Friend requests accepted"
          value={fmtPercent(count("friend", "accepted"), answered("friend"))}
          hint={`of ${fmtNumber(answered("friend"))} answered`}
        />
        <Stat label="Tab invites waiting" value={fmtNumber(count("tab", "pending"))} />
        <Stat
          label="Tab invites accepted"
          value={fmtPercent(count("tab", "accepted"), answered("tab"))}
          hint={`of ${fmtNumber(answered("tab"))} answered`}
        />
        <Stat label="Open links" value={fmtNumber(count("friendLink", "open") + count("tabLink", "open"))} />
      </StatGrid>
      <Filters onReset={filtered ? () => set({ q: undefined, kind: undefined, status: undefined }) : undefined}>
        <SearchBox value={q} onChange={(v) => set({ q: v })} placeholder="Person or tab" />
        <SelectFilter
          label="Kind"
          any="All kinds"
          value={kind}
          options={(Object.keys(KINDS) as Array<keyof typeof KINDS>).map((k) => ({ value: k, label: KINDS[k] }))}
          onChange={(v) => set({ kind: v })}
        />
        <SelectFilter
          label="Status"
          any="Any status"
          value={status}
          options={[
            { value: "pending", label: "Pending" },
            { value: "accepted", label: "Accepted" },
            { value: "rejected", label: "Declined" },
            { value: "open", label: "Open link" },
            { value: "expired", label: "Expired link" },
          ]}
          onChange={(v) => set({ status: v })}
        />
      </Filters>
      <Section flush>
        <ListTable
          query={query}
          state={search}
          onChange={(patch) => set(patch as Partial<Search>)}
          rowKey={(i) => `${i.kind}-${i.id}`}
          empty={filtered ? "No invites match." : "Nobody has invited anyone yet."}
          columns={[
            { key: "kind", header: "Kind", cell: (i) => KINDS[i.kind] },
            { key: "from", header: "From", cell: (i) => <PersonLink id={i.fromUserId} name={i.fromName} className="max-w-44" /> },
            {
              key: "to",
              header: "To",
              cell: (i) =>
                i.toUserId ? (
                  <PersonLink id={i.toUserId} name={i.toName} className="max-w-44" />
                ) : (
                  <span className="text-muted-foreground">Anyone with the link</span>
                ),
            },
            { key: "tab", header: "Tab", cell: (i) => (i.tabId ? <TabLink id={i.tabId} name={i.tabName} /> : "—") },
            { key: "status", header: "Status", cell: (i) => <StatusPill code={i.status} /> },
            { key: "sent", header: "Sent", cell: (i) => <Time value={i.createdAt} /> },
            {
              key: "expires",
              header: "Expires",
              cell: (i) =>
                i.expiresAt ? (
                  <Time value={i.expiresAt} className="text-muted-foreground" />
                ) : (
                  <span className="text-muted-foreground">—</span>
                ),
            },
          ]}
        />
      </Section>
    </>
  );
}
