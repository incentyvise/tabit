import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { FormSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import { BackButton, Screen, ScreenHeader } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { Link, useGoBack, useParams, useSearchParams } from "@/lib/navigation";
import { balancesQuery } from "@/lib/queries";
import { debtRows } from "@/lib/tab-debts";
import { PaymentForm, toAmountText, type PaymentValues } from "../../payment-form";
import { useTab } from "../../use-tab";

/** `?from=&to=` (participant ids) start it with that payment filled in. */
export function RecordPaymentPage() {
  const { tabId = "" } = useParams<{ tabId: string }>();
  const [searchParams] = useSearchParams();
  const goBack = useGoBack();
  const view = useTab(tabId);
  const { tab, query, userId, me, others, currency, findPerson } = view;
  const balancesResult = useQuery(balancesQuery(tabId));
  const balances = balancesResult.data;
  const backHref = `/tabs/${tabId}`;
  const wantedFrom = searchParams.get("from");
  const wantedTo = searchParams.get("to");

  const initial = useMemo((): PaymentValues | null => {
    if (!tab || !balances) return null;
    const { mine, others: theirs } = debtRows(balances, currency, userId);
    const debts = [...mine, ...theirs];
    const wanted = !!(findPerson(wantedFrom) && findPerson(wantedTo));
    const first = wanted
      ? debts.find(
          (d) => d.from.participantId === wantedFrom && d.to.participantId === wantedTo,
        )
      : debts[0];
    const fromParticipantId = wanted
      ? wantedFrom!
      : (first?.from.participantId ?? me?.participantId ?? "");
    const toParticipantId = wanted
      ? wantedTo!
      : (first?.to.participantId ?? others[0]?.participantId ?? "");
    return {
      fromParticipantId,
      toParticipantId,
      amount: first ? toAmountText(first.amount, currency) : "",
      currency,
      date: new Date(),
    };
  }, [tab, balances, currency, userId, findPerson, wantedFrom, wantedTo, me, others]);

  if (!initial || !tab) {
    const failed = query.isError || balancesResult.isError || (query.isSuccess && !tab);
    return (
      <Screen header={<ScreenHeader left={<BackButton href={backHref} close />} title="Payment" />}>
        {failed ? (
          <QueryErrorCard
            onRetry={() => {
              void query.refetch();
              void balancesResult.refetch();
            }}
          />
        ) : (
          <FormSkeleton />
        )}
      </Screen>
    );
  }
  if (others.length === 0) {
    return (
      <Screen header={<ScreenHeader left={<BackButton href={backHref} close />} title="Payment" />}>
        <EmptyState
          icon={UserPlus}
          title="It’s just you here"
          action={
            <Button asChild size="lg">
              <Link to={`/tabs/${tabId}/invite`}>Invite people</Link>
            </Button>
          }
        >
          A payment needs two people.
        </EmptyState>
      </Screen>
    );
  }

  return (
    <PaymentForm
      view={view}
      initial={initial}
      // A payment picked from the list shouldn't be replaced by an old draft.
      draftKey={wantedFrom && wantedTo ? null : `settlement:${userId}:${tabId}`}
      backHref={backHref}
      saveLabel="Record payment"
      suggestAmounts
      onSave={async (body) => {
        const result = await api.settlements.record(tabId, body);
        if (!result.success) return result.error ?? "Couldn’t record the payment.";
        toast.success("Payment recorded");
        goBack(backHref);
        return null;
      }}
    />
  );
}
