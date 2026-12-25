import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { FormSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import { BackButton, Screen, ScreenHeader } from "@/components/screen";
import { api } from "@/lib/api-client";
import { toEntryDate } from "@/lib/format-date";
import { useGoBack, useParams } from "@/lib/navigation";
import { settlementQuery } from "@/lib/queries";
import { PaymentForm, toAmountText } from "../../../payment-form";
import { useTab } from "../../../use-tab";

export function EditPaymentPage() {
  const { tabId = "", settlementId = "" } = useParams<{
    tabId: string;
    settlementId: string;
  }>();
  const goBack = useGoBack();
  const view = useTab(tabId);
  const { tab, query, currency, findPerson } = view;
  const result = useQuery(settlementQuery(tabId, settlementId));
  const settlement = result.data;
  const backHref = `/tabs/${tabId}/settlements/${settlementId}`;

  if (!tab || !settlement) {
    const failed =
      query.isError || result.isError || (query.isSuccess && !tab) || (result.isSuccess && !settlement);
    return (
      <Screen
        header={<ScreenHeader left={<BackButton href={backHref} close />} title="Edit payment" />}
      >
        {failed ? (
          <QueryErrorCard
            title="We couldn’t load this payment"
            onRetry={() => {
              void query.refetch();
              void result.refetch();
            }}
          />
        ) : (
          <FormSkeleton />
        )}
      </Screen>
    );
  }

  const foreign =
    settlement.currency && settlement.currency !== currency && settlement.originalAmount != null;
  const entered = foreign ? settlement.originalAmount! : settlement.amount;
  const enteredCurrency = foreign ? settlement.currency! : currency;
  const participant = (id: string | null, person: string | null) =>
    (findPerson(id) ?? findPerson(person))?.participantId ?? "";

  return (
    <PaymentForm
      view={view}
      initial={{
        fromParticipantId: participant(settlement.fromParticipantId, settlement.fromUserId),
        toParticipantId: participant(settlement.toParticipantId, settlement.toUserId),
        amount: toAmountText(entered, enteredCurrency),
        currency: enteredCurrency,
        date: toEntryDate(settlement.settlementDate),
      }}
      backHref={backHref}
      saveLabel="Save changes"
      onSave={async (body) => {
        const saved = await api.settlements.update(tabId, settlementId, {
          ...body,
          ...(body.currency ? { originalAmount: body.amount } : {}),
        });
        if (!saved.success) return saved.error ?? "Couldn’t save the changes.";
        toast.success("Changes saved");
        goBack(backHref);
        return null;
      }}
    />
  );
}
