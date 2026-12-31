import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { z } from "zod";
import { orpc, type AdminData } from "@/lib/orpc";
import { fmtNumber, fmtPercent, plural } from "@/lib/format";
import { splitType } from "@/lib/labels";
import { number, validate } from "@/lib/list-search";
import { BarList, Empty, ErrorState, PageHeader, Section } from "@/components/common";
import { RANGES, Segmented } from "@/components/filters";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_admin/growth")({
  validateSearch: validate(z.object({ days: number })),
  component: GrowthPage,
});

const EVER = 0;
const OPTIONS = [...RANGES, { value: EVER, label: "Ever" }];
const WEEKS = 10;

function GrowthPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const days = OPTIONS.some((o) => o.value === search.days) ? search.days! : 90;
  const funnel = useQuery({
    ...orpc.growth.funnel.queryOptions({ input: { days: days || null } }),
    placeholderData: keepPreviousData,
  });
  const breakdowns = useQuery({
    ...orpc.growth.breakdowns.queryOptions({ input: { days: days || 365 } }),
    placeholderData: keepPreviousData,
  });
  const retention = useQuery(orpc.growth.retention.queryOptions({ input: { weeks: WEEKS } }));
  const failed = [funnel, breakdowns, retention].find((q) => q.isError && !q.data);

  return (
    <>
      <PageHeader
        title="Growth"
        description="Whether new people get going, and come back."
        actions={
          <Segmented
            label="Period"
            value={days}
            options={OPTIONS}
            onChange={(d) => void navigate({ search: { days: d === 90 ? undefined : d }, replace: true })}
          />
        }
      />
      {failed ? (
        <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />
      ) : (
        <div className="space-y-4">
          <Section
            title="First steps"
            description={
              days ? `What people who signed up in the last ${days} days have done since` : "What everyone has done since signing up"
            }
          >
            {funnel.data ? <Funnel data={funnel.data} /> : <Skeleton className="h-56" />}
          </Section>

          <Section
            title="Coming back"
            description="Of the people who signed up in a week, how many changed something in a tab in each week after"
            flush
          >
            {retention.data ? <Retention rows={retention.data} /> : <Skeleton className="m-5 h-56" />}
          </Section>

          <div className="grid gap-4 md:grid-cols-2">
            {(
              [
                ["How expenses are added", "via", String, true],
                ["How they are split", "splitTypes", splitType, true],
                ["Users by currency", "currencies", String, false],
                ["Groups by size", "tabSizes", String, false],
              ] as const
            ).map(([title, key, label, dated]) => {
              const items = breakdowns.data?.[key];
              const total = items?.reduce((sum, i) => sum + i.count, 0) ?? 0;
              return (
                <Section
                  key={key}
                  title={title}
                  description={!dated ? "Today" : days ? `Last ${days} days` : "Last year"}
                >
                  {items ? (
                    <BarList
                      format={fmtNumber}
                      items={items.map((i) => ({
                        name: label(i.name),
                        key: i.name,
                        value: i.count,
                        hint: fmtPercent(i.count, total),
                      }))}
                    />
                  ) : (
                    <Skeleton className="h-32" />
                  )}
                </Section>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

function Funnel({ data }: { data: AdminData["growth"]["funnel"] }) {
  if (data.signedUp === 0) return <Empty>Nobody signed up in this period.</Empty>;
  const h = data.medianHoursToFirstExpense;
  const steps: Array<[string, number]> = [
    ["Signed up", data.signedUp],
    ["Filled in their profile", data.profileComplete],
    ["Joined a tab", data.joinedTab],
    ["Added an expense", data.firstExpense],
    ["Added five expenses", data.fiveExpenses],
    ["Settled up", data.settledUp],
  ];
  return (
    <>
      <BarList
        format={fmtNumber}
        items={steps.map(([name, value]) => ({ name, value, hint: fmtPercent(value, data.signedUp) }))}
      />
      {h != null && (
        <p className="mt-4 text-sm text-muted-foreground">
          Half of those who added an expense did it within{" "}
          <span className="text-foreground">
            {h < 1
              ? plural(Math.max(1, Math.round(h * 60)), "minute")
              : h < 48
                ? plural(Math.round(h), "hour")
                : plural(Math.round(h / 24), "day")}
          </span>{" "}
          of signing up.
        </p>
      )}
    </>
  );
}

function Retention({ rows: weeks }: { rows: AdminData["growth"]["retention"] }) {
  // Oldest first: weeks before the first sign-up have nothing to show.
  const rows = weeks.slice(weeks.findIndex((r) => r.size > 0));
  if (weeks.every((r) => r.size === 0)) return <Empty>Nobody signed up in the last {WEEKS} weeks.</Empty>;
  return (
    <div className="overflow-x-auto pb-4">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[13px] text-muted-foreground">
            <th scope="col" className="whitespace-nowrap py-2 pl-5 pr-3 text-left font-medium">
              Signed up in the week of
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              People
            </th>
            {Array.from({ length: Math.max(...rows.map((r) => r.active.length)) }, (_, i) => (
              <th key={i} scope="col" className="min-w-14 px-1 py-2 text-center font-medium">
                {i === 0 ? "Same" : `+${i}`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.week}>
              <th scope="row" className="whitespace-nowrap py-1 pl-5 pr-3 text-left font-normal">
                {format(parseISO(r.week), "d MMM")}
              </th>
              <td className="px-3 py-1 text-right tabular-nums">{r.size}</td>
              {r.active.map((n, i) => {
                const share = r.size ? n / r.size : 0;
                return (
                  <td key={i} className="p-0.5 last:pr-5">
                    {r.size > 0 && (
                      <div
                        title={`${n} of ${r.size}`}
                        className="rounded-md py-1.5 text-center text-xs tabular-nums"
                        // One hue, stronger with the share. Kept light enough for the text on it.
                        style={{
                          background: `color-mix(in srgb, var(--primary) ${Math.round(share * 55)}%, var(--border-subtle))`,
                        }}
                      >
                        {fmtPercent(n, r.size)}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
