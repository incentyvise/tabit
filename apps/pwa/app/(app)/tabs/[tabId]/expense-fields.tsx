import type { ReactNode } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Repeat2,
  SplitSquareHorizontal,
} from "lucide-react";
import { getCurrency } from "shared";
import { CurrencyPicker } from "@/components/currency-picker";
import { DateSheet } from "@/components/date-sheet";
import { Face } from "@/components/face";
import { PersonSheet } from "@/components/person-sheet";
import { RepeatSheet } from "@/components/repeat-sheet";
import { SplitSheet } from "@/components/split-sheet";
import { dayLabel } from "@/lib/activity-days";
import { formatAmount } from "@/lib/format-amount";
import { currencyDecimals } from "@/lib/number-pad";
import { scheduleLabel } from "@/lib/repeat";
import { splitLabel } from "@/lib/split";
import { cn } from "@/lib/utils";
import type { ExpenseEditor } from "./use-expense-editor";

/** Everyone in the tab; tap a face to leave them out or put them back. */
export function FacePicker({
  editor,
  size = 58,
  className,
}: {
  editor: ExpenseEditor;
  size?: number;
  className?: string;
}) {
  const { people, participantIds, togglePerson, shareOf, edits } = editor;
  return (
    <div
      role="group"
      aria-label="Split between"
      className={cn("flex flex-wrap justify-center gap-y-2 px-1.5 pb-2 pt-3", className)}
    >
      {people.map((p) => {
        const on = participantIds.includes(p.participantId);
        const share = shareOf(p);
        return (
          <button
            key={p.participantId}
            type="button"
            aria-pressed={on}
            aria-label={`Include ${p.name}`}
            onClick={() => togglePerson(p.participantId)}
            className="grid w-1/4 max-w-24 min-w-0 justify-items-center rounded-2xl px-0.5 py-1.5 text-center focus-visible:outline-2 focus-visible:outline-link"
          >
            <Face
              person={p.person}
              size={size}
              className={cn(
                "mb-[9px] ring-3 ring-offset-3 transition-all",
                on
                  ? "ring-primary ring-offset-[color:var(--under,var(--background))]"
                  : "scale-[0.82] opacity-35 ring-transparent ring-offset-transparent grayscale",
              )}
            />
            <span className="w-full truncate text-[15px] font-semibold leading-tight">
              {p.name}
            </span>
            <span className="min-h-[1.3em] text-sm leading-snug text-soft">
              {!on ? "Not in" : share !== null ? formatAmount(share, edits.currency) : ""}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function DetailRow({
  icon,
  label,
  value,
  onClick,
}: {
  icon: ReactNode;
  label: ReactNode;
  value?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-link"
    >
      <span className="grid w-[26px] shrink-0 place-items-center text-soft">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {value && <span className="shrink-0 text-muted-foreground">{value}</span>}
      <ChevronRight size={18} className="shrink-0 text-muted-foreground" />
    </button>
  );
}

/** Payer, day and split as rows. For pages with room for them. */
export function DetailRows({
  editor,
  repeat = false,
}: {
  editor: ExpenseEditor;
  repeat?: boolean;
}) {
  const { payer, edits, sheets, participantIds, people, openRepeat } = editor;
  return (
    <div className="divide-y divide-white/8">
      <DetailRow
        icon={payer && <Face person={payer.person} size={26} />}
        label={payer ? `${payer.name} paid` : "Who paid?"}
        onClick={sheets.payer.show}
      />
      <DetailRow
        icon={<CalendarDays size={22} />}
        label={dayLabel(edits.date)}
        onClick={sheets.date.show}
      />
      <DetailRow
        icon={<SplitSquareHorizontal size={22} />}
        label={`Split ${splitLabel(edits.split).toLowerCase()}`}
        value={
          participantIds.length === people.length && people.length > 2
            ? `All ${participantIds.length}`
            : `${participantIds.length} ${participantIds.length === 1 ? "person" : "people"}`
        }
        onClick={sheets.split.show}
      />
      {repeat && (
        <DetailRow
          icon={<Repeat2 size={22} />}
          label={edits.repeat ? scheduleLabel(edits.repeat.schedule) : "Repeat"}
          value={edits.repeat ? undefined : "Off"}
          onClick={openRepeat}
        />
      )}
    </div>
  );
}

/** Amount as a text field, for pages that scroll instead of having number keys. */
export function AmountInput({
  editor,
  className,
}: {
  editor: ExpenseEditor;
  className?: string;
}) {
  const { edits, update } = editor;
  const decimals = currencyDecimals(edits.currency);
  return (
    <label className={cn("flex min-w-0 items-center font-display font-semibold", className)}>
      <span aria-hidden>{getCurrency(edits.currency)?.symbol ?? edits.currency}</span>
      <input
        aria-label="Amount"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        value={edits.amount}
        onChange={(e) => {
          const text = e.target.value.replace(",", ".");
          if (!/^\d{0,9}(\.\d*)?$/.test(text)) return;
          if ((text.split(".")[1]?.length ?? 0) > decimals) return;
          if (decimals === 0 && text.includes(".")) return;
          update({ amount: text });
        }}
        className="w-full min-w-0 bg-transparent placeholder:text-white/45 focus:outline-none"
      />
    </label>
  );
}

const chip =
  "inline-flex h-11 max-w-full items-center gap-1.5 rounded-full bg-card px-3 text-[15px] font-medium text-soft active:scale-95 focus-visible:outline-2 focus-visible:outline-link [&_svg]:size-4 [&_svg]:shrink-0";

/** The same as chips, so the amount keys fit below. */
export function DetailChips({ editor }: { editor: ExpenseEditor }) {
  const { payer, edits, sheets, openRepeat } = editor;
  return (
    <div className="flex flex-wrap justify-center gap-1.5 px-3.5 pb-2 pt-0.5">
      <button type="button" className={chip} onClick={sheets.payer.show}>
        {payer && <Face person={payer.person} size={22} />}
        <span className="truncate">{payer ? `${payer.name} paid` : "Who paid?"}</span>
      </button>
      <button type="button" className={chip} onClick={sheets.date.show}>
        {dayLabel(edits.date)}
      </button>
      <button type="button" className={chip} onClick={sheets.split.show}>
        {splitLabel(edits.split)}
      </button>
      <button
        type="button"
        className={cn(chip, edits.repeat && "bg-secondary text-white")}
        onClick={openRepeat}
      >
        <Repeat2 />
        <span className="truncate">
          {edits.repeat ? scheduleLabel(edits.repeat.schedule) : "Repeat"}
        </span>
      </button>
    </div>
  );
}

export function CurrencyButton({
  editor,
  className,
}: {
  editor: ExpenseEditor;
  className?: string;
}) {
  const { edits, sheets } = editor;
  return (
    <button
      type="button"
      aria-label={`Currency: ${edits.currency}. Change`}
      onClick={sheets.currency.show}
      className={cn(
        "flex h-11 items-center gap-1 rounded-full px-2.5 text-sm font-semibold text-soft focus-visible:outline-2 focus-visible:outline-link",
        className,
      )}
    >
      {edits.currency} <ChevronDown size={14} />
    </button>
  );
}

/** What went wrong, or what a foreign amount comes to in the tab. */
export function AmountNote({
  editor,
  className,
}: {
  editor: ExpenseEditor;
  className?: string;
}) {
  const { error, foreign, fx, view, total } = editor;
  return (
    <div aria-live="polite" className={className}>
      {error ? (
        <p role="alert" className="flex items-start justify-center gap-1.5 text-negative-label">
          <CircleAlert size={18} className="mt-0.5 shrink-0" /> {error}
        </p>
      ) : foreign && total !== null ? (
        <p className="text-center text-sm text-muted-foreground">
          {fx.fxPreview
            ? `About ${formatAmount(fx.fxPreview.amountTab, fx.fxPreview.tabCurrency)} in this tab`
            : fx.fxPreviewLoading
              ? "Converting…"
              : `Converted to ${view.currency} for this tab`}
        </p>
      ) : null}
    </div>
  );
}

/** Every sheet the fields open. Render once per editor. */
export function ExpenseSheets({
  editor,
  repeat = false,
}: {
  editor: ExpenseEditor;
  /** Only while adding: later on the repeat has its own page. */
  repeat?: boolean;
}) {
  const { view, people, edits, update, sheets, payer, participantIds, total, fx } = editor;
  const isEveryone = (ids: string[]) =>
    ids.length === view.current.length && view.current.every((p) => ids.includes(p.participantId));
  return (
    <>
      <PersonSheet
        sheet={sheets.payer}
        title="Who paid?"
        people={people}
        value={payer?.participantId}
        onChange={(payerId) => update({ payerId })}
      />
      <DateSheet
        sheet={sheets.date}
        value={edits.date}
        onChange={(date) => update({ date })}
      />
      <SplitSheet
        sheet={sheets.split}
        people={people}
        included={participantIds}
        config={edits.split}
        total={total}
        currency={edits.currency}
        subtitle={edits.description || view.title}
        onDone={(ids, split) =>
          update({
            participantIds: !split && isEveryone(ids) ? null : ids,
            split,
          })
        }
      />
      <CurrencyPicker
        sheet={sheets.currency}
        title="Paid in another currency?"
        subtitle={`${view.title} is in ${view.currency}`}
        value={edits.currency}
        suggested={[view.currency]}
        notes={{ [view.currency]: "this tab’s currency" }}
        confirm
        onChange={(currency) =>
          // Exact amounts were in the old currency.
          update({ currency, ...(edits.split?.splitType === "custom" ? { split: null } : {}) })
        }
      >
        {editor.foreign && total !== null && (
          <dl className="mb-3 mt-1 flex items-center justify-between gap-3 rounded-3xl bg-card px-5 py-4 text-left">
            <div className="min-w-0">
              <dt className="text-sm text-muted-foreground">Paid</dt>
              <dd className="truncate font-display text-[28px] font-semibold leading-tight">
                {formatAmount(total, edits.currency)}
              </dd>
            </div>
            <div className="min-w-0 text-right">
              <dt className="text-sm text-muted-foreground">Added as</dt>
              <dd className="truncate font-display text-[28px] font-semibold leading-tight">
                {fx.fxPreview
                  ? formatAmount(fx.fxPreview.amountTab, view.currency)
                  : fx.fxPreviewLoading
                    ? "…"
                    : "No rate"}
              </dd>
            </div>
          </dl>
        )}
        {fx.fxPreview && total !== null && editor.foreign && (
          <p className="-mt-1 mb-3 text-center text-sm text-muted-foreground">
            1 {edits.currency} ={" "}
            {(fx.fxPreview.amountTab / total).toLocaleString("en-US", { maximumSignificantDigits: 4 })}{" "}
            {view.currency},{" "}
            {dayLabel(edits.date).replace(/^(Today|Yesterday)$/, (d) => d.toLowerCase())}
          </p>
        )}
      </CurrencyPicker>
      {repeat && (
        <RepeatSheet
          sheet={sheets.repeat}
          value={edits.repeat}
          expenseDate={edits.date}
          subtitle={[edits.description, total !== null && formatAmount(total, edits.currency)]
            .filter(Boolean)
            .join(", ")}
          onDone={(value) => update({ repeat: value })}
        />
      )}
    </>
  );
}
