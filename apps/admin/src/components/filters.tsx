import { useEffect, useRef, useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function Filters({ children, onReset }: { children: ReactNode; /** Shown while a filter is set. */ onReset?: () => void }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {children}
      {onReset && (
        <Button variant="ghost" size="sm" onClick={onReset}>
          <X /> Clear filters
        </Button>
      )}
    </div>
  );
}

/** Waits for a pause in typing. "/" focuses it from anywhere on the page. */
export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string | undefined;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  const [draft, setDraft] = useState(value ?? "");
  const latest = useRef(onChange);
  latest.current = onChange;
  const sent = useRef(value ?? "");

  // The URL changed for another reason (Back, Clear filters).
  useEffect(() => {
    if ((value ?? "") !== sent.current) {
      sent.current = value ?? "";
      setDraft(value ?? "");
    }
  }, [value]);

  useEffect(() => {
    const next = draft.trim();
    if (next === sent.current) return;
    const t = setTimeout(() => {
      sent.current = next;
      latest.current(next);
    }, 250);
    return () => clearTimeout(t);
  }, [draft]);

  return (
    <div className="relative w-full sm:w-72">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        data-page-search
        aria-label={placeholder}
        placeholder={placeholder}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            if (draft) setDraft("");
            else e.currentTarget.blur();
          }
        }}
        className="pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden"
      />
      {draft && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => setDraft("")}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

const ANY = "any";

/** `any` names the unfiltered choice, e.g. "All currencies". */
export function SelectFilter<T extends string>({
  label,
  any,
  value,
  options,
  onChange,
}: {
  label: string;
  any: string;
  value: T | undefined;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T | undefined) => void;
}) {
  return (
    <Select value={value ?? ANY} onValueChange={(v) => onChange(v === ANY ? undefined : (v as T))}>
      <SelectTrigger aria-label={label} className={cn("w-auto", value && "border-ring")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ANY}>{any}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const localDay = (daysBack: number) => {
  const d = new Date();
  d.setDate(d.getDate() - daysBack);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const PRESETS = [
  { value: "0", label: "Today" },
  { value: "6", label: "Last 7 days" },
  { value: "29", label: "Last 30 days" },
  { value: "89", label: "Last 90 days" },
];

export function DateFilter({
  label,
  from,
  to,
  onChange,
}: {
  /** What the date is of, e.g. "Added". */
  label: string;
  from: string | undefined;
  to: string | undefined;
  onChange: (range: { from: string | undefined; to: string | undefined }) => void;
}) {
  const preset = from && !to ? PRESETS.find((p) => localDay(Number(p.value)) === from)?.value : undefined;
  const [custom, setCustom] = useState(false);
  const showDates = custom || (!!(from || to) && !preset);
  return (
    <>
      <Select
        value={showDates ? "custom" : (preset ?? ANY)}
        onValueChange={(v) => {
          setCustom(v === "custom");
          if (v === ANY) onChange({ from: undefined, to: undefined });
          else if (v !== "custom") onChange({ from: localDay(Number(v)), to: undefined });
        }}
      >
        <SelectTrigger aria-label={label} className={cn("w-auto", (from || to) && "border-ring")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>{label} any time</SelectItem>
          {PRESETS.map((p) => (
            <SelectItem key={p.value} value={p.value}>
              {p.label}
            </SelectItem>
          ))}
          <SelectItem value="custom">Pick dates</SelectItem>
        </SelectContent>
      </Select>
      {showDates && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Input
            type="date"
            aria-label={`${label} from`}
            className="w-auto"
            value={from ?? ""}
            max={to}
            onChange={(e) => onChange({ from: e.target.value || undefined, to })}
          />
          to
          <Input
            type="date"
            aria-label={`${label} until`}
            className="w-auto"
            value={to ?? ""}
            min={from}
            onChange={(e) => onChange({ from, to: e.target.value || undefined })}
          />
        </div>
      )}
    </>
  );
}

/** A filter that came from a link, like one person's expenses. */
export function ActiveFilter({ children, onRemove }: { children: ReactNode; onRemove: () => void }) {
  return (
    <span className="inline-flex h-10 max-w-full items-center gap-1 rounded-full bg-quiet pl-4 pr-1 text-sm text-quiet-foreground">
      <span className="truncate">{children}</span>
      <Button variant="ghost" size="icon-sm" aria-label="Remove filter" onClick={onRemove}>
        <X />
      </Button>
    </span>
  );
}

/** One choice out of a few, as pills. */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: ReactNode }>;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-full bg-card p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-link",
            o.value === value ? "bg-quiet text-quiet-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const RANGES = [
  { value: 7, label: "7 days" },
  { value: 30, label: "30 days" },
  { value: 90, label: "90 days" },
  { value: 365, label: "1 year" },
];
