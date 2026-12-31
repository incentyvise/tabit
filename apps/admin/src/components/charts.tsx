import type { ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format, parseISO } from "date-fns";
import { fmtNumber } from "@/lib/format";

/** `color` is a token, such as "var(--primary)". At most three series: primary, positive, warning. */
export type Series = { key: string; label: string; color: string };

const axis = { tick: { fontSize: 12, fill: "var(--muted-foreground)" }, tickLine: false, axisLine: false } as const;

function dayLabel(value: string, pattern = "d MMM") {
  const d = parseISO(value);
  return Number.isNaN(d.getTime()) ? value : format(d, pattern);
}

function ChartTooltip({
  active,
  payload,
  label,
  series,
  week,
}: {
  active?: boolean;
  payload?: Array<{ dataKey?: unknown; value?: unknown }>;
  label?: unknown;
  series: Series[];
  week?: boolean;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-field-border bg-popover px-3 py-2 text-[13px] shadow-xl">
      <div className="mb-1 text-muted-foreground">
        {week ? "Week of " : ""}
        {dayLabel(String(label), "EEE d MMM yyyy")}
      </div>
      {series.map((s) => (
        <div key={s.key} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: s.color }} />
          <span className="flex-1">{s.label}</span>
          <span className="pl-4 font-medium tabular-nums">
            {fmtNumber(Number(payload.find((p) => p.dataKey === s.key)?.value ?? 0))}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ series }: { series: Series[] }) {
  return (
    <div className="flex flex-wrap gap-4 text-[13px] text-soft">
      {series.map((s) => (
        <span key={s.key} className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: s.color }} /> {s.label}
        </span>
      ))}
    </div>
  );
}

type ChartProps<T> = { data: T[]; series: Series[]; height?: number; week?: boolean; label: string };

function Frame({ label, height, children }: { label: string; height: number; children: ReactNode }) {
  return (
    <div role="img" aria-label={label} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        {children as React.ReactElement}
      </ResponsiveContainer>
    </div>
  );
}

/** A trend over days or weeks. */
export function TrendChart<T extends { day: string }>({ data, series, height = 180, week, label }: ChartProps<T>) {
  return (
    <Frame label={label} height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="day" tickFormatter={(v: string) => dayLabel(v)} minTickGap={32} {...axis} />
        <YAxis allowDecimals={false} {...axis} />
        <Tooltip
          cursor={{ stroke: "var(--field-border)" }}
          isAnimationActive={false}
          content={(p) => (
            <ChartTooltip active={p.active} payload={p.payload as never} label={p.label} series={series} week={week} />
          )}
        />
        {series.map((s) => (
          <Area
            key={s.key}
            type="linear"
            dataKey={s.key}
            name={s.label}
            stroke={s.color}
            strokeWidth={2}
            fill={s.color}
            fillOpacity={0.1}
            activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        ))}
      </AreaChart>
    </Frame>
  );
}

/** Counts per day, stacked when there is more than one series. */
export function DailyBars<T extends { day: string }>({ data, series, height = 200, week, label }: ChartProps<T>) {
  return (
    <Frame label={label} height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }} barCategoryGap="20%">
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="day" tickFormatter={(v: string) => dayLabel(v)} minTickGap={32} {...axis} />
        <YAxis allowDecimals={false} {...axis} />
        <Tooltip
          cursor={{ fill: "var(--border-subtle)" }}
          isAnimationActive={false}
          content={(p) => (
            <ChartTooltip active={p.active} payload={p.payload as never} label={p.label} series={series} week={week} />
          )}
        />
        {series.map((s, i) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            name={s.label}
            stackId="a"
            fill={s.color}
            maxBarSize={24}
            // The gap between stacked parts.
            stroke="var(--card)"
            strokeWidth={series.length > 1 ? 1 : 0}
            radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </Frame>
  );
}
