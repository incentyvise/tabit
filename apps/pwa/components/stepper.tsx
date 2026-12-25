import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";

/** A small whole number: minus and plus, or type it. */
export function Stepper({
  value,
  onChange,
  min = 1,
  max = 999,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label: string;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const button =
    "grid size-11 shrink-0 place-items-center rounded-full bg-quiet text-quiet-foreground active:scale-95 focus-visible:outline-2 focus-visible:outline-link disabled:opacity-40";
  return (
    <span className="flex items-center gap-1" role="group" aria-label={label}>
      <button
        type="button"
        aria-label="Fewer"
        className={button}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus size={18} />
      </button>
      <input
        inputMode="numeric"
        aria-label={label}
        value={text}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, String(max).length);
          setText(digits);
          const n = Number(digits);
          if (digits && n >= min && n <= max) onChange(n);
        }}
        onBlur={() => setText(String(value))}
        className="h-11 w-12 rounded-xl bg-transparent text-center font-semibold focus-visible:outline-2 focus-visible:outline-link"
      />
      <button
        type="button"
        aria-label="More"
        className={button}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus size={18} />
      </button>
    </span>
  );
}
