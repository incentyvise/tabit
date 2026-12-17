import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ExpenseDraft } from "models";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { FormPageSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { tabQuery } from "@/lib/queries";
import { AddExpenseForm } from "../tabs/[tabId]/add-expense-form";

/** Goes through the drafts one at a time in the normal form. Nothing is saved until the user taps Add expense. */
export function AiDraftReview({
  drafts,
  currentUserId,
  onBack,
  onAddAnother,
  onDone,
}: {
  drafts: ExpenseDraft[];
  currentUserId: string;
  onBack: () => void;
  onAddAnother: () => void;
  onDone: () => void;
}) {
  const [index, setIndex] = useState(0);
  const draft = drafts[index]!;
  const isLast = index === drafts.length - 1;
  const { data: tab, isLoading, refetch } = useQuery(tabQuery(draft.tabId));

  function next() {
    if (isLast) onDone();
    else setIndex(index + 1);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        {/* Going back after the first would add the saved ones again. */}
        {index === 0 ? (
          <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={onBack}>
            <ArrowLeft /> Edit text
          </Button>
        ) : (
          <span />
        )}
        {drafts.length > 1 ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            {index + 1} of {drafts.length}
            <Button type="button" variant="ghost" size="sm" onClick={next}>
              Skip
            </Button>
          </div>
        ) : null}
      </div>
      <div>
        <h2 className="text-lg font-semibold">Check and add</h2>
        <p className="text-sm text-muted-foreground">
          {tab?.isDirect ? "With" : "In"}{" "}
          <span className="font-medium text-foreground">{draft.tabName}</span>
        </p>
      </div>
      {draft.warnings.length > 0 ? (
        <Alert>
          <AlertDescription className="space-y-1">
            {draft.warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </AlertDescription>
        </Alert>
      ) : null}
      {tab ? (
        <AddExpenseForm
          key={index}
          tabId={draft.tabId}
          tabCurrency={tab.currency ?? "USD"}
          members={tab.members}
          participants={tab.participants ?? []}
          currentUserId={currentUserId}
          initialDraft={draft}
          skipCreatedDialog={!isLast}
          onAddAnother={onAddAnother}
          onSuccess={() => {
            if (!isLast) toast.success("Expense added");
            next();
          }}
        />
      ) : isLoading ? (
        <FormPageSkeleton />
      ) : (
        <QueryErrorCard onRetry={() => void refetch()} />
      )}
    </div>
  );
}
