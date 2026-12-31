import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { adminRpc, orpc } from "@/lib/orpc";
import { dateInput, dateSearch, listSearch, oneOf, pageInput, patchSearch, text, validate } from "@/lib/list-search";
import { PageHeader, Section } from "@/components/common";
import { useCurrencyOptions } from "@/components/currencies";
import { ExportButton, ListTable } from "@/components/data-table";
import { DateFilter, Filters, SearchBox, SelectFilter } from "@/components/filters";
import { paymentColumns } from "@/components/ledger";
import { ScopeFilters } from "@/components/scope";

const schema = z.object({
  ...listSearch,
  ...dateSearch,
  tabId: text,
  userId: text,
  currency: text,
  via: oneOf(["app", "mcp"]),
  sort: oneOf(["createdAt", "settlementDate", "amount"]),
});
type Search = z.output<typeof schema>;

export const Route = createFileRoute("/_admin/payments")({
  validateSearch: validate(schema),
  component: PaymentsPage,
});

function PaymentsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (patch: Partial<Search>) => void navigate({ search: (prev) => patchSearch(prev, patch), replace: true });
  const currencies = useCurrencyOptions();
  const { q, tabId, userId, currency, via, sort, dir } = search;
  const filters = { search: q, tabId, userId, currency, via, sort, dir, ...dateInput(search) };
  const query = useQuery({
    ...orpc.settlements.queryOptions({ input: { ...filters, ...pageInput(search) } }),
    placeholderData: keepPreviousData,
  });
  const filtered = !!(q || tabId || userId || currency || via || search.from || search.to);

  return (
    <>
      <PageHeader
        title="Payments"
        description="What people recorded when they settled up."
        actions={
          <ExportButton
            name="payments"
            total={query.data?.total}
            fetchPage={(page) => adminRpc.settlements({ ...filters, ...page })}
            columns={[
              ["Id", (s) => s.id],
              ["From", (s) => s.fromName],
              ["To", (s) => s.toName],
              ["Tab", (s) => s.tabName],
              ["Tab id", (s) => s.tabId],
              ["Amount", (s) => s.amount],
              ["Tab currency", (s) => s.tabCurrency],
              ["Entered amount", (s) => s.originalAmount],
              ["Entered currency", (s) => s.currency],
              ["Date", (s) => s.settlementDate],
              ["Added", (s) => s.createdAt],
            ]}
          />
        }
      />
      <Filters
        onReset={
          filtered
            ? () =>
                set({
                  q: undefined,
                  tabId: undefined,
                  userId: undefined,
                  currency: undefined,
                  via: undefined,
                  from: undefined,
                  to: undefined,
                })
            : undefined
        }
      >
        <SearchBox value={q} onChange={(v) => set({ q: v })} placeholder="Person, tab or id" />
        <DateFilter label="Added" from={search.from} to={search.to} onChange={set} />
        <SelectFilter
          label="Currency"
          any="All currencies"
          value={currency}
          options={currencies}
          onChange={(v) => set({ currency: v })}
        />
        <SelectFilter
          label="Added with"
          any="Added any way"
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
          defaultSort="createdAt"
          onChange={(patch) => set(patch as Partial<Search>)}
          rowKey={(s) => s.id}
          empty={filtered ? "No payments match." : "Nobody has settled up yet."}
          columns={paymentColumns({ tab: !tabId })}
        />
      </Section>
    </>
  );
}
