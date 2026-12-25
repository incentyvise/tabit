import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, Trash2 } from "lucide-react";
import type { RecurringSchedule } from "models";
import { toast } from "sonner";
import { useTab } from "@/app/(app)/tabs/[tabId]/use-tab";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Face } from "@/components/face";
import { DetailSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import { Notice, RowCard, SettingRow, SwitchRow } from "@/components/rows";
import { BackButton, Screen, ScreenHeader, SCREEN_PADDING } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { formatAmount } from "@/lib/format-amount";
import { formatAbsoluteDate } from "@/lib/format-date";
import { Link, useGoBack, useParams } from "@/lib/navigation";
import { recurringExpenseQuery } from "@/lib/queries";
import { dateFromKey, scheduleLabel } from "@/lib/repeat";

type Template = {
  amount?: number;
  currency?: string;
  description?: string;
  paidById?: string;
  paidByParticipantId?: string;
};

/** A repeating expense: what it adds, when, and a switch to pause it. */
export function RecurringExpenseRulePage() {
  const { ruleId = "" } = useParams<{ ruleId: string }>();
  const goBack = useGoBack();
  const { data: rule, isError, refetch } = useQuery(recurringExpenseQuery(ruleId));
  const view = useTab(rule?.tabId ?? "");
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const backHref = rule ? `/tabs/${rule.tabId}` : "/tabs";

  if (!rule) {
    return (
      <Screen header={<ScreenHeader left={<BackButton href={backHref} />} title="Repeating expense" />}>
        {isError ? (
          <QueryErrorCard
            title="We couldn’t load this schedule"
            onRetry={() => void refetch()}
          />
        ) : (
          <DetailSkeleton />
        )}
      </Screen>
    );
  }

  const template = (rule.template ?? {}) as Template;
  const payer = view.findPerson(template.paidById ?? template.paidByParticipantId);
  const mine = rule.ownerUserId === view.userId;
  // Past every occurrence the next date is a far-away marker.
  const finished =
    rule.nextDueKey > "9000" || (rule.maxCount != null && rule.postedCount >= rule.maxCount);

  async function setActive(active: boolean) {
    setBusy(true);
    const r = await api.recurringExpenses.update(ruleId, {
      status: active ? "active" : "paused_user",
    });
    setBusy(false);
    if (r.success) toast.success(active ? "It repeats again" : "Paused");
    else toast.error(r.error ?? "Couldn’t save that");
  }

  async function remove() {
    setBusy(true);
    const r = await api.recurringExpenses.delete(ruleId);
    setBusy(false);
    setDeleting(false);
    if (r.success) {
      toast.success("Schedule deleted");
      goBack(backHref);
    } else {
      toast.error(r.error ?? "Couldn’t delete the schedule");
    }
  }

  return (
    <Screen
      header={
        <ScreenHeader
          left={<BackButton href={backHref} />}
          title={template.description ?? "Repeating expense"}
          subtitle={
            view.tab && (
              <Link to={backHref} className="hover:text-soft">
                Repeats in {view.title}
              </Link>
            )
          }
        />
      }
      className={SCREEN_PADDING}
    >
      {rule.status === "paused_needs_fix" && (
        <Notice icon={CircleAlert} tone="warning" title="Paused, something needs fixing" className="mb-2 mt-1.5">
          Someone in the split may have left. Bring them back or add this expense again with the
          people who are here, then turn it on.
        </Notice>
      )}
      <div className="pb-4 pt-1.5 text-center">
        {payer && <Face person={payer.person} size={76} className="mx-auto" />}
        {template.amount != null && (
          <p className="mt-2 font-display text-[52px] font-semibold leading-tight">
            {formatAmount(template.amount, template.currency ?? view.currency)}
          </p>
        )}
        <p className="text-soft">
          {scheduleLabel(rule.schedule as RecurringSchedule)}
          {payer && `, ${payer.isMe ? "you pay" : `${payer.name} pays`}`}
        </p>
      </div>
      <RowCard>
        <SwitchRow
          label="Active"
          description={
            mine ? "Turn off to pause it" : "Only the person who set it up can change this"
          }
          checked={rule.status === "active"}
          disabled={busy || !mine}
          onCheckedChange={(on) => void setActive(on)}
        />
        <SettingRow
          label="Added so far"
          value={rule.maxCount != null ? `${rule.postedCount} of ${rule.maxCount}` : rule.postedCount}
        />
        <SettingRow
          label="Next one"
          value={
            finished
              ? "Finished"
              : rule.status !== "active"
                ? "Paused"
                : formatAbsoluteDate(dateFromKey(rule.nextDueKey))
          }
        />
        {rule.endsOn && (
          <SettingRow label="Last date" value={formatAbsoluteDate(dateFromKey(rule.endsOn))} />
        )}
      </RowCard>
      <p className="px-1 pt-3 text-muted-foreground">
        If someone in the split leaves, it pauses and says so here.
      </p>
      {mine && rule.postedCount === 0 && (
        <Button variant="ghost" className="mt-3 w-full text-danger-text" onClick={() => setDeleting(true)}>
          <Trash2 /> Delete schedule
        </Button>
      )}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete this schedule?"
        description="Nothing was added by it yet, so nothing else changes."
        confirmLabel="Delete schedule"
        pending={busy}
        onConfirm={() => void remove()}
      />
    </Screen>
  );
}
