import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronRight, CircleCheck, XCircle } from "lucide-react";
import { z } from "zod";
import { orpc } from "@/lib/orpc";
import { displayName, fmtCompact, fmtMoney, fmtNumber, plural } from "@/lib/format";
import { number, validate } from "@/lib/list-search";
import { DailyBars, Legend, TrendChart, type Series } from "@/components/charts";
import { Empty, ErrorState, LoadingBlock, PageHeader, Section, Stat, StatGrid, Time } from "@/components/common";
import { RANGES, Segmented } from "@/components/filters";
import { PersonAvatar } from "@/components/person";
import { RefreshButton } from "@/components/refresh";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_admin/")({
  validateSearch: validate(z.object({ days: number })),
  component: OverviewPage,
});

const LEDGER: Series[] = [
  { key: "expenses", label: "Expenses", color: "var(--primary)" },
  { key: "settlements", label: "Payments", color: "var(--positive)" },
];
const ACTIVE: Series[] = [{ key: "activeUsers", label: "Active users", color: "var(--primary)" }];
const SIGNUPS: Series[] = [{ key: "signups", label: "New users", color: "var(--primary)" }];

function OverviewPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const days = RANGES.some((r) => r.value === search.days) ? search.days! : 30;
  const overview = useQuery({
    ...orpc.overview.queryOptions({ input: { days } }),
    placeholderData: keepPreviousData,
  });
  const series = useQuery({
    ...orpc.timeseries.queryOptions({ input: { days } }),
    placeholderData: keepPreviousData,
  });

  const header = (
    <PageHeader
      title="Overview"
      actions={
        <>
          <Segmented
            label="Period"
            value={days}
            options={RANGES}
            onChange={(d) => void navigate({ search: { days: d === 30 ? undefined : d }, replace: true })}
          />
          <RefreshButton query={overview} />
        </>
      }
    />
  );
  if (overview.isError && !overview.data) {
    return (
      <>
        {header}
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      </>
    );
  }
  if (!overview.data) {
    return (
      <>
        {header}
        <LoadingBlock />
      </>
    );
  }
  const { metrics, totals, volumeByCurrency, recentSignups, attention } = overview.data;

  const week = series.data?.unit === "week";
  const approx = volumeByCurrency.reduce((sum, v) => sum + (v.approxUsd ?? 0), 0);

  return (
    <>
      {header}
      <div className="space-y-4">
        <Section title="Needs attention" flush={attention.length > 0}>
          {attention.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-soft">
              <CircleCheck className="size-4 text-positive-text" /> Nothing right now.
            </p>
          ) : (
            <ul className="divide-y divide-border-subtle">
              {attention.map((a) => (
                <li key={a.id}>
                  <Link to={a.to} className="flex items-center gap-3 px-5 py-3 hover:bg-foreground/4">
                    {a.severity === "error" ? (
                      <XCircle className="size-5 shrink-0 text-danger-text" aria-label="Error" />
                    ) : (
                      <AlertTriangle className="size-5 shrink-0 text-negative-text" aria-label="Warning" />
                    )}
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block font-medium">{a.title}</span>
                      <span className="block truncate text-muted-foreground">{a.detail}</span>
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <StatGrid>
          <Stat label="New users" value={fmtNumber(metrics.newUsers.value)} compare={metrics.newUsers} />
          <Stat
            label="Active users"
            value={fmtNumber(metrics.activeUsers.value)}
            compare={metrics.activeUsers}
          />
          <Stat label="Expenses" value={fmtNumber(metrics.expenses.value)} compare={metrics.expenses} />
          <Stat label="Payments" value={fmtNumber(metrics.settlements.value)} compare={metrics.settlements} />
          <Stat label="New tabs" value={fmtNumber(metrics.newTabs.value)} compare={metrics.newTabs} />
          <Stat label="AI calls" value={fmtNumber(metrics.aiCalls.value)} compare={metrics.aiCalls} />
        </StatGrid>

        <div className="grid gap-4 lg:grid-cols-2">
          <Section
            title="Expenses and payments"
            description={week ? "Per week" : "Per day"}
            actions={<Legend series={LEDGER} />}
            className="lg:col-span-2"
          >
            {series.data ? (
              <DailyBars data={series.data.points} series={LEDGER} week={week} label="Expenses and payments over time" />
            ) : (
              <Skeleton className="h-[200px]" />
            )}
          </Section>
          <Section title="Active users" description="People who changed something in a tab">
            {series.data ? (
              <TrendChart data={series.data.points} series={ACTIVE} week={week} label="Active users over time" />
            ) : (
              <Skeleton className="h-[180px]" />
            )}
          </Section>
          <Section title="New users" description={week ? "Per week" : "Per day"}>
            {series.data ? (
              <DailyBars data={series.data.points} series={SIGNUPS} week={week} height={180} label="New users over time" />
            ) : (
              <Skeleton className="h-[180px]" />
            )}
          </Section>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Section
            title="Newest users"
            className="lg:col-span-2"
            flush
            actions={
              <Button asChild variant="ghost" size="sm">
                <Link to="/users">All users</Link>
              </Button>
            }
          >
            {recentSignups.length === 0 ? (
              <Empty>Nobody has signed up yet.</Empty>
            ) : (
              <ul className="pb-2">
                {recentSignups.map((u) => (
                  <li key={u.id}>
                    <Link
                      to="/users/$userId"
                      params={{ userId: u.id }}
                      className="flex items-center gap-3 px-5 py-2 text-sm hover:bg-foreground/4"
                    >
                      <PersonAvatar id={u.id} pictureId={u.pictureId} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{displayName(u)}</span>
                        <span className="block truncate text-xs text-muted-foreground">{u.email}</span>
                      </span>
                      <span className="hidden text-muted-foreground sm:block">
                        {u.expenseCount ? plural(u.expenseCount, "expense") : "No expenses yet"}
                      </span>
                      <Time value={u.createdAt} className="w-28 text-right text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <div className="space-y-4">
            <Section
              title="Money added"
              description={approx > 0 ? `About ${fmtMoney(approx, "USD")} in all` : undefined}
            >
              {volumeByCurrency.length === 0 ? (
                <p className="text-sm text-muted-foreground">No expenses in this period.</p>
              ) : (
                <ul className="space-y-2.5 text-sm">
                  {volumeByCurrency.slice(0, 8).map((v) => (
                    <li key={v.currency} className="flex items-baseline justify-between gap-3">
                      <Link
                        to="/expenses"
                        search={{ currency: v.currency }}
                        className="font-medium hover:underline"
                      >
                        {fmtMoney(v.total, v.currency)}
                      </Link>
                      <span className="text-muted-foreground">{plural(v.count, "expense")}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title="All time">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                {(
                  [
                    ["Users", totals.users],
                    ["Group tabs", totals.groupTabs],
                    ["Friend tabs", totals.directTabs],
                    ["Expenses", totals.expenses],
                    ["Payments", totals.settlements],
                    ["Repeating, active", totals.activeRules],
                    ["Users with push", totals.pushUsers],
                    ["Users with apps", totals.appUsers],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="font-display text-xl font-semibold" title={fmtNumber(value)}>
                      {fmtCompact(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            </Section>
          </div>
        </div>
      </div>
    </>
  );
}
