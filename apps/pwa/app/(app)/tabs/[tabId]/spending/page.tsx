import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { ChartColumn } from "lucide-react";
import { ChipRow } from "@/components/choice";
import { EmptyState } from "@/components/empty-state";
import { Face } from "@/components/face";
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
  buildSpendingByPerson,
  buildTabExpensesChartData,
} from "@/lib/tab-expenses-chart-data";
import type { TabExpensesChartRange } from "@/lib/tab-expenses-chart-range";
import { cn } from "@/lib/utils";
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

  const { data, payers, people } = useMemo(() => {
    const member = (id: string) => ({ id, name: findPerson(id)?.name ?? "Someone who left" });
    const list = expenses ?? [];
    const chart = buildTabExpensesChartData(list, userId, member, tab?.participants, range);
    return {
      ...chart,
      people: buildSpendingByPerson(
        list,
        userId,
        member,
        tab?.participants,
        chart.payers,
        range,
      ),
    };
  }, [expenses, userId, findPerson, tab?.participants, range]);
  const spent = people.reduce((sum, p) => sum + p.paid, 0);
  const share = people.find((p) => p.id === userId)?.share ?? 0;
  const spentText = formatAmount(spent, currency);

  const config = useMemo(
    (): ChartConfig =>
      Object.fromEntries(payers.map((p) => [p.key, { label: p.label, color: p.color }])),
    [payers],
  );
  const tooltip = (
    <ChartTooltip
      filterNull
      content={(props) => (
        <ChartTooltipContent
          {...props}
          nameKey="dataKey"
          formatter={(value, name, item) => {
            const amount = Number(value);
            if (!amount) return null;
            const key = String((item as { dataKey?: unknown }).dataKey ?? name);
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
          <dl className="px-1 pt-2" aria-live="polite">
            <dt className="text-sm text-muted-foreground">
              {tab.isDirect ? "You two spent" : "Group spent"}
            </dt>
            <dd
              className={cn(
                "font-display font-semibold leading-tight [overflow-wrap:anywhere]",
                spentText.length <= 14 ? "text-[36px]" : "text-[28px]",
              )}
            >
              {spentText}
            </dd>
            <div className="flex flex-wrap items-baseline gap-x-1.5 pt-1">
              <dt className="text-muted-foreground">Your share</dt>
              <dd>
                <span className="font-semibold">{formatAmount(share, currency)}</span>
                {spent > 0 && (
                  <span className="text-muted-foreground"> ({percent(share, spent)})</span>
                )}
              </dd>
            </div>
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
                  {tooltip}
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
              <SectionTitle>Who paid</SectionTitle>
              <ul>
                {people.map((p) => (
                  <li key={p.key} className="flex items-center gap-3 px-1 py-2.5">
                    <Face person={findPerson(p.id)?.person ?? { id: p.id, name: p.label }} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate text-[17px]">{p.label}</span>
                        <span className="shrink-0 font-semibold">
                          {formatAmount(p.paid, currency)}
                        </span>
                      </div>
                      <div aria-hidden className="my-1.5 h-2 overflow-hidden rounded-full bg-card">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${(p.paid / spent) * 100}%`, background: p.color }}
                        />
                      </div>
                      <div className="flex flex-wrap justify-between gap-x-3 text-sm text-muted-foreground">
                        <span>Paid {percent(p.paid, spent)}</span>
                        <span>Share {formatAmount(p.share, currency)}</span>
                      </div>
                    </div>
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

function percent(part: number, whole: number): string {
  const value = (part / whole) * 100;
  return value > 0 && value < 1 ? "under 1%" : `${Math.round(value)}%`;
}
