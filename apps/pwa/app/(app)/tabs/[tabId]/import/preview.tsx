import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChipRow } from "@/components/choice";
import { Face, type Person } from "@/components/face";
import { SignedAmount } from "@/components/rows";
import { ScreenFooter, SectionTitle } from "@/components/screen";
import { PageSheet, type SheetControl } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api-client";
import {
  buildExpensePayload,
  getMemberColumnDisplayName,
  isNewPlaceholderKey,
  newPlaceholderKey,
  validateRow,
  type ParsedCsvRow,
  type RowValidation,
} from "@/lib/csv-import";
import { formatAmount } from "@/lib/format-amount";
import { formatAbsoluteDate } from "@/lib/format-date";
import { useReplacePrevious } from "@/lib/navigation";
import { expensesAllQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";
import type { TabView } from "../use-tab";

export type CheckedRow = {
  row: ParsedCsvRow;
  validation: RowValidation;
  state: "new" | "duplicate" | "error";
};

/** Everyone a column can stand for, by the key used in the mapping. */
export type ImportPeople = Map<string, { name: string; person: Person }>;

type Filter = "all" | "duplicate" | "error";

const STATE_LABEL = { new: "New", duplicate: "Duplicate", error: "Can’t add" };
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Step 2: what will be added, before anything changes. */
export function ImportPreview({
  sheet,
  view,
  rows,
  people,
  mapping,
  refreshing,
  onPersonCreated,
}: {
  sheet: SheetControl;
  view: TabView;
  rows: CheckedRow[];
  people: ImportPeople;
  mapping: Record<string, string>;
  /** Still looking at what's in the tab, so duplicates may be missing. */
  refreshing: boolean;
  onPersonCreated: (column: string, person: { id: string; displayName: string }) => void;
}) {
  const tabId = view.tab?.id ?? "";
  const queryClient = useQueryClient();
  const replacePrevious = useReplacePrevious();
  const [filter, setFilter] = useState<Filter>("all");
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fresh = rows.filter((r) => r.state === "new");
  const duplicates = rows.filter((r) => r.state === "duplicate").length;
  const errors = rows.filter((r) => r.state === "error").length;
  const shown = filter === "all" ? rows : rows.filter((r) => r.state === filter);
  const rowCurrency = (row: ParsedCsvRow) => (row.currency ?? view.currency).toUpperCase();

  /** person -> currency -> net. Splitwise keeps each currency separate. */
  const balances = useMemo(() => {
    const map = new Map<string, Map<string, number>>();
    const add = (key: string, currency: string, amount: number) => {
      const own = map.get(key) ?? new Map<string, number>();
      own.set(currency, (own.get(currency) ?? 0) + amount);
      map.set(key, own);
    };
    for (const { row, validation, state } of rows) {
      if (state !== "new" || !validation.payerUserId) continue;
      const currency = (row.currency ?? view.currency).toUpperCase();
      for (const s of validation.splits ?? []) add(s.userId, currency, -s.amount);
      add(validation.payerUserId, currency, row.cost);
    }
    return [...map];
  }, [rows, view.currency]);

  /** Returns the problem, or null when everything was added. */
  async function runImport(): Promise<string | null> {
    // People have to exist before expenses can point at them. Each one is saved
    // to the mapping as it's made, so trying again doesn't add them twice.
    const used = new Set(
      fresh.flatMap(({ validation }) => [
        validation.payerUserId,
        ...(validation.splits ?? []).map((s) => s.userId),
      ]),
    );
    const finalMapping = { ...mapping };
    const withoutAccount = new Set(
      [...people].filter(([, p]) => p.person.placeholder).map(([key]) => key),
    );
    for (const [column, key] of Object.entries(mapping)) {
      if (!isNewPlaceholderKey(key) || !used.has(newPlaceholderKey(column))) continue;
      const displayName = getMemberColumnDisplayName(column).slice(0, 80);
      const made = await api.tabs.createPlaceholder(tabId, displayName);
      if (!made.success) return `Couldn’t add ${displayName} to the tab: ${made.error}`;
      finalMapping[column] = made.participantId;
      withoutAccount.add(made.participantId);
      onPersonCreated(column, { id: made.participantId, displayName });
    }

    const result = await api.expenses.createBulk(
      tabId,
      fresh.map(({ row }) =>
        buildExpensePayload(row, validateRow(row, finalMapping), withoutAccount),
      ),
    );
    if (!result.success) return result.error ?? "The import failed. Try again.";
    const failed = result.failed ?? 0;
    if (failed === 0) {
      toast.success(`${plural(result.imported ?? 0, "expense")} imported`);
      return null;
    }
    // What did get in shows up as a duplicate, so the rest can be tried again.
    await queryClient
      .fetchQuery({ ...expensesAllQuery(tabId), staleTime: 0 })
      .catch(() => undefined);
    const why = result.errors?.length ? `: ${result.errors.slice(0, 3).join("; ")}` : "";
    return `${plural(result.imported ?? 0, "expense")} added, ${failed} failed${why}`;
  }

  async function handleImport() {
    setImporting(true);
    setError(null);
    const problem = await runImport();
    setImporting(false);
    if (problem) setError(problem);
    // From this sheet onto the page under it, so Back doesn’t show an empty import.
    else replacePrevious(`/tabs/${tabId}`);
  }

  return (
    <PageSheet
      sheet={sheet}
      title="Check before importing"
      subtitle="Step 2 of 2"
      className="px-0"
      footer={
        <ScreenFooter>
          {error && (
            <p role="alert" className="text-center text-danger-text">
              {error}
            </p>
          )}
          <Button
            size="lg"
            disabled={importing || refreshing || fresh.length === 0}
            onClick={() => void handleImport()}
          >
            {importing && <Spinner size="sm" className="border-white border-t-transparent" />}
            {fresh.length === 0
              ? "Nothing new to import"
              : `Import ${plural(fresh.length, "expense")}`}
          </Button>
        </ScreenFooter>
      }
    >
      <ChipRow<Filter>
        label="Show"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: `All ${rows.length}` },
          { value: "duplicate", label: `Duplicates ${duplicates}` },
          { value: "error", label: `Can’t add ${errors}` },
        ]}
      />
      <div className="px-4">
        {(duplicates > 0 || errors > 0) && (
          <p className="px-1 pb-1 pt-2 text-sm text-muted-foreground">
            {[
              duplicates > 0 && "Duplicates are already in this tab and get skipped.",
              errors > 0 &&
                "What can’t be added is skipped too. Fix the file, or change who is who.",
            ]
              .filter(Boolean)
              .join(" ")}
          </p>
        )}
        <ul>
          {shown.map(({ row, validation, state }) => {
            const currency = rowCurrency(row);
            const payer = validation.payerUserId && people.get(validation.payerUserId);
            const owing = (validation.splits ?? []).filter(
              (s) => s.amount > 0 && s.userId !== validation.payerUserId,
            );
            return (
              <li
                key={row.rowIndex}
                className="flex min-h-[72px] items-center gap-3 border-b border-border px-1 py-2.5 last:border-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium leading-snug">
                    {row.description || "No description"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {[
                      row.date ? formatAbsoluteDate(row.date) : "No date",
                      formatAmount(row.cost, currency),
                      payer && `${payer.name} paid`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                  {state === "error" ? (
                    <p className="text-sm text-danger-text">{validation.error}</p>
                  ) : (
                    owing.length > 0 && (
                      <p className="text-sm text-muted-foreground">
                        {owing
                          .map(
                            (s) =>
                              `${people.get(s.userId)?.name ?? "Someone"} ${s.userId === view.userId ? "owe" : "owes"} ${formatAmount(s.amount, currency)}`,
                          )
                          .join(", ")}
                      </p>
                    )
                  )}
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-[9px] px-2.5 py-1 text-sm font-semibold",
                    state === "new" && "bg-positive-panel text-[#8be0b6]",
                    state === "duplicate" && "bg-negative-panel text-negative-label",
                    state === "error" && "bg-danger-panel text-danger-text",
                  )}
                >
                  {STATE_LABEL[state]}
                </span>
              </li>
            );
          })}
        </ul>
        {shown.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">Nothing here.</p>
        )}

        {balances.length > 0 && (
          <>
            <SectionTitle>What this import adds per person</SectionTitle>
            <div className="grid grid-cols-3 gap-x-2 gap-y-4 pt-1.5">
              {balances.map(([key, byCurrency]) => {
                const p = people.get(key);
                return (
                  p && (
                    <div key={key} className="grid min-w-0 justify-items-center gap-1 text-center">
                      <Face person={p.person} size={44} />
                      <span className="max-w-full truncate font-medium">{p.name}</span>
                      {[...byCurrency].map(([currency, amount]) => (
                        <SignedAmount
                          key={currency}
                          amount={amount}
                          currency={currency}
                          settledLabel="Even"
                          className="text-sm"
                        />
                      ))}
                    </div>
                  )
                );
              })}
            </div>
            {fresh.some(({ row }) => rowCurrency(row) !== view.currency) && (
              <p className="px-1 pt-4 text-sm text-muted-foreground">
                Other currencies are converted to {view.currency} at the rate of each expense’s
                date, so totals can differ slightly from Splitwise.
              </p>
            )}
          </>
        )}
      </div>
    </PageSheet>
  );
}
