import { useMemo, useRef, useState } from "react";
import { ArrowRight, CalendarDays, ChevronDown, CircleAlert, Undo2, UserRound } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { CurrencyPicker } from "@/components/currency-picker";
import { DateSheet } from "@/components/date-sheet";
import { Face } from "@/components/face";
import { AmountDisplay, NumberPad } from "@/components/number-pad";
import { PersonSheet } from "@/components/person-sheet";
import { Notice } from "@/components/rows";
import { BackButton, Screen, ScreenFooter } from "@/components/screen";
import { useSheet } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { dayLabel } from "@/lib/activity-days";
import { readDraft, useFormDraft } from "@/lib/form-drafts";
import { formatAmount } from "@/lib/format-amount";
import { localNoon } from "@/lib/format-date";
import { currencyDecimals, fitAmount } from "@/lib/number-pad";
import { balancesQuery } from "@/lib/queries";
import { debtRows } from "@/lib/tab-debts";
import { useExpenseFxPreview } from "@/lib/use-expense-fx-preview";
import { useOnlineStatus } from "@/lib/use-online-status";
import type { TabView } from "./use-tab";

export type PaymentValues = {
  fromParticipantId: string;
  toParticipantId: string;
  /** As typed. */
  amount: string;
  currency: string;
  date: Date;
};

export type PaymentBody = {
  fromUserId: string | null;
  toUserId: string | null;
  fromParticipantId: string;
  toParticipantId: string;
  amount: number;
  currency?: string;
  settlementDate: string;
};

type SavedPayment = Omit<PaymentValues, "date"> & { date: string };

export function toAmountText(amount: number, currency: string): string {
  return amount.toFixed(currencyDecimals(currency));
}

/**
 * One payment between two people, on two faces: who paid, who got it, how much.
 * Used to record one and to edit one.
 */
