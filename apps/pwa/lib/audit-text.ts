import { formatAmount, formatAmountWithCurrencyCode } from "@/lib/format-amount";
import { formatAbsoluteDate, toEntryDate } from "@/lib/format-date";

type Changes = Record<string, { from: unknown; to: unknown } | undefined>;

/** Added and removed people; `null` when who's in it didn't change. */
function peopleDiff(changes: Changes): { added: string[]; removed: string[] } {
  const ids = (side: "from" | "to"): string[] => {
    if (changes.participants) return (changes.participants[side] as string[]) ?? [];
    if (changes.splits) {
      return Object.keys((changes.splits[side] as Record<string, number>) ?? {});
    }
    return [];
  };
  const from = new Set(ids("from"));
  const to = new Set(ids("to"));
  return {
    added: [...to].filter((id) => !from.has(id)),
    removed: [...from].filter((id) => !to.has(id)),
  };
}

function names(list: string[]): string {
  return list.length <= 1
    ? (list[0] ?? "")
    : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

/**
 * What an edit of an expense or payment changed, one sentence each.
 * `nameOf` gets a user id or participant id; null for someone unknown.
 */
export function describeChanges(
  changes: Changes | null | undefined,
  {
    tabCurrency,
    currency = tabCurrency,
    nameOf,
  }: {
    tabCurrency: string;
    /** The entry's own currency now. */
    currency?: string | null;
    nameOf: (id: string) => string | null;
  },
): string[] {
  if (!changes) return ["Edited this"];
  const lines: string[] = [];
  const fromTo = (what: string, from: string, to: string) =>
    lines.push(`Changed the ${what} from ${from} to ${to}`);

  const payer =
    changes.fromParticipantId ??
    changes.fromUserId ??
    changes.paidByParticipantId ??
    changes.paidById;
  const payee = changes.toParticipantId ?? changes.toUserId;
  if (payer) {
    const who = nameOf(String(payer.to));
    lines.push(who ? `Changed who paid to ${who}` : "Changed who paid");
  }
  if (payee) {
    const who = nameOf(String(payee.to));
    lines.push(who ? `Changed who was paid to ${who}` : "Changed who was paid");
  }
  if (changes.expenseDate ?? changes.settlementDate) {
    const date = (changes.expenseDate ?? changes.settlementDate)!;
    fromTo(
      "date",
      formatAbsoluteDate(toEntryDate(date.from as string)),
      formatAbsoluteDate(toEntryDate(date.to as string)),
    );
  }
  if (changes.currency) {
    const from = (changes.currency.from as string | null) ?? tabCurrency;
    const to = (changes.currency.to as string | null) ?? tabCurrency;
    if (from !== to) fromTo("currency", from, to);
  }
  if (changes.amount) {
    fromTo(
      "amount",
      formatAmount(Number(changes.amount.from), tabCurrency),
      formatAmount(Number(changes.amount.to), tabCurrency),
    );
  }
  if (changes.originalAmount) {
    const before = (changes.currency?.from as string | null | undefined) ?? currency ?? tabCurrency;
    const after = (changes.currency?.to as string | null | undefined) ?? currency ?? tabCurrency;
    // In the tab's own currency it repeats the amount.
    if (before !== tabCurrency || after !== tabCurrency) {
      fromTo(
        "original amount",
        formatAmountWithCurrencyCode(Number(changes.originalAmount.from), before),
        formatAmountWithCurrencyCode(Number(changes.originalAmount.to), after),
      );
    }
  }
  if (changes.description) lines.push("Changed the description");
  if (changes.participants || changes.splits) {
    const { added, removed } = peopleDiff(changes);
    const known = (ids: string[]) => names(ids.flatMap((id) => nameOf(id) ?? []));
    const [plus, minus] = [known(added), known(removed)];
    if (plus) lines.push(`Added ${plus} to the split`);
    if (minus) lines.push(`Took ${minus} out of the split`);
    if (!plus && !minus) lines.push("Changed the split");
  }
  return lines.length > 0 ? lines : ["Edited this"];
}
