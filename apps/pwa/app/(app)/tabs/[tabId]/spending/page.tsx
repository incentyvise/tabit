import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis } from "recharts";
import { ChartColumn } from "lucide-react";
import { ChipRow, Segmented } from "@/components/choice";
import { EmptyState } from "@/components/empty-state";
import { FormSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import {
  BackButton,
  Screen,
  ScreenHeader,
  SCREEN_PADDING,
  SectionTitle,
} from "@/components/screen";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { formatAmount } from "@/lib/format-amount";
import { useParams } from "@/lib/navigation";
import { expensesChartQuery } from "@/lib/queries";
import {
  buildTabExpensesChartData,
  buildTabExpensesDonutData,
} from "@/lib/tab-expenses-chart-data";
import {
  getChartGranularity,
  isExpenseInRange,
  type TabExpensesChartRange,
} from "@/lib/tab-expenses-chart-range";
import { useTab } from "../use-tab";

const RANGES: Array<{ value: TabExpensesChartRange; label: string }> = [
  { value: "all-time", label: "All time" },
  { value: "this-week", label: "This week" },
  { value: "last-week", label: "Last week" },
  { value: "this-month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "this-year", label: "This year" },
];

export function TabSpendingPage() {
  const { tabId = "" } = useParams<{ tabId: string }>();
  const { tab, title, currency, userId, findPerson } = useTab(tabId);
  const { data: expenses, isError, refetch } = useQuery(expensesChartQuery(tabId));
  const [range, setRange] = useState<TabExpensesChartRange>("all-time");
  const [chart, setChart] = useState<"time" | "person">("time");

  const { data, payers } = useMemo(
    () =>
      buildTabExpensesChartData(
        expenses ?? [],
        userId,
        (id) => {
          const p = findPerson(id);
          return { id, name: p?.name ?? "Someone who left" };
        },
        tab?.participants,
        range,
      ),
    [expenses, userId, findPerson, tab?.participants, range],
  );
  const totals = useMemo(
    () => buildTabExpensesDonutData(data, payers).sort((a, b) => b.amount - a.amount),
    [data, payers],
  );
  const { spent, share } = useMemo(() => {
    let [spent, share] = [0, 0];
    for (const e of expenses ?? []) {
      if (e.deletedAt || !isExpenseInRange(e.expenseDate, range)) continue;
      spent += e.amount;
      share += e.splits.find((s) => s.userId === userId)?.amount ?? 0;
    }
    return { spent, share };
  }, [expenses, range, userId]);

  const config = useMemo(
    (): ChartConfig =>
      Object.fromEntries(payers.map((p) => [p.key, { label: p.label, color: p.color }])),
    [payers],
  );
  const colorOf = new Map(payers.map((p) => [p.key, p.color]));

  const tooltip = (nameKey: string) => (
    <ChartTooltip
      filterNull
      content={(props) => (
        <ChartTooltipContent
          {...props}
          hideLabel={chart === "person"}
          nameKey={nameKey}
          formatter={(value, name, item) => {
            const amount = Number(value);
            if (!amount) return null;
            const key = String(
              (item as { payload?: { payerKey?: string } }).payload?.payerKey ??
                (item as { dataKey?: unknown }).dataKey ??
                name,
            );
            return (
              <span className="flex flex-1 justify-between gap-4 text-sm">
                <span className="text-muted-foreground">{config[key]?.label ?? name}</span>
                <span className="font-semibold">{formatAmount(amount, currency)}</span>
              </span>
            );
          }}
        />
      )}
    />
  );

  return (
    <Screen
      header={
        <ScreenHeader
          left={<BackButton href={`/tabs/${tabId}`} />}
          title="Spending"
          subtitle={title}
        />
      }
      className={SCREEN_PADDING}
    >
      {isError && !expenses ? (
        <QueryErrorCard title="We couldn’t load the spending" onRetry={() => void refetch()} />
      ) : !expenses || !tab ? (
        <FormSkeleton />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 px-1 pt-2" aria-live="polite">
            {[
              ["Group spent", spent] as const,
              ["Your share", share] as const,
            ].map(([label, amount]) => (
              <div key={label} className="min-w-0">
                <dt className="text-sm text-muted-foreground">
                  {tab.isDirect && label === "Group spent" ? "You two spent" : label}
                </dt>
                <dd className="truncate font-display text-[28px] font-semibold leading-tight">
                  {formatAmount(amount, currency)}
                </dd>
              </div>
            ))}
          </dl>
          <ChipRow
            label="Period"
            className="-mr-4 ml-2 my-3"
            value={range}
            onChange={setRange}
            options={RANGES}
          />
          {spent === 0 ? (
            <EmptyState icon={ChartColumn} title="Nothing spent in this period" />
          ) : (
            <>
              <Segmented
                label="Chart"
                className="mb-4"
                value={chart}
                onChange={setChart}
                options={[
                  {
                    value: "time",
                    label: getChartGranularity(range) === "day" ? "By day" : "By month",
                  },
                  { value: "person", label: "By person" },
                ]}
              />
              {chart === "time" ? (
                <ChartContainer config={config} className="aspect-auto h-[226px] w-full text-sm">
                  <BarChart accessibilityLayer data={data} margin={{ left: 0, right: 0 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tickMargin={8}
                      minTickGap={24}
                    />
                    {tooltip("dataKey")}
                    {payers.map((p, i) => (
                      <Bar
                        key={p.key}
                        name={p.label}
                        dataKey={p.key}
                        stackId="expenses"
                        maxBarSize={44}
                        fill={`var(--color-${p.key})`}
                        radius={i === payers.length - 1 ? [5, 5, 0, 0] : 0}
                      />
                    ))}
                  </BarChart>
                </ChartContainer>
              ) : (
                <div className="relative">
                  <ChartContainer config={config} className="aspect-auto h-[226px] w-full">
                    <PieChart>
                      {tooltip("payerKey")}
                      <Pie
                        data={totals}
                        dataKey="amount"
                        nameKey="payerKey"
                        innerRadius={76}
                        outerRadius={106}
                        paddingAngle={totals.length > 1 ? 2 : 0}
                        stroke="none"
                      >
                        {totals.map((t) => (
                          <Cell key={t.payerKey} fill={t.fill} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ChartContainer>
                  <span className="pointer-events-none absolute inset-0 grid place-items-center font-display text-[22px] font-semibold">
                    {formatAmount(spent, currency)}
                  </span>
                </div>
              )}
              <SectionTitle>Paid by</SectionTitle>
              <ul>
                {totals.map((t) => (
                  <li key={t.payerKey} className="flex min-h-[46px] items-center gap-3 px-1">
                    <span
                      aria-hidden
                      className="size-3 shrink-0 rounded"
                      style={{ background: colorOf.get(t.payerKey) }}
                    />
                    <span className="min-w-0 flex-1 truncate text-[17px]">{t.label}</span>
                    <span className="font-semibold">{formatAmount(t.amount, currency)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Screen>
  );
}
