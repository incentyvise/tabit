import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Check, Copy } from "lucide-react";
import { change, fmtAgo, fmtDate, fmtDateTime, fmtNumber, toDate, type DateLike } from "@/lib/format";
import { status, type Tone } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function PageHeader({
  title,
  documentTitle,
  description,
  leading,
  actions,
}: {
  title: ReactNode;
  /** For the browser tab, when `title` isn't plain text. */
  documentTitle?: string;
  description?: ReactNode;
  leading?: ReactNode;
  actions?: ReactNode;
}) {
  const name = documentTitle ?? (typeof title === "string" ? title : "");
  useEffect(() => {
    document.title = name ? `${name} · Tab Admin` : "Tab Admin";
  }, [name]);
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
      <div className="flex min-w-0 max-w-full items-center gap-4">
        {leading}
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-semibold leading-tight">{title}</h1>
          {description && <div className="mt-1 text-sm text-muted-foreground">{description}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Section({
  title,
  description,
  actions,
  children,
  className,
  flush,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** The content reaches the card's edges, for tables and lists. */
  flush?: boolean;
}) {
  return (
    <Card className={cn("min-w-0 overflow-hidden", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-1 pt-4">
          <div className="min-w-0">
            {title && <h2 className="font-display text-lg font-semibold">{title}</h2>}
            {description && <p className="text-[13px] text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(flush ? "pt-2" : "p-5 pt-3")}>{children}</div>
    </Card>
  );
}

const TONE_TEXT: Record<Tone, string> = {
  neutral: "",
  primary: "text-link",
  positive: "text-positive-text",
  warning: "text-negative-text",
  negative: "text-danger-text",
};

export function Stat({
  label,
  value,
  hint,
  tone = "neutral",
  compare,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  /** Shows how it moved against the period before. */
  compare?: { value: number; previous: number };
}) {
  const moved = compare && change(compare.value, compare.previous);
  return (
    <Card className="min-w-0 px-4 py-3.5">
      <div className="truncate text-[13px] text-muted-foreground">{label}</div>
      <div className={cn("mt-0.5 truncate font-display text-[28px] font-semibold leading-9", TONE_TEXT[tone])}>
        {value}
      </div>
      {compare && (
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          {moved ? (
            <>
              <span className="inline-flex items-center gap-0.5 font-medium text-soft">
                {moved.up ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
                <span className="sr-only">{moved.up ? "Up" : "Down"}</span>
                {moved.percent}%
              </span>
              <span className="truncate">from {fmtNumber(compare.previous)}</span>
            </>
          ) : (
            <span className="truncate">None before that</span>
          )}
        </div>
      )}
      {hint && <div className="truncate text-xs text-muted-foreground">{hint}</div>}
    </Card>
  );
}

export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-3", className)}>{children}</div>
  );
}

const TONE_PILL: Record<Tone, string> = {
  neutral: "bg-foreground/8 text-soft",
  primary: "bg-quiet text-quiet-foreground",
  positive: "bg-positive-panel text-positive-label",
  warning: "bg-negative-text/15 text-negative-text",
  negative: "bg-danger-panel text-danger-text",
};

export function Pill({ children, tone = "neutral", className }: { children: ReactNode; tone?: Tone; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium",
        TONE_PILL[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusPill({ code }: { code: string }) {
  const { label, tone } = status(code);
  return <Pill tone={tone}>{label}</Pill>;
}

/** How long ago, with the exact time in the tooltip. */
export function Time({ value, className, exact }: { value: DateLike; className?: string; exact?: "date" | "datetime" }) {
  const date = toDate(value);
  if (!date) return <span className={cn("text-muted-foreground", className)}>{exact ? "—" : "Never"}</span>;
  return (
    <time
      dateTime={date.toISOString()}
      title={`${fmtDateTime(date)} (${date.toISOString().slice(0, 16).replace("T", " ")} UTC)`}
      className={cn("whitespace-nowrap", className)}
    >
      {exact === "date" ? fmtDate(date) : exact === "datetime" ? fmtDateTime(date) : fmtAgo(date)}
    </time>
  );
}

/** An id to copy. Long ones are cut in the middle of the layout, never in what is copied. */
export function CopyId({ value, label = "id", className }: { value: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      title={`Copy ${label}`}
      onClick={() => void navigator.clipboard.writeText(value).then(() => setCopied(true))}
      className={cn(
        "relative z-10 inline-flex max-w-full items-center gap-1.5 rounded-md font-mono text-xs text-muted-foreground hover:text-foreground",
        className,
      )}
    >
      <span className="truncate">{value}</span>
      {copied ? <Check className="size-3 shrink-0 text-positive-text" /> : <Copy className="size-3 shrink-0" />}
      <span role="status" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}

export function KeyValue({ items }: { items: Array<[label: string, value: ReactNode]> }) {
  return (
    <dl className="grid grid-cols-[minmax(6rem,auto)_minmax(0,1fr)] gap-x-6 gap-y-2.5 text-sm">
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function JsonView({ value }: { value: unknown }) {
  return (
    <pre className="max-h-96 overflow-auto rounded-xl bg-field p-3 font-mono text-xs leading-relaxed text-soft">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-5 py-12 text-center text-sm text-muted-foreground">{children}</div>;
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const code = (error as { code?: string } | null)?.code;
  const message = error instanceof Error ? error.message : String(error);
  return (
    <Card className="flex flex-wrap items-center gap-3 p-5 text-sm">
      <AlertTriangle className="size-5 shrink-0 text-danger-text" />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{code === "NOT_FOUND" ? message : "This didn’t load"}</div>
        <div className="break-words text-muted-foreground">
          {code === "NOT_FOUND" ? "It may have been deleted, or the link is wrong." : message}
        </div>
      </div>
      {onRetry && code !== "NOT_FOUND" && (
        <Button variant="quiet" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </Card>
  );
}

export function LoadingBlock({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-10 w-64" />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-28 rounded-2xl" />
      ))}
    </div>
  );
}

/** Horizontal bars with their numbers, for "how many of each". */
export function BarList({
  items,
  format = String,
}: {
  items: Array<{ name: ReactNode; key?: string; value: number; label?: string; hint?: string }>;
  format?: (n: number) => string;
}) {
  if (items.length === 0) return <Empty>Nothing to count yet.</Empty>;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="space-y-3 text-sm">
      {items.map((item, i) => (
        <li key={item.key ?? i}>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">{item.name}</span>
            <span className="shrink-0 tabular-nums">
              {item.label ?? format(item.value)}
              {item.hint && <span className="ml-2 text-xs text-muted-foreground">{item.hint}</span>}
            </span>
          </div>
          <div className="h-2 rounded-r-[4px] bg-foreground/5">
            <div
              className="h-full rounded-r-[4px] bg-primary"
              style={{ width: `${Math.max((item.value / max) * 100, item.value > 0 ? 1 : 0)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
