import { useEffect } from "react";
import { Delete } from "lucide-react";
import { getCurrency } from "shared";
import { currencyDecimals, pressKey } from "@/lib/number-pad";
import { cn } from "@/lib/utils";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"];

/**
 * Our own amount keys, so the phone's keyboard stays away and the rest of the
 * form stays visible. A physical keyboard works too while no field has focus.
 */
export function NumberPad({
  value,
  onChange,
  currency,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  currency?: string | null;
  className?: string;
}) {
  const decimals = currencyDecimals(currency);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.matches("input, textarea, select, [contenteditable]")) return;
      if (document.querySelector('[role$="dialog"][data-state="open"]')) return;
      const key = e.key === "Backspace" ? "del" : e.key === "," ? "." : e.key;
      if (!KEYS.includes(key)) return;
      e.preventDefault();
      onChange(pressKey(value, key, decimals));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [value, onChange, decimals]);

  return (
    <div className={cn("grid shrink-0 grid-cols-3 px-3", className)}>
      {KEYS.map((key) => (
        <button
          key={key}
          type="button"
          aria-label={key === "del" ? "Delete" : key === "." ? "Decimal point" : key}
          disabled={key === "." && decimals === 0}
          onClick={() => onChange(pressKey(value, key, decimals))}
          className="grid h-12 touch-manipulation place-items-center rounded-2xl font-display text-[25px] font-medium transition-colors short:h-11 active:bg-white/12 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link disabled:invisible"
        >
          {key === "del" ? <Delete size={24} /> : key}
        </button>
      ))}
    </div>
  );
}

/** The amount being typed, with a caret. Falls back to a grey zero. */
export function AmountDisplay({
  value,
  currency,
  caret = true,
  className,
}: {
  value: string;
  currency?: string | null;
  caret?: boolean;
  className?: string;
}) {
  const symbol = getCurrency(currency ?? "USD")?.symbol ?? "";
  const [whole = "", fraction] = value.split(".");
  const grouped = whole ? Number(whole).toLocaleString("en-US") : "0";
  const shown = fraction === undefined ? grouped : `${grouped}.${fraction}`;
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap font-display font-semibold leading-none",
        shown.length > 10 ? "text-[36px]" : shown.length > 7 ? "text-[44px]" : "text-[52px]",
        className,
      )}
    >
      {symbol}
      <span className={cn(!value && "opacity-45")}>{shown}</span>
      {caret && (
        <i
          aria-hidden
          className="ml-1 inline-block h-[0.8em] w-[3px] animate-[caret-blink_1.1s_steps(1)_infinite] rounded-sm bg-[#8c96f0]"
        />
      )}
    </span>
  );
}
