import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { adminRpc, orpc } from "@/lib/orpc";
import { fmtNumber } from "@/lib/format";
import { SPLIT_TYPES } from "@/lib/labels";
import {
  dateInput, dateSearch, listSearch, number, oneOf, pageInput, patchSearch, text, validate,
} from "@/lib/list-search";
import { PageHeader, Section } from "@/components/common";
import { useCurrencyOptions } from "@/components/currencies";
import { ExportButton, ListTable } from "@/components/data-table";
import { DateFilter, Filters, SearchBox, SelectFilter } from "@/components/filters";
import { expenseColumns } from "@/components/ledger";
import { ScopeFilters } from "@/components/scope";
import { Input } from "@/components/ui/input";

const schema = z.object({
  ...listSearch,
  ...dateSearch,
  tabId: text,
  userId: text,
  currency: text,
  split: text,
  via: oneOf(["app", "mcp", "recurring"]),
  deleted: oneOf(["include", "only"]),
  min: number,
  max: number,
  sort: oneOf(["createdAt", "expenseDate", "amount"]),
});
type Search = z.output<typeof schema>;

export const Route = createFileRoute("/_admin/expenses/")({
  validateSearch: validate(schema),
  component: ExpensesPage,
});

function ExpensesPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (patch: Partial<Search>) => void navigate({ search: (prev) => patchSearch(prev, patch), replace: true });
  const currencies = useCurrencyOptions();
  const { q, tabId, userId, currency, split, via, deleted, min, max, sort, dir } = search;
  const filters = {
    search: q,
    tabId,
    userId,
    currency,
    splitType: split,
    via,
    deleted,
    minAmount: min,
    maxAmount: max,
    sort,
    dir,
    ...dateInput(search),
  };
  const query = useQuery({
    ...orpc.expenses.list.queryOptions({ input: { ...filters, ...pageInput(search) } }),
    placeholderData: keepPreviousData,
  });
  const { page: _p, size: _s, sort: _o, dir: _d, ...chosen } = search;
  const filtered = Object.values(chosen).some((v) => v !== undefined);

  return (
    <>
      <PageHeader
        title="Expenses"
        description={query.data && `${fmtNumber(query.data.total)} ${filtered ? "match" : "in all"}`}
        actions={
          <ExportButton
            name="expenses"
            total={query.data?.total}
            fetchPage={(page) => adminRpc.expenses.list({ ...filters, ...page })}
            columns={[
              ["Id", (e) => e.id],
              ["Description", (e) => e.description],
              ["Tab", (e) => e.tabName],
              ["Tab id", (e) => e.tabId],
              ["Paid by", (e) => e.paidByName],
              ["Amount", (e) => e.amount],
              ["Tab currency", (e) => e.tabCurrency],
              ["Entered amount", (e) => e.originalAmount],
              ["Entered currency", (e) => e.currency],
              ["Split", (e) => e.splitType],
              ["Date", (e) => e.expenseDate],
              ["Added", (e) => e.createdAt],
              ["Deleted", (e) => e.deletedAt],
            ]}
          />
        }
      />
      <Filters
        onReset={
          filtered
            ? () => set(Object.fromEntries(Object.keys(chosen).map((k) => [k, undefined])) as Partial<Search>)
            : undefined
        }
      >
        <SearchBox value={q} onChange={(v) => set({ q: v })} placeholder="Description, tab or id" />
        <DateFilter label="Added" from={search.from} to={search.to} onChange={set} />
        <SelectFilter
          label="Currency"
          any="All currencies"
          value={currency}
          options={currencies}
          onChange={(v) => set({ currency: v })}
        />
        <SelectFilter
          label="Split"
          any="Any split"
          value={split}
          options={Object.entries(SPLIT_TYPES).map(([value, label]) => ({ value, label }))}
          onChange={(v) => set({ split: v })}
        />
        <SelectFilter
          label="Added with"
          any="Added any way"
          value={via}
          options={[
            { value: "app", label: "In the app" },
            { value: "mcp", label: "By a connected app" },
            { value: "recurring", label: "Repeating" },
          ]}
          onChange={(v) => set({ via: v })}
        />
        <SelectFilter
          label="Deleted"
          any="Not deleted"
          value={deleted}
          options={[
            { value: "include", label: "Deleted too" },
            { value: "only", label: "Only deleted" },
          ]}
          onChange={(v) => set({ deleted: v })}
        />
        <AmountRange min={min} max={max} onChange={set} />
        <ScopeFilters userId={userId} tabId={tabId} onChange={set} />
      </Filters>
      <Section flush>
        <ListTable
          query={query}
          state={search}
          defaultSort="createdAt"
          onChange={(patch) => set(patch as Partial<Search>)}
          rowKey={(e) => e.id}
          empty="No expenses match."
          columns={expenseColumns({ tab: !tabId })}
        />
      </Section>
    </>
  );
}

/** Applied on leaving the field or on Enter, so typing 250 doesn't search for 2 and 25. */
function AmountRange({
  min,
  max,
  onChange,
}: {
  min?: number;
  max?: number;
  onChange: (range: { min?: number; max?: number }) => void;
}) {
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <AmountInput label="Amount from" placeholder="Min" value={min} onCommit={(v) => onChange({ min: v })} />
      to
      <AmountInput label="Amount up to" placeholder="Max" value={max} onCommit={(v) => onChange({ max: v })} />
    </div>
  );
}

function AmountInput({
  label,
  placeholder,
  value,
  onCommit,
}: {
  label: string;
  placeholder: string;
  value: number | undefined;
  onCommit: (value: number | undefined) => void;
}) {
  const [draft, setDraft] = useState(value?.toString() ?? "");
  useEffect(() => setDraft(value?.toString() ?? ""), [value]);
  const commit = () => {
    const next = draft.trim() === "" ? undefined : Number(draft);
    if (next !== value && (next === undefined || Number.isFinite(next))) onCommit(next);
  };
  return (
    <Input
      type="number"
      step="any"
      aria-label={label}
      placeholder={placeholder}
      className="w-24"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
    />
  );
}
