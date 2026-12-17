import { useParams, useNavigate, Link } from "@/lib/navigation";
import { McpSourceBadge } from "@/components/mcp-source-badge";
import { useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { useNavTitle } from "../../../../context/nav-title-context";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { EditSettlementForm } from "../../edit-settlement-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ArrowLeft, Pencil, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { LedgerDetailSkeleton } from "@/components/page-skeletons";
import { getDisplayName } from "@/lib/display-name";
import { UserAvatar } from "@/components/user-avatar";
import {
  formatAmount,
  formatAmountWithCurrencyCode,
} from "@/lib/format-amount";
import {
  formatAbsoluteDate,
  formatRelativeCalendarDate,
  formatAppDateTime,
} from "@/lib/format-date";
import { settlementAuditLogQuery, settlementQuery, tabQuery } from "@/lib/queries";

export function SettlementPage() {
  const { tabId, settlementId } = useParams<{
    tabId: string;
    settlementId: string;
  }>();
  const tabIdOrEmpty = tabId ?? "";
  const settlementIdOrEmpty = settlementId ?? "";
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();
  const setNavTitle = useNavTitle();
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const { data: settlement, isPending: settlementPending } = useQuery(
    settlementQuery(tabIdOrEmpty, settlementIdOrEmpty),
  );

  const { data: tab } = useQuery(tabQuery(tabIdOrEmpty));

  const { data: auditLog } = useQuery({
    ...settlementAuditLogQuery(tabIdOrEmpty, settlementIdOrEmpty),
    enabled: !!tabIdOrEmpty && !!settlementIdOrEmpty && !!settlement,
  });

  useEffect(() => {
    setNavTitle?.({
      title: settlement
        ? `${getDisplayName(settlement.fromUser, session?.user?.id ?? "")} paid ${getDisplayName(settlement.toUser, session?.user?.id ?? "")}`
        : "Settlement",
      backHref: `/tabs/${tabIdOrEmpty}`,
      icon: <Wallet className="h-5 w-5 shrink-0 text-positive" />,
    });
  }, [setNavTitle, settlement, tabIdOrEmpty, session?.user?.id]);

  if (!tabIdOrEmpty || !settlementIdOrEmpty) return null;

  if (settlementPending) {
    return <LedgerDetailSkeleton />;
  }

  if (!settlement) {
    return (
      <div className="flex min-h-[200px] flex-col items-center justify-center gap-4 p-4">
        <p className="text-muted-foreground">
          Settlement not found or you don't have access
        </p>
        <Button variant="outline" asChild>
          <Link to={`/tabs/${tabIdOrEmpty}`}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to tab
          </Link>
        </Button>
      </div>
    );
  }

  const currentUserId = session?.user?.id ?? "";
  const tabCurrency = tab?.currency ?? "USD";

  function formatSettlementChanges(
    changes: Record<string, { from: unknown; to: unknown }>,
  ) {
    const members = tab?.members ?? [];
    const label = (uid: string) => {
      const m = members.find((x) => x.userId === uid);
      return m ? getDisplayName(m.user, currentUserId) : uid;
    };
    const parts: string[] = [];
    if (changes.settlementDate) {
      const from = new Date(changes.settlementDate.from as Date);
      const to = new Date(changes.settlementDate.to as Date);
      parts.push(
        `Date ${formatAbsoluteDate(from)} to ${formatAbsoluteDate(to)}`,
      );
    }
    if (changes.fromUserId) {
      parts.push(
        `Payer ${label(changes.fromUserId.from as string)} to ${label(changes.fromUserId.to as string)}`,
      );
    }
    if (changes.toUserId) {
      parts.push(
        `Payee ${label(changes.toUserId.from as string)} to ${label(changes.toUserId.to as string)}`,
      );
    }
    if (changes.currency) {
      const from = (changes.currency.from as string | null) ?? tabCurrency;
      const to = (changes.currency.to as string | null) ?? tabCurrency;
      if (from !== to) {
        parts.push(`Currency ${from} to ${to}`);
      }
    }
    if (changes.originalAmount) {
      const from = Number(changes.originalAmount.from);
      const to = Number(changes.originalAmount.to);
      const codeBefore =
        (changes.currency?.from as string | null) ?? tabCurrency;
      const codeAfter =
        (changes.currency?.to as string | null) ?? tabCurrency;
      parts.push(
        `Original amount ${formatAmountWithCurrencyCode(from, codeBefore)} to ${formatAmountWithCurrencyCode(to, codeAfter)}`,
      );
    }
    if (changes.amount) {
      const from = Number(changes.amount.from);
      const to = Number(changes.amount.to);
      parts.push(
        `Amount ${formatAmount(from, tabCurrency)} to ${formatAmount(to, tabCurrency)}`,
      );
    }
    return parts.length > 0 ? parts.join(" · ") : "Edited";
  }

  async function handleDelete() {
    setDeleteDialogOpen(false);
    setDeleteLoading(true);
    const result = await api.settlements.delete(tabIdOrEmpty, settlementIdOrEmpty);
    if (result.success) {
      toast.success("Settlement deleted");
      navigate(`/tabs/${tabIdOrEmpty}`);
    } else {
      toast.error(result.error ?? "Failed to delete settlement");
    }
    setDeleteLoading(false);
  }

  return (
    <div className="p-4">
      <div className="mx-auto max-w-md space-y-8">
        <div className="space-y-5">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-2 text-xl font-medium text-foreground">
                  <UserAvatar userId={settlement.fromUserId} size="lg" />
                  {getDisplayName(settlement.fromUser, currentUserId)}
                </p>
                <p className="text-sm text-muted-foreground mt-0.5">
                  paid {getDisplayName(settlement.toUser, currentUserId)}
                </p>
              </div>
              <span className="text-foreground shrink-0 font-medium text-2xl">
                {formatAmount(settlement.amount, tabCurrency)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                {formatRelativeCalendarDate(settlement.settlementDate)}
              </p>
              {settlement.currency &&
              settlement.currency !== tabCurrency &&
              settlement.originalAmount != null ? (
                <span className="text-sm font-normal text-muted-foreground tabular-nums shrink-0 text-right">
                  {formatAmountWithCurrencyCode(
                    settlement.originalAmount,
                    settlement.currency,
                  )}
                </span>
              ) : null}
            </div>
          </div>

          <div className="mb-4 flex gap-2">
            <Button
              className="flex-1"
              onClick={() => setEditDialogOpen(true)}
              variant={"secondary"}
              size="sm"
            >
              <Pencil className="mr-2 h-4 w-4" />
              Edit
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              disabled={deleteLoading}
              onClick={() => setDeleteDialogOpen(true)}
              size="sm"
            >
              <Trash2 className="mr-2 h-4 w-4" />
              Delete
            </Button>
          </div>
        </div>

        {auditLog && auditLog.length > 0 && (
          <section>
            <h2 className="text-base font-medium mb-3">History</h2>
            <ul className="space-y-4 text-sm">
              {auditLog.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-start gap-2 text-muted-foreground"
                >
                  <UserAvatar userId={entry.performedById} size="xs" />
                  <span>
                    {entry.action === "create" && (
                      <>
                        Recorded by{" "}
                        {getDisplayName(entry.performedBy, currentUserId)}{" "}
                        {formatAppDateTime(entry.performedAt)}
                      </>
                    )}
                    {entry.action === "update" && (
                      <>
                        <span className="block text-foreground/90">
                          {entry.changes
                            ? formatSettlementChanges(entry.changes)
                            : "Edited"}
                        </span>
                        <span className="block text-xs text-muted-foreground/80 mt-2">
                          {getDisplayName(entry.performedBy, currentUserId)} ·{" "}
                          {formatAppDateTime(entry.performedAt)}
                        </span>
                      </>
                    )}
                    {entry.action === "delete" && (
                      <>
                        Deleted by{" "}
                        {getDisplayName(entry.performedBy, currentUserId)}{" "}
                        {formatAppDateTime(entry.performedAt)}
                      </>
                    )}
                    <McpSourceBadge client={entry.viaMcpClient} className="mt-1 flex w-fit" />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
          <DialogContent className="max-w-[90vw] rounded-lg">
            <DialogHeader>
              <DialogTitle>Delete settlement?</DialogTitle>
              <DialogDescription>
                This will permanently delete this settlement and cannot be
                undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setDeleteDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button variant="destructive" onClick={() => handleDelete()}>
                Delete
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
          <DialogContent className="max-w-[90vw] rounded-xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Edit settlement</DialogTitle>
              <DialogDescription>
                Update the settlement details
              </DialogDescription>
            </DialogHeader>
            <EditSettlementForm
              settlementId={settlementIdOrEmpty}
              tabId={tabIdOrEmpty}
              tabCurrency={tabCurrency}
              settlement={settlement}
              members={tab?.members ?? []}
              participants={tab?.participants ?? []}
              currentUserId={currentUserId}
              // EditSettlementForm invalidates the tab ledger + this settlement.
              onSuccess={() => setEditDialogOpen(false)}
              onDeleteSuccess={() => navigate(`/tabs/${tabIdOrEmpty}`)}
            />
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
