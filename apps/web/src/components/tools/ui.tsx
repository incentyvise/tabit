import { buttonBase, buttonSize, buttonVariant } from "design/button";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { CURATED_CURRENCIES, formatAmount, getCurrency } from "@shared/currencies";
import { decodeState, digitsOf, encodeState, type Person } from "@/lib/calculators";

const field =
  "w-full min-w-0 rounded-2xl border border-field-border bg-field px-4 min-h-[50px] text-base text-foreground placeholder:text-muted-foreground hover:border-muted-foreground";

export const formatMoney = (minor: number, currency: string) =>
  formatAmount(minor / 10 ** digitsOf(currency), currency);

export const nextId = (rows: { id: number }[]) => Math.max(0, ...rows.map(({ id }) => id)) + 1;

/** The calculator's state, starting from the shared link if the page was opened from one. */
export function useCalculator<State extends { currency: string; people: Person[] }>(example: State) {
  const [state, setState] = useState(example);
  useEffect(() => {
    const shared = decodeState(location.hash, example);
    if (shared) setState(shared);
  }, []);
  const update = (change: Partial<State>) => setState((current) => ({ ...current, ...change }));
  return [state, update] as const;
}

/** Replaces one row in a list. */
export const change = <Row extends { id: number }>(rows: Row[], id: number, patch: Partial<Row>) =>
  rows.map((row) => (row.id === id ? { ...row, ...patch } : row));

export const toggle = (ids: number[], id: number) =>
  ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];

interface TextProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Hides the label visually, for rows where the heading already says it. */
  bare?: boolean;
  number?: boolean;
  suffix?: string;
}

export function TextField({ label, value, onChange, placeholder, bare, number, suffix }: TextProps) {
  return (
    <label class="block min-w-0">
      <span class={bare ? "sr-only" : "mb-1.5 block text-sm font-medium text-soft"}>{label}</span>
      <span class="relative block">
        <input
          class={`${field} ${suffix ? "pr-9" : ""}`}
          value={value}
          onInput={(event) => onChange(event.currentTarget.value)}
          placeholder={placeholder}
          inputMode={number ? "decimal" : undefined}
          maxLength={60}
          autoComplete="off"
        />
        {suffix && <span class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground">{suffix}</span>}
      </span>
    </label>
  );
}

interface SelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  bare?: boolean;
}

export function SelectField({ label, value, onChange, options, bare }: SelectProps) {
  return (
    <label class="block min-w-0">
      <span class={bare ? "sr-only" : "mb-1.5 block text-sm font-medium text-soft"}>{label}</span>
      <select class={field} value={value} onChange={(event) => onChange(event.currentTarget.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}

const currencies = CURATED_CURRENCIES.map((code) => ({ value: code, label: `${code} ${getCurrency(code)!.symbol_native}` }));

export const CurrencyField = ({ value, onChange }: Pick<SelectProps, "value" | "onChange">) => (
  <SelectField label="Currency" value={value} onChange={onChange} options={currencies} />
);

interface ModesProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}

export function Modes({ label, value, onChange, options }: ModesProps) {
  return (
    <fieldset>
      <legend class="sr-only">{label}</legend>
      <div class="flex rounded-full bg-background p-1">
        {options.map((option) => (
          <label
            key={option.value}
            class="flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-full px-2 text-center text-sm font-semibold text-soft hover:text-foreground has-checked:bg-primary has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-link"
          >
            <input
              type="radio"
              class="sr-only"
              name={label}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Who shares a cost. Everyone does until you take them out. */
export function Sharers({ people, names, except, onToggle, what }: {
  people: Person[];
  names: string[];
  except: number[];
  onToggle: (id: number) => void;
  what: string;
}) {
  return (
    <fieldset>
      <legend class="sr-only">Who shares {what}?</legend>
      <div class="flex flex-wrap gap-2">
        {people.map(({ id }, index) => (
          <label
            key={id}
            class="inline-flex min-h-10 cursor-pointer items-center rounded-full border border-border px-4 text-sm text-muted-foreground line-through hover:border-muted-foreground has-checked:border-primary has-checked:bg-primary has-checked:text-white has-checked:no-underline has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-link"
          >
            <input type="checkbox" class="sr-only" checked={!except.includes(id)} onChange={() => onToggle(id)} />
            {names[index]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export const AddButton = ({ onClick, children }: { onClick: () => void; children: ComponentChildren }) => (
  <button
    type="button"
    onClick={onClick}
    class={`${buttonBase} ${buttonVariant.quiet} ${buttonSize.sm} cursor-pointer`}
  >
    {children}
  </button>
);

export const RemoveButton = ({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) => (
  <button
    type="button"
    aria-label={label}
    onClick={onClick}
    disabled={disabled}
    class="size-[50px] shrink-0 cursor-pointer rounded-full text-xl text-muted-foreground hover:bg-secondary hover:text-foreground disabled:invisible"
  >
    ×
  </button>
);

/** Inputs on the left, the answer on the right. */
export const Layout = ({ inputs, result }: { inputs: ComponentChildren; result: ComponentChildren }) => (
  <div class="grid gap-4 lg:grid-cols-[1.35fr_1fr] lg:items-start">
    <div class="min-w-0 space-y-6 rounded-[2rem] bg-card p-5 sm:p-8">{inputs}</div>
    <section aria-label="Result" class="min-w-0 rounded-[2rem] bg-primary p-5 text-white sm:p-8 lg:sticky lg:top-24">
      {result}
    </section>
  </div>
);

export const Heading = ({ children }: { children: ComponentChildren }) => (
  <h2 class="mb-3 text-lg font-semibold">{children}</h2>
);

export const ResultRow = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div class="flex items-baseline justify-between gap-4 border-t border-white/25 py-3">
    <dt class="min-w-0 break-words">
      {label}
      {note && <span class="block text-sm">{note}</span>}
    </dt>
    <dd class="shrink-0 font-semibold">{value}</dd>
  </div>
);

export const Notice = ({ children }: { children: ComponentChildren }) => (
  <p role="status" class="mt-4 rounded-3xl bg-background px-5 py-3 text-sm leading-relaxed">{children}</p>
);

/** Copy a link to this split, or carry on in the app. */
export function Actions({ state, signup, label }: { state: object; signup: string; label: string }) {
  const [status, setStatus] = useState("");
  const copy = async () => {
    const link = `${location.origin}${location.pathname}${encodeState(state)}`;
    try {
      await navigator.clipboard.writeText(link);
      setStatus("Link copied");
    } catch {
      // Copying was blocked: put the link in the address bar instead.
      location.hash = encodeState(state);
      setStatus("Copy the link from the address bar");
    }
    setTimeout(() => setStatus(""), 3000);
  };

  return (
    <div class="mt-6 space-y-3">
      <a
        href={signup}
        class={`${buttonBase} ${buttonVariant.white} ${buttonSize.default} w-full outline-white`}
      >
        {label}
      </a>
      <button
        type="button"
        onClick={copy}
        class={`${buttonBase} ${buttonVariant.panel} ${buttonSize.default} w-full cursor-pointer outline-white`}
      >
        {status || "Copy a link to this split"}
      </button>
      <span class="sr-only" role="status">{status}</span>
    </div>
  );
}
