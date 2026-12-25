import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Ellipsis, Pencil, Repeat2, SearchX, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { ReactionBar } from "@/components/expense-reactions";
import { Face } from "@/components/face";
import { History, type HistoryEntry } from "@/components/history";
import { DetailSkeleton } from "@/components/page-skeletons";
import { QueryErrorCard } from "@/components/query-error";
import { Card, IconBubble, Notice, Row } from "@/components/rows";
import {
  BackButton,
  IconButton,
  Screen,
  ScreenFooter,
  ScreenHeader,
  SCREEN_PADDING,
} from "@/components/screen";
import { Sheet, useSheet } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { describeChanges } from "@/lib/audit-text";
import { getDisplayName } from "@/lib/display-name";
import type { Expense } from "@/lib/domain-types";
import { formatAmount, formatAmountWithCurrencyCode } from "@/lib/format-amount";
import { formatEntryDate } from "@/lib/format-date";
import { Link, useNavigate, useParams, useSearchParams } from "@/lib/navigation";
import { expenseAuditLogQuery, expenseQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { useTab, type TabView } from "../../use-tab";

export function ExpensePage() {
  const { tabId = "", expenseId = "" } = useParams<{ tabId: string; expenseId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const view = useTab(tabId);
  const { currency, userId, title, mentioned, findPerson } = view;
  const result = useQuery(expenseQuery(tabId, expenseId));
  const expense = result.data;
  const { data: auditLog } = useQuery({
    ...expenseAuditLogQuery(tabId, expenseId),
    enabled: !!expense,
  });
  const menu = useSheet("menu");
  const [busy, setBusy] = useState(false);
  const tabHref = `/tabs/${tabId}`;
  const editHref = `${tabHref}/expenses/${expenseId}/edit`;

  // Older notifications and toasts link here with ?edit=1.
  const wantsEdit = searchParams.get("edit") === "1";
  useEffect(() => {
    if (wantsEdit) void navigate(editHref, { replace: true });
  }, [wantsEdit, editHref, navigate]);

  if (!expense) {
    return (
      <Screen header={<ScreenHeader left={<BackButton href={tabHref} />} title="Expense" />}>
        {result.isError ? (
          <QueryErrorCard
            title="We couldn’t load this expense"
            onRetry={() => void result.refetch()}
          />
        ) : result.isSuccess ? (
          <EmptyState
            icon={SearchX}
            title="We can’t find this expense"
            action={
              <Button asChild size="lg">
                <Link to={tabHref}>Go to the tab</Link>
              </Button>
            }
          >
            It may be gone, or you’re not in this tab any more.
          </EmptyState>
        ) : (
          <DetailSkeleton />
        )}
      </Screen>
    );
  }

  const deleted = !!expense.deletedAt;
  const payer = mentioned(expense.paidById, expense.paidBy);
  const nameOf = (id: string) => findPerson(id)?.name ?? null;

  async function remove() {
    setBusy(true);
    const r = await api.expenses.delete(tabId, expenseId);
    setBusy(false);
    if (r.success) {
      menu.close();
      toast.success("Expense deleted");
    } else toast.error(r.error ?? "Couldn’t delete the expense");
  }

  async function restore() {
    setBusy(true);
    const r = await api.expenses.restore(tabId, expenseId);
    setBusy(false);
    if (r.success) toast.success("Expense restored");
    else toast.error(r.error ?? "Couldn’t restore the expense");
  }

  const history = [...(auditLog ?? [])].reverse().map(
    (entry): HistoryEntry => ({
      id: entry.id,
      by: { id: entry.performedById, name: getDisplayName(entry.performedBy, userId) },
      at: entry.performedAt,
      viaMcpClient: entry.viaMcpClient,
      body: <ExpenseChange entry={entry} expense={expense} tabCurrency={currency} nameOf={nameOf} />,
    }),
  );

  return (
    <Screen
      header={
        <ScreenHeader
          left={<BackButton href={tabHref} />}
          title={expense.description}
          subtitle={
            <Link to={tabHref} className="hover:text-soft">
              {title}
            </Link>
          }
          right={
            !deleted && (
              <IconButton label="More" onClick={menu.show}>
                <Ellipsis />
              </IconButton>
            )
          }
        />
      }
      className={SCREEN_PADDING}
      footer={
        <ScreenFooter>
          {deleted ? (
            <Button size="lg" disabled={busy} onClick={() => void restore()}>
              <Undo2 /> Restore expense
            </Button>
          ) : (
            <Button asChild variant="quiet" size="lg">
              <Link to={editHref}>
                <Pencil /> Edit expense
              </Link>
            </Button>
          )}
        </ScreenFooter>
      }
    >
      {deleted && (
        <Notice icon={Trash2} title="Deleted" tone="danger" className="mb-3 mt-1.5">
          It no longer counts towards balances.
        </Notice>
      )}
      <div className={cn("pb-2 pt-1.5 text-center", deleted && "opacity-50")}>
        <Face person={payer.person} size={76} className="mx-auto" />
        <p
          className={cn(
            "mt-2 font-display text-[52px] font-semibold leading-tight",
            deleted && "line-through decoration-3",
          )}
        >
          {formatAmount(expense.amount, currency)}
        </p>
        {expense.currency !== currency && (
          <p className="text-soft">
            Paid as {formatAmountWithCurrencyCode(expense.originalAmount, expense.currency)}
          </p>
        )}
        <p className="text-soft">
          {payer.name} paid, {formatEntryDate(expense.expenseDate).replace(/^(Today|Yesterday)$/, (d) => d.toLowerCase())}
        </p>
      </div>
      {!deleted && (
        <>
          <SplitCard expense={expense} view={view} />
          <ReactionBar
            className="py-2.5"
            tabId={tabId}
            expenseId={expenseId}
            reactions={expense.reactions ?? []}
            currentUserId={userId}
          />
          <Reacted expense={expense} nameOf={nameOf} />
        </>
      )}
      <History entries={history} userId={userId} />

      <Sheet sheet={menu} title={expense.description}>
        <div className="mt-2">
          <Row
            className="px-1"
            icon={<IconBubble icon={Pencil} />}
            title="Edit"
            to={editHref}
            right={<ChevronRight size={18} className="text-muted-foreground" />}
          />
          {expense.recurringRuleId && (
            <Row
              className="px-1"
              icon={<IconBubble icon={Repeat2} />}
              title="View repeat schedule"
              to={`/expense/recurring/${expense.recurringRuleId}`}
              right={<ChevronRight size={18} className="text-muted-foreground" />}
            />
          )}
          <Row
            className="px-1"
            icon={<IconBubble icon={Trash2} tone="danger" />}
            title={<span className="text-danger-text">Delete expense</span>}
            subtitle="You can restore it later"
            disabled={busy}
            onClick={() => void remove()}
          />
        </div>
      </Sheet>
    </Screen>
  );
}

function SplitCard({ expense, view }: { expense: Expense; view: TabView }) {
  const { currency, userId, mentioned } = view;
  const { splits, splitType } = expense;
  const amounts = new Set(splits.map((s) => s.amount));
  const heading =
    splitType === "equal"
      ? amounts.size === 1 && splits.length > 1
        ? `Split equally, ${formatAmount(splits[0]!.amount, currency)} each`
        : "Split equally"
      : splitType === "shares"
        ? "Split by shares"
        : splitType === "percent"
          ? "Split by percent"
          : "Split by exact amounts";
  const payerId = expense.paidBy.id;
  const isPayer = (s: Expense["splits"][number]) =>
    (expense.paidById != null && s.userId === expense.paidById) ||
    (expense.paidByParticipantId != null && s.participantId === expense.paidByParticipantId) ||
    s.user.id === payerId;

  return (
    <Card className="mt-2">
      <p>{heading}</p>
      <ul className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(72px,1fr))] gap-x-1 gap-y-3">
        {splits.map((s) => {
          const who = mentioned(s.userId, s.user);
          const me = s.userId === userId;
          const amount = formatAmount(s.amount, currency);
          const weight =
            s.weight == null
              ? null
              : splitType === "percent"
                ? `${Number(Number(s.weight).toFixed(2))}%`
                : splitType === "shares"
                  ? `${Number(s.weight)} ${Number(s.weight) === 1 ? "share" : "shares"}`
                  : null;
          return (
            <li key={s.id} className="grid min-w-0 justify-items-center text-center text-sm leading-snug">
              <Face person={who.person} size={52} className="mb-1.5" />
              <b className="max-w-full truncate text-[15px] font-semibold">{who.name}</b>
              <span className={cn(me && !isPayer(s) ? "text-negative-text" : "text-soft")}>
                {isPayer(s) ? `Paid, own ${amount}` : `${me ? "Owe" : "Owes"} ${amount}`}
              </span>
              {weight && <span className="text-muted-foreground">{weight}</span>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function Reacted({
  expense,
  nameOf,
}: {
  expense: Expense;
  nameOf: (id: string) => string | null;
}) {
  const reactions = expense.reactions ?? [];
  if (reactions.length === 0) return null;
  return (
    <p className="text-center text-sm text-muted-foreground">
      {reactions
        .map((r) => `${r.userIds.map((id) => nameOf(id) ?? "Someone").join(", ")} ${r.emoji}`)
        .join(" · ")}
    </p>
  );
}

type AuditEntry = {
  action: string;
  changes: unknown;
};

function ExpenseChange({
  entry,
  expense,
  tabCurrency,
  nameOf,
}: {
  entry: AuditEntry;
  expense: Expense;
  tabCurrency: string;
  nameOf: (id: string) => string | null;
}) {
  switch (entry.action) {
    case "create":
      return <p>Added this</p>;
    case "delete":
      return <p>Deleted this</p>;
    case "restore":
      return <p>Restored this</p>;
    case "create_from_recurring": {
      const rule = entry.changes as { recurringRuleId?: string; ruleTitle?: string } | null;
      const title = rule?.ruleTitle ?? "a repeating expense";
      return (
        <p>
          Added automatically from{" "}
          {rule?.recurringRuleId ? (
            <Link to={`/expense/recurring/${rule.recurringRuleId}`} className="font-semibold underline underline-offset-2">
              {title}
            </Link>
          ) : (
            title
          )}
        </p>
      );
    }
    case "placeholder_merge": {
      const merge = entry.changes as {
        placeholderDisplayName?: string;
        targetDisplayName?: string;
      } | null;
      return (
        <p>
          Merged {merge?.placeholderDisplayName ?? "someone without an account"} into{" "}
          {merge?.targetDisplayName ?? "a member"}
        </p>
      );
    }
    default:
      return describeChanges(entry.changes as Parameters<typeof describeChanges>[0], {
        tabCurrency,
        currency: expense.currency,
        nameOf,
      }).map((line) => <p key={line}>{line}</p>);
  }
}
