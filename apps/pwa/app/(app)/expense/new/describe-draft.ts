import type { ExpenseEdits } from "@/app/(app)/tabs/[tabId]/use-expense-editor";
import { dateKey } from "@/lib/repeat";

type Named = { participantId: string; userId: string | null; name: string; isMe: boolean };

/**
 * An expense as a sentence, so a correction in words ("Jonas wasn't there") can
 * be read together with it, including what was changed by hand since.
 */
export function describeDraft(
  edits: ExpenseEdits,
  people: readonly Named[],
  payer: Named | undefined,
): string {
  const label = (p: Named) => (p.isMe ? "me" : p.name);
  const included = people.filter(
    (p) => !edits.participantIds || edits.participantIds.includes(p.participantId),
  );
  const { split } = edits;
  const part = (p: Named) => {
    const id = p.userId ?? p.participantId;
    if (split?.splitType === "custom") {
      const line = split.splits.find((s) => s.userId === id);
      return line ? `${label(p)} ${line.amount}` : label(p);
    }
    if (split && split.splitType !== "equal") {
      const line = split.splits.find((s) => s.userId === id);
      if (!line) return label(p);
      return `${label(p)} ${line.weight}${split.splitType === "percent" ? "%" : ` share${line.weight === 1 ? "" : "s"}`}`;
    }
    return label(p);
  };
  return [
    edits.amount ? `${edits.amount} ${edits.currency}` : `Unknown amount in ${edits.currency}`,
    ` for ${edits.description || "an expense"}`,
    payer ? `, paid by ${label(payer)}` : "",
    ` on ${dateKey(edits.date)}`,
    `, split ${split && split.splitType !== "equal" ? "unequally" : "equally"} between ${included.map(part).join(", ")}.`,
  ].join("");
}
