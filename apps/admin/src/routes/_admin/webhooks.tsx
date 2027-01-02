import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { orpc } from "@/lib/orpc";
import { fmtNumber } from "@/lib/format";
import { listSearch, oneOf, pageInput, patchSearch, text, validate } from "@/lib/list-search";
import { PageHeader, Section, Stat, StatGrid, StatusPill, Time } from "@/components/common";
import { ListTable } from "@/components/data-table";
import { ActiveFilter, Filters, SearchBox, Segmented, SelectFilter } from "@/components/filters";
import { TabLink } from "@/components/ledger";
import { useWebhookColumns } from "@/components/webhook-table";

const OUTCOMES = ["pending", "succeeded", "retrying", "failed", "gone", "dropped", "skipped"] as const;

const schema = z.object({
  ...listSearch,
  status: oneOf(["active", "failing", "disabled"]),
  view: oneOf(["deliveries"]),
  outcome: oneOf(OUTCOMES),
  /** One webhook's deliveries. */
  id: text,
});
type Search = z.output<typeof schema>;

export const Route = createFileRoute("/_admin/webhooks")({
  validateSearch: validate(schema),
  component: WebhooksPage,
});

function WebhooksPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (patch: Partial<Search>) => void navigate({ search: (prev) => patchSearch(prev, patch), replace: true });
  const stats = useQuery(orpc.webhooks.stats.queryOptions());
  const deliveries = search.view === "deliveries" || !!search.id;
  const s = stats.data;

  return (
    <>
      <PageHeader title="Webhooks" description="Addresses Tab calls when something changes, so connected apps keep up." />
      <StatGrid className="mb-4">
        <Stat label="Active" value={fmtNumber(s?.active)} />
        <Stat label="Failing" value={fmtNumber(s?.failing)} tone={s?.failing ? "warning" : "neutral"} />
        <Stat label="Turned off" value={fmtNumber(s?.disabled)} />
        <Stat label="Sent in 24 hours" value={fmtNumber(s?.deliveries1d)} />
        <Stat label="Failed in 24 hours" value={fmtNumber(s?.failed1d)} tone={s?.failed1d ? "warning" : "neutral"} />
      </StatGrid>
      <div className="mb-4">
        <Segmented
          label="Show"
          value={deliveries ? "deliveries" : "webhooks"}
          options={[
            { value: "webhooks", label: "Webhooks" },
            { value: "deliveries", label: "Deliveries" },
          ]}
          onChange={(v) => void navigate({ search: v === "deliveries" ? { view: v } : {}, replace: true })}
        />
      </div>
      {deliveries ? <Deliveries search={search} set={set} /> : <List search={search} set={set} />}
    </>
  );
}

type Props = { search: Search; set: (patch: Partial<Search>) => void };

function List({ search, set }: Props) {
  const { q, status } = search;
  const query = useQuery({
    ...orpc.webhooks.list.queryOptions({ input: { search: q, status, ...pageInput(search) } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <Filters onReset={q || status ? () => set({ q: undefined, status: undefined }) : undefined}>
        <SearchBox value={q} onChange={(v) => set({ q: v })} placeholder="Address, app or user" />
        <SelectFilter
          label="Status"
          any="Any status"
          value={status}
          options={[
            { value: "active", label: "Active" },
            { value: "failing", label: "Failing" },
            { value: "disabled", label: "Off" },
          ]}
          onChange={(v) => set({ status: v })}
        />
      </Filters>
      <Section flush>
        <ListTable
          query={query}
          state={search}
          onChange={(patch) => set(patch as Partial<Search>)}
          rowKey={(w) => w.id}
          columns={useWebhookColumns()}
          empty={q || status ? "No webhooks match." : "No app has set up a webhook yet."}
        />
      </Section>
    </>
  );
}

function Deliveries({ search, set }: Props) {
  const { id, outcome } = search;
  const query = useQuery({
    ...orpc.webhooks.deliveries.queryOptions({ input: { subscriptionId: id, status: outcome, ...pageInput(search) } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <Filters>
        <SelectFilter
          label="Result"
          any="Any result"
          value={outcome}
          options={[
            { value: "succeeded", label: "Delivered" },
            { value: "failed", label: "Failed" },
            { value: "retrying", label: "Retrying" },
            { value: "pending", label: "Pending" },
            { value: "gone", label: "Address gone" },
            { value: "dropped", label: "Dropped" },
            { value: "skipped", label: "Not needed" },
          ]}
          onChange={(v) => set({ outcome: v })}
        />
        {id && (
          <ActiveFilter onRemove={() => set({ id: undefined, view: "deliveries" })}>
            {query.data?.items[0] ? `To ${query.data.items[0].host}` : "One webhook"}
          </ActiveFilter>
        )}
      </Filters>
      <Section flush>
        <ListTable
          query={query}
          state={search}
          onChange={(patch) => set(patch as Partial<Search>)}
          rowKey={(d) => d.id}
          empty="No deliveries here. Old ones are cleaned up."
          columns={[
            { key: "host", header: "To", cell: (d) => <span className="font-medium">{d.host}</span> },
            { key: "tab", header: "Tab", cell: (d) => (d.tabId ? <TabLink id={d.tabId} name={d.tabName} /> : "—") },
            { key: "status", header: "Result", cell: (d) => <StatusPill code={d.status} /> },
            {
              key: "answer",
              header: "Answer",
              cell: (d) => (
                <span className="block max-w-xs break-words text-muted-foreground">
                  {[d.lastStatusCode, d.lastError].filter(Boolean).join(" ") || "—"}
                </span>
              ),
            },
            { key: "tries", header: "Tries", align: "right", cell: (d) => d.attempts },
            { key: "at", header: "When", cell: (d) => <Time value={d.createdAt} className="text-muted-foreground" /> },
          ]}
        />
      </Section>
    </>
  );
}