export function PaymentForm({
  view,
  initial,
  draftKey = null,
  backHref,
  saveLabel,
  onSave,
  suggestAmounts = false,
}: {
  view: TabView;
  initial: PaymentValues;
  /** Keeps a half-filled payment when the phone closes the app. */
  draftKey?: string | null;
  backHref: string;
  saveLabel: string;
  /** Resolves with what went wrong, or null when it was saved. */
  onSave: (body: PaymentBody) => Promise<string | null>;
  /** Fill in what's owed when the people change, until an amount is typed. */
  suggestAmounts?: boolean;
}) {
  const { tab, currency: tabCurrency, userId, findPerson } = view;
  const tabId = tab!.id;
  const online = useOnlineStatus();
  const people = view.people.filter(
    (p) => !p.left || [initial.fromParticipantId, initial.toParticipantId].includes(p.participantId),
  );
  const { data: balances } = useQuery(balancesQuery(tabId));
  const [restored, setRestored] = useState(() => {
    const saved = draftKey ? readDraft<SavedPayment>(draftKey) : null;
    return saved && findPerson(saved.fromParticipantId) && findPerson(saved.toParticipantId)
      ? { ...saved, date: new Date(saved.date) }
      : null;
  });
  /** Null until something is changed, so fresh balances still update the amount. */
  const [edits, setEdits] = useState<PaymentValues | null>(restored);
  const values = edits ?? initial;
  /** What was typed before a currency without cents cut it short. */
  const cut = useRef<{ typed: string; shown: string } | null>(null);
  const [typed, setTyped] = useState(!!restored);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fromSheet = useSheet("payer");
  const toSheet = useSheet("payee");
  const dateSheet = useSheet("date");
  const currencySheet = useSheet("currency");

  const dirty =
    values.fromParticipantId !== initial.fromParticipantId ||
    values.toParticipantId !== initial.toParticipantId ||
    values.amount !== initial.amount ||
    values.currency !== initial.currency ||
    values.date.toDateString() !== initial.date.toDateString();
  useFormDraft(
    draftKey,
    { ...values, date: values.date.toISOString() } satisfies SavedPayment,
    dirty && !saving,
    { label: "Your payment", href: `/tabs/${tabId}/settle/record` },
  );

  const debts = useMemo(() => {
    const { mine, others } = debtRows(balances ?? [], tabCurrency, userId);
    return [...mine, ...others];
  }, [balances, tabCurrency, userId]);
  const owed = (from: string, to: string) =>
    debts.find((d) => d.from.participantId === from && d.to.participantId === to)?.amount ?? 0;

  const { fxPreview, fxPreviewLoading, parsedAmount } = useExpenseFxPreview({
    tabId,
    tabCurrency,
    amount: values.amount,
    currency: values.currency,
    expenseDateMs: values.date.getTime(),
  });

  const from = findPerson(values.fromParticipantId);
  const to = findPerson(values.toParticipantId);
  const owedNow = owed(values.fromParticipantId, values.toParticipantId);

  function update(patch: Partial<PaymentValues>) {
    setError(null);
    if (patch.amount !== undefined) cut.current = null;
    setEdits({ ...values, ...patch });
  }

  function setPeople(fromId: string, toId: string) {
    const suggestion = owed(fromId, toId);
    update({
      fromParticipantId: fromId,
      toParticipantId: toId,
      ...(suggestAmounts && !typed
        ? {
            amount: suggestion > 0 ? toAmountText(suggestion, tabCurrency) : "",
            currency: tabCurrency,
          }
        : {}),
    });
  }

  /** Nobody pays themselves: picking the other side's person swaps the two. */
  function pick(side: "from" | "to", id: string) {
    const { fromParticipantId: a, toParticipantId: b } = values;
    if (side === "from") {
      const usual = debts.find((d) => d.from.participantId === id)?.to.participantId;
      setPeople(id, id === b ? a : (!typed && suggestAmounts && usual) || b);
    } else {
      setPeople(id === a ? b : a, id);
    }
  }

  async function save() {
    if (!from || !to) {
      setError(from ? "Choose who was paid." : "Choose who paid.");
      return;
    }
    if (parsedAmount === null) {
      setError("Enter an amount.");
      return;
    }
    setSaving(true);
    // The balances change with it; what's on screen shouldn't.
    setEdits(values);
    const problem = await onSave({
      fromUserId: from.userId,
      toUserId: to.userId,
      fromParticipantId: from.participantId,
      toParticipantId: to.participantId,
      amount: parsedAmount,
      ...(values.currency !== tabCurrency ? { currency: values.currency } : {}),
      settlementDate: values.date.toISOString(),
    });
    if (problem) {
      setError(problem);
      setSaving(false);
    }
  }

  const face = (p: typeof from, label: string, onClick: () => void) => (
    <button
      type="button"
      aria-label={`${label}: ${p?.name ?? "nobody yet"}. Change`}
      onClick={onClick}
      className="rounded-full ring-4 ring-white/18 transition-transform active:scale-95 focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-white"
    >
      {p ? (
        <Face person={p.person} size={104} />
      ) : (
        <span className="grid size-[104px] place-items-center rounded-full bg-panel">
          <UserRound size={40} />
        </span>
      )}
    </button>
  );
  const chip =
    "inline-flex h-11 items-center gap-1.5 rounded-full bg-panel px-4 text-[15px] font-medium text-white active:scale-95 focus-visible:outline-2 focus-visible:outline-white [&_svg]:size-4";

  return (
    <>
      <Screen
        className="flex flex-col"
        footer={
          <>
            <NumberPad
              value={values.amount}
              currency={values.currency}
              onChange={(amount) => {
                setTyped(true);
                update({ amount });
              }}
            />
            <ScreenFooter>
              {!online && (
                <p className="text-center text-sm text-negative-label">
                  {draftKey
                    ? "You’re offline. It’s kept on this phone until you’re back."
                    : "You’re offline. You can save it when you’re back."}
                </p>
              )}
              <Button size="lg" disabled={saving || !online} onClick={() => void save()}>
                {saving ? "Saving…" : saveLabel}
              </Button>
            </ScreenFooter>
          </>
        }
      >
        <div className="flex min-h-0 flex-[1_0_auto] flex-col rounded-[32px] bg-primary px-[18px] pb-[18px] pt-1 text-center">
          <div className="-mx-3 flex min-h-[46px] [&_button]:text-white">
            <BackButton href={backHref} close />
          </div>
          {restored && (
            <Notice
              icon={Undo2}
              title="We kept your unsaved payment"
              className="mb-3 bg-panel text-left text-white"
              action={
                <Button
                  size="inline"
                  variant="ghost"
                  className="text-white"
                  onClick={() => {
                    setRestored(null);
                    setTyped(false);
                    setEdits(null);
                  }}
                >
                  Start over
                </Button>
              }
            />
          )}
          <h1 className="text-balance font-display text-[30px] font-semibold leading-tight">
            {from && to
              ? `${from.isMe ? "You pay" : `${from.name} pays`} ${to.isMe ? "you" : to.name}`
              : "Who paid whom?"}
          </h1>
          <div className="my-5 flex items-center justify-center gap-5">
            {face(from, "Who paid", fromSheet.show)}
            <button
              type="button"
              aria-label="Swap who paid"
              onClick={() => setPeople(values.toParticipantId, values.fromParticipantId)}
              className="grid size-14 place-items-center rounded-full bg-panel transition-transform active:scale-90 focus-visible:outline-2 focus-visible:outline-white"
            >
              <ArrowRight size={28} />
            </button>
            {face(to, "Who was paid", toSheet.show)}
          </div>
          <AmountDisplay value={values.amount} currency={values.currency} className="self-center" />
          <p className="mt-2 min-h-6 text-primary-label" aria-live="polite">
            {error ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <CircleAlert size={17} /> {error}
              </span>
            ) : values.currency !== tabCurrency ? (
              fxPreview ? (
                `About ${formatAmount(fxPreview.amountTab, fxPreview.tabCurrency)} in this tab`
              ) : fxPreviewLoading ? (
                "Converting…"
              ) : (
                `Converted to ${tabCurrency} for this tab`
              )
            ) : from && to && owedNow > 0 ? (
              `${from.isMe ? "You owe" : `${from.name} owes`} ${formatAmount(owedNow, tabCurrency)} here`
            ) : null}
          </p>
          <div className="mt-3 flex justify-center gap-2">
            <button type="button" className={chip} onClick={dateSheet.show}>
              <CalendarDays /> {dayLabel(values.date)}
            </button>
            <button type="button" className={chip} onClick={currencySheet.show}>
              {values.currency} <ChevronDown />
            </button>
          </div>
        </div>
      </Screen>

      <PersonSheet
        sheet={fromSheet}
        title="Who paid?"
        people={people}
        value={values.fromParticipantId}
        onChange={(id) => pick("from", id)}
      />
      <PersonSheet
        sheet={toSheet}
        title="Who was paid?"
        people={people}
        value={values.toParticipantId}
        onChange={(id) => pick("to", id)}
      />
      <DateSheet
        sheet={dateSheet}
        value={values.date}
        onChange={(d) =>
          // The calendar gives midnight, which is another day further west.
          update({ date: d.getHours() === 0 && d.getMinutes() === 0 ? localNoon(d) : d })
        }
      />
      <CurrencyPicker
        sheet={currencySheet}
        title="Paid in another currency?"
        subtitle={`This tab is in ${tabCurrency}`}
        value={values.currency}
        suggested={[tabCurrency]}
        notes={{ [tabCurrency]: "this tab’s currency" }}
        onChange={(currency) => {
          setTyped(true);
          const typed = cut.current?.shown === values.amount ? cut.current.typed : values.amount;
          const shown = fitAmount(typed, currency);
          update({ currency, amount: shown });
          cut.current = { typed, shown };
        }}
      />
    </>
  );
}
