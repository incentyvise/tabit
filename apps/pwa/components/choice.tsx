import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

type Option<T extends string> = { value: T; label: ReactNode };

/** Two to four choices of which one is on, all visible. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly Option<T>[];
  /** Names the group for screen readers. */
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex rounded-3xl bg-card p-1", className)}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className="h-11 min-w-0 flex-1 truncate rounded-full px-1.5 text-[15px] font-medium text-soft transition-colors focus-visible:outline-2 focus-visible:outline-link aria-pressed:bg-primary aria-pressed:text-white"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const chipClass =
  "inline-flex h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-card px-[15px] text-[15px] font-medium text-soft transition-[transform,background-color] active:scale-95 focus-visible:outline-2 focus-visible:outline-link aria-pressed:bg-primary aria-pressed:text-white disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0";

/**
 * Sideways row of filters. Starts away from the left edge, where a swipe always
 * means "back" on iPhone.
 */
export function ChipRow<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly Option<T>[];
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "app-scroll-hide ml-6 flex shrink-0 gap-2 overflow-x-auto py-1 pr-4",
        className,
      )}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={chipClass}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A list to pick one thing from; the current one has a check. */
export function OptionRow({
  title,
  subtitle,
  icon,
  selected,
  onSelect,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className="flex min-h-[58px] w-full items-center gap-3 border-b border-border px-1 py-1.5 text-left transition-colors last:border-0 active:bg-white/6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link"
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-medium leading-snug">{title}</span>
        {subtitle && (
          <span className="block truncate text-sm text-muted-foreground">{subtitle}</span>
        )}
      </span>
      {selected && <Check size={20} className="shrink-0 text-link" />}
    </button>
  );
}
