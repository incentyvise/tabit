import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { adminRpc, orpc } from "@/lib/orpc";
import { adminAction } from "@/lib/labels";
import { dateInput, dateSearch, listSearch, oneOf, pageInput, patchSearch, text, validate } from "@/lib/list-search";
import { PageHeader, Section } from "@/components/common";
import { ExportButton, ListTable } from "@/components/data-table";
import { DateFilter, Filters, SearchBox, SelectFilter } from "@/components/filters";
import { logColumns } from "@/components/ledger";

const TARGETS = ["user", "tab", "app", "webhook", "announcement", "queue", "job", "schedule"] as const;
const TARGET_LABELS: Record<(typeof TARGETS)[number], string> = {
  user: "A user",
  tab: "A tab",
  app: "An app",
  webhook: "A webhook",
  announcement: "An announcement",
  queue: "A queue",
  job: "A job",
  schedule: "A scheduled job",
};

const schema = z.object({ ...listSearch, ...dateSearch, action: text, target: oneOf(TARGETS) });
type Search = z.output<typeof schema>;

export const Route = createFileRoute("/_admin/log")({
  validateSearch: validate(schema),
  component: LogPage,
});

function LogPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (patch: Partial<Search>) => void navigate({ search: (prev) => patchSearch(prev, patch), replace: true });
  const { q, action, target } = search;
  const filters = { search: q, action, targetType: target, ...dateInput(search) };
  const query = useQuery({
    ...orpc.log.list.queryOptions({ input: { ...filters, ...pageInput(search) } }),
    placeholderData: keepPreviousData,
  });
  const actions = useQuery(orpc.log.actions.queryOptions());
  const filtered = !!(q || action || target || search.from || search.to);

  return (
    <>
      <PageHeader
        title="Admin log"
        description="What admins did here, and why."
        actions={
          <ExportButton
            name="admin-log"
            total={query.data?.total}
            fetchPage={(page) => adminRpc.log.list({ ...filters, ...page })}
            columns={[
              ["When", (l) => l.createdAt],
              ["Admin", (l) => l.adminEmail],
              ["Action", (l) => adminAction(l.action).label],
              ["Kind", (l) => l.targetType],
              ["On", (l) => l.targetLabel],
              ["Id", (l) => l.targetId],
              ["Details", (l) => (l.details ? JSON.stringify(l.details) : null)],
            ]}
          />
        }
      />
      <Filters
        onReset={
          filtered
            ? () => set({ q: undefined, action: undefined, target: undefined, from: undefined, to: undefined })
            : undefined
        }
      >
        <SearchBox value={q} onChange={(v) => set({ q: v })} placeholder="Admin, person or reason" />
        <SelectFilter
          label="Action"
          any="Any action"
          value={action}
          options={(actions.data ?? []).map((a) => ({ value: a.action, label: adminAction(a.action).label }))}
          onChange={(v) => set({ action: v })}
        />
        <SelectFilter
          label="Done to"
          any="Done to anything"
          value={target}
          options={TARGETS.map((value) => ({ value, label: TARGET_LABELS[value] }))}
          onChange={(v) => set({ target: v })}
        />
        <DateFilter label="Done" from={search.from} to={search.to} onChange={set} />
      </Filters>
      <Section flush>
        <ListTable
          query={query}
          state={search}
          onChange={(patch) => set(patch as Partial<Search>)}
          rowKey={(l) => l.id}
          empty={filtered ? "Nothing matches." : "No admin has done anything yet."}
          columns={logColumns()}
        />
      </Section>
    </>
  );
}
