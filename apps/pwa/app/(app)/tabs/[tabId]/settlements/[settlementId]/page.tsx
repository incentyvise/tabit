import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, SearchX } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { Face } from "@/components/face";
import { History, type HistoryEntry } from "@/components/history";
import { DetailSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import { BackButton, Screen, ScreenFooter, ScreenHeader, SCREEN_PADDING } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { describeChanges } from "@/lib/audit-text";
import { getDisplayName } from "@/lib/display-name";
import { formatAmount, formatAmountWithCurrencyCode } from "@/lib/format-amount";
import { formatEntryDate } from "@/lib/format-date";
import { Link, useGoBack, useParams } from "@/lib/navigation";
import { settlementAuditLogQuery, settlementQuery } from "@/lib/queries";
import { useTab } from "../../use-tab";

export function SettlementPage() {
  const { tabId = "", settlementId = "" } = useParams<{
    tabId: string;
    settlementId: string;
  }>();
  const goBack = useGoBack();
  const view = useTab(tabId);
  const { currency, userId, title, mentioned, findPerson } = view;
  const result = useQuery(settlementQuery(tabId, settlementId));
  const payment = result.data;
  const { data: auditLog } = useQuery({
    ...settlementAuditLogQuery(tabId, settlementId),
    enabled: !!payment,
  });
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const tabHref = `/tabs/${tabId}`;
  const header = (
    <ScreenHeader left={<BackButton href={tabHref} />} title="Payment" subtitle={title} />
  );

  if (!payment) {
    return (
      <Screen header={header}>
        {result.isError ? (
          <QueryErrorCard
            title="We couldn’t load this payment"
            onRetry={() => void result.refetch()}
          />
        ) : result.isSuccess ? (
          <EmptyState
            icon={SearchX}
            title="This payment is gone"
            action={
              <Button asChild size="lg">
                <Link to={tabHref}>Go to the tab</Link>
              </Button>
            }
          >
            Someone may have deleted it.
          </EmptyState>
        ) : (
          <DetailSkeleton />
        )}
      </Screen>
    );
  }

  const from = mentioned(payment.fromUserId, payment.fromUser);
  const to = mentioned(payment.toUserId, payment.toUser);
  const amount = formatAmount(payment.amount, currency);
  const history = [...(auditLog ?? [])].reverse().map(
    (entry): HistoryEntry => ({
      id: entry.id,
      by: { id: entry.performedById, name: getDisplayName(entry.performedBy, userId) },
      at: entry.performedAt,
      viaMcpClient: entry.viaMcpClient,
      body:
        entry.action === "create" ? (
          <p>Recorded this payment</p>
        ) : entry.action === "delete" ? (
          <p>Deleted this</p>
        ) : (
          describeChanges(entry.changes, {
            tabCurrency: currency,
            currency: payment.currency,
            nameOf: (id) => findPerson(id)?.name ?? null,
          }).map((line) => <p key={line}>{line}</p>)
        ),
    }),
  );

  async function remove() {
    setDeleting(true);
    const deleted = await api.settlements.delete(tabId, settlementId);
    setDeleting(false);
    setConfirming(false);
    if (!deleted.success) {
      toast.error(deleted.error ?? "Couldn’t delete the payment");
      return;
    }
    toast.success("Payment deleted");
    goBack(tabHref);
  }

  return (
    <Screen
      header={header}
      className={SCREEN_PADDING}
      footer={
        <ScreenFooter className="grid-cols-2">
          <Button
            variant="quiet"
            className="text-danger-text"
            onClick={() => setConfirming(true)}
          >
            Delete
          </Button>
          <Button asChild>
            <Link to={`${tabHref}/settlements/${settlementId}/edit`}>Edit payment</Link>
          </Button>
        </ScreenFooter>
      }
    >
      <div className="pt-2 text-center">
        <div className="mb-4 flex items-center justify-center gap-4 text-muted-foreground">
          <Face person={from.person} size={84} />
          <ArrowRight size={26} aria-hidden />
          <Face person={to.person} size={84} />
        </div>
        <h2 className="font-display text-[28px] font-semibold leading-tight">
          {from.name} paid {to.name === "You" ? "you" : to.name}
        </h2>
        <p className="mt-2 font-display text-[52px] font-semibold leading-tight">{amount}</p>
        {payment.currency && payment.currency !== currency && payment.originalAmount != null && (
          <p className="text-soft">
            Paid as {formatAmountWithCurrencyCode(payment.originalAmount, payment.currency)}
          </p>
        )}
        <p className="text-soft">{formatEntryDate(payment.settlementDate)}</p>
      </div>
      <History entries={history} userId={userId} />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete this payment?"
        description={`The ${amount} counts as owed again. This can’t be undone.`}
        confirmLabel="Delete payment"
        pending={deleting}
        onConfirm={() => void remove()}
      />
    </Screen>
  );
}
