import { Check } from "lucide-react";
import { Face } from "@/components/face";
import { IconButton, Screen, ScreenFooter } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { formatAmount } from "@/lib/format-amount";
import { X } from "lucide-react";
import type { AddedExpense } from "@/app/(app)/tabs/[tabId]/create-expense";

/** Says what was saved and who owes what, then offers the next step. */
export function AddedScreen({
  added,
  onDone,
  onAddAnother,
  onEdit,
}: {
  added: AddedExpense[];
  onDone: () => void;
  onAddAnother: () => void;
  onEdit: (expense: AddedExpense) => void;
}) {
  const [first] = added;
  const single = added.length === 1 ? first : undefined;
  const tabNames = [...new Set(added.map((a) => a.tabName))];

  return (
    <Screen
      className="flex flex-col"
      footer={
        <ScreenFooter>
          <Button size="lg" onClick={onDone}>
            Done
          </Button>
          <div className="flex gap-2 *:flex-1">
            <Button variant="quiet" onClick={onAddAnother}>
              Add another
            </Button>
            {single?.expenseId && (
              <Button variant="quiet" onClick={() => onEdit(single)}>
                Edit
              </Button>
            )}
          </div>
        </ScreenFooter>
      }
    >
      <div className="flex flex-[1_0_auto] flex-col rounded-[32px] bg-primary px-[18px] pb-[18px] pt-1">
        <div className="-mr-3 flex min-h-[46px] justify-end">
          <IconButton label="Close" className="text-white" onClick={onDone}>
            <X />
          </IconButton>
        </div>
        <div role="status" className="text-center">
          <span className="mx-auto mb-5 mt-3.5 grid size-[92px] place-items-center rounded-full bg-white text-primary duration-300 animate-in zoom-in-50">
            <Check size={44} strokeWidth={2.5} />
          </span>
          <p className="text-primary-label">Added to {tabNames.join(" and ")}</p>
          <h1 className="text-balance break-words font-display text-[28px] font-semibold leading-tight">
            {single
              ? `${single.entered.description}, ${formatAmount(single.entered.amount, single.entered.currency)}`
              : `${added.length} expenses`}
          </h1>
        </div>
        <ul className="mt-7 rounded-3xl bg-panel px-[18px] py-2">
          {single
            ? single.shares.map(({ person, amount, paid }) => (
                <li key={person.participantId} className="flex min-h-[58px] items-center gap-3">
                  <Face person={person.person} size={40} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{person.name}</span>
                  <span className="shrink-0">
                    {paid
                      ? `Paid ${formatAmount(single.entered.amount, single.entered.currency)}`
                      : amount !== null
                        ? `${person.isMe ? "Owe" : "Owes"} ${formatAmount(amount, single.entered.currency)}`
                        : ""}
                  </span>
                </li>
              ))
            : added.map((a, i) => (
                <li key={a.expenseId ?? i} className="flex min-h-[58px] items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{a.entered.description}</span>
                    {tabNames.length > 1 && (
                      <span className="block truncate text-sm text-primary-label">{a.tabName}</span>
                    )}
                  </span>
                  <span className="shrink-0 font-semibold">
                    {formatAmount(a.entered.amount, a.entered.currency)}
                  </span>
                </li>
              ))}
        </ul>
      </div>
    </Screen>
  );
}
