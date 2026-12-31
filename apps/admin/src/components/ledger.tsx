import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Bot, Repeat } from "lucide-react";
import type { AdminData, Rows } from "@/lib/orpc";
import { fmtMoney } from "@/lib/format";
import { adminAction, describeSchedule, ledgerAction, splitType } from "@/lib/labels";
import { readChanges, type Change } from "@/lib/changes";
import { JsonView, Pill, StatusPill, Time } from "@/components/common";
import type { Column } from "@/components/data-table";
import { PersonLink } from "@/components/person";

/** Table columns for what people did with money, used by the lists and the detail pages. */

export type ExpenseRow = Rows<AdminData["expenses"]["list"]>;
export type PaymentRow = Rows<AdminData["settlements"]>;
export type AuditRow = Rows<AdminData["audit"]["list"]>;
export type RuleRow = AdminData["recurring"]["rules"]["items"][number];
export type LogRow = Rows<AdminData["log"]["list"]>;

export function TabLink({ id, name }: { id: string; name: string | null }) {
  return (
    <Link
      to="/tabs/$tabId"
      params={{ tabId: id }}
      className="relative z-10 block max-w-44 truncate hover:underline"
      title={name ?? undefined}
    >
      {name || "Untitled"}
    </Link>
  );
}

/** How an entry got in: the app says nothing, anything else does. */
export function Via({ row }: { row: { source: string | null; sourceClientName: string | null; recurringRuleId?: string | null } }) {
  if (row.recurringRuleId) {
    return (
      <Pill>
        <Repeat className="size-3" /> Repeating
      </Pill>
    );
  }
  if (row.sourceClientName || row.source === "mcp") {
    return (
      <Pill>
        <Bot className="size-3" /> {row.sourceClientName ?? "Connected app"}
      </Pill>
    );
  }
  return null;
}

function Amount({
  amount,
  tabCurrency,
  original,
  currency,
}: {
  amount: number;
  tabCurrency: string;
  original: number | null;
  currency: string | null;
}) {
  return (
    <div className="whitespace-nowrap">
      <div className="font-medium">{fmtMoney(amount, tabCurrency)}</div>
      {original != null && currency && currency !== tabCurrency && (
        <div className="text-xs text-muted-foreground">{fmtMoney(original, currency)}</div>
      )}
    </div>
  );
}

export function expenseColumns({ tab = true }: { tab?: boolean } = {}): Column<ExpenseRow>[] {
  return [
    {
      key: "expense",
      header: "Expense",
      cell: (e) => (
        <div className="flex items-center gap-2">
          <Link
            to="/expenses/$expenseId"
            params={{ expenseId: e.id }}
            className={`row-link block max-w-64 truncate font-medium ${e.deletedAt ? "text-muted-foreground line-through" : ""}`}
          >
            {e.description || "No description"}
          </Link>
          {e.deletedAt && <Pill tone="negative">Deleted</Pill>}
          <Via row={e} />
        </div>
      ),
    },
    ...(tab
      ? [
          {
            key: "tab",
            header: "Tab",
            cell: (e: ExpenseRow) => <TabLink id={e.tabId} name={e.tabName} />,
          },
        ]
      : []),
    { key: "payer", header: "Paid by", cell: (e) => <PersonLink id={e.paidByUserId} name={e.paidByName} /> },
    { key: "split", header: "Split", cell: (e) => <span className="text-muted-foreground">{splitType(e.splitType)}</span> },
    {
      key: "amount",
      header: "Amount",
      sort: "amount",
      align: "right",
      cell: (e) => (
        <Amount amount={e.amount} tabCurrency={e.tabCurrency} original={e.originalAmount} currency={e.currency} />
      ),
    },
    { key: "date", header: "Date", sort: "expenseDate", cell: (e) => <Time value={e.expenseDate} exact="date" /> },
    {
      key: "added",
      header: "Added",
      sort: "createdAt",
      cell: (e) => <Time value={e.createdAt} className="text-muted-foreground" />,
    },
  ];
}

export function paymentColumns({ tab = true }: { tab?: boolean } = {}): Column<PaymentRow>[] {
  return [
    {
      key: "people",
      header: "Payment",
      cell: (s) => (
        <div className="flex items-center gap-2">
          <PersonLink id={s.fromUserId} name={s.fromName} className="max-w-40" />
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-label="paid" />
          <PersonLink id={s.toUserId} name={s.toName} className="max-w-40" />
          <Via row={s} />
        </div>
      ),
    },
    ...(tab
      ? [
          {
            key: "tab",
            header: "Tab",
            cell: (s: PaymentRow) => <TabLink id={s.tabId} name={s.tabName} />,
          },
        ]
      : []),
    {
      key: "amount",
      header: "Amount",
      sort: "amount",
      align: "right",
      cell: (s) => (
        <Amount amount={s.amount} tabCurrency={s.tabCurrency} original={s.originalAmount} currency={s.currency} />
      ),
    },
    { key: "date", header: "Date", sort: "settlementDate", cell: (s) => <Time value={s.settlementDate} exact="date" /> },
    {
      key: "added",
      header: "Added",
      sort: "createdAt",
      cell: (s) => <Time value={s.createdAt} className="text-muted-foreground" />,
    },
  ];
}

export function ChangeList({ changes }: { changes: Change[] }) {
  return (
    <ul className="min-w-56 space-y-1 text-[13px]">
      {changes.map((c, i) => (
        <li key={i} className="max-w-md break-words">
          <span className="text-muted-foreground">{c.field}: </span>
          {c.from} <ArrowRight className="inline size-3 text-muted-foreground" aria-label="to" /> {c.to}
        </li>
      ))}
    </ul>
  );
}

function Details({
  details,
  people,
  currency,
}: {
  details: unknown;
  people: Record<string, string>;
  currency?: string | null;
}) {
  const changes = readChanges(details, people, currency);
  if (changes) return <ChangeList changes={changes} />;
  if (details == null || (typeof details === "object" && Object.keys(details).length === 0)) return null;
  return (
    <details className="relative z-10 max-w-md text-[13px]">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Details</summary>
      <div className="mt-2">
        <JsonView value={details} />
      </div>
    </details>
  );
}

export function auditColumns({
  people,
  tab = true,
  user = true,
  entity = true,
}: {
  people: Record<string, string>;
  tab?: boolean;
  user?: boolean;
  entity?: boolean;
}): Column<AuditRow>[] {
  return [
    {
      key: "what",
      header: "What happened",
      cell: (a) => {
        const { label, tone } = ledgerAction(a.source, a.action);
        return (
          <div className="space-y-1">
            <Pill tone={tone}>{label}</Pill>
            {entity && a.source === "expense" && a.entityLabel && (
              <Link
                to="/expenses/$expenseId"
                params={{ expenseId: a.entityId }}
                className="block max-w-56 truncate hover:underline"
              >
                {a.entityLabel}
              </Link>
            )}
          </div>
        );
      },
    },
    {
      key: "changes",
      header: "Changes",
      cell: (a) => <Details details={a.details} people={people} currency={a.tabCurrency} />,
    },
    ...(user
      ? [
          {
            key: "who",
            header: "By",
            cell: (a: AuditRow) => (
              <div>
                <PersonLink id={a.userId} name={a.userName ?? a.userEmail} className="max-w-44" />
                {a.clientName && <div className="text-xs text-muted-foreground">with {a.clientName}</div>}
              </div>
            ),
          },
        ]
      : []),
    ...(tab
      ? [{ key: "tab", header: "Tab", cell: (a: AuditRow) => <TabLink id={a.tabId} name={a.tabName} /> }]
      : []),
    { key: "at", header: "When", cell: (a) => <Time value={a.at} className="text-muted-foreground" /> },
  ];
}

export function ruleColumns({ tab = true, owner = true }: { tab?: boolean; owner?: boolean } = {}): Column<RuleRow>[] {
  return [
    {
      key: "rule",
      header: "Repeating expense",
      cell: (r) => (
        <div>
          <div className="max-w-64 truncate font-medium">{r.template.description || "No description"}</div>
          <div className="text-xs text-muted-foreground">
            {describeSchedule(r.schedule)}
            {r.sourceClientName && ` · made with ${r.sourceClientName}`}
          </div>
        </div>
      ),
    },
    ...(owner
      ? [
          {
            key: "owner",
            header: "Owner",
            cell: (r: RuleRow) => <PersonLink id={r.ownerUserId} name={r.ownerName} className="max-w-40" />,
          },
        ]
      : []),
    ...(tab
      ? [
          {
            key: "tab",
            header: "Tab",
            cell: (r: RuleRow) => <TabLink id={r.tabId} name={r.tabName} />,
          },
        ]
      : []),
    {
      key: "amount",
      header: "Amount",
      align: "right",
      cell: (r) => (
        <span className="whitespace-nowrap font-medium">{fmtMoney(r.template.amount, r.template.currency)}</span>
      ),
    },
    { key: "status", header: "Status", cell: (r) => <StatusPill code={r.overdue ? "overdue" : r.status} /> },
    {
      key: "posted",
      header: "Posted",
      align: "right",
      cell: (r) => `${r.postedCount}${r.maxCount ? ` of ${r.maxCount}` : ""}`,
    },
    {
      key: "next",
      header: "Next",
      cell: (r) =>
        r.status === "active" ? (
          <Time value={`${r.nextDueKey}T00:00`} exact="date" />
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    { key: "last", header: "Last", cell: (r) => <Time value={r.lastPostedAt} className="text-muted-foreground" /> },
  ];
}

function LogTarget({ row }: { row: LogRow }): ReactNode {
  const label = row.targetLabel || row.targetId;
  if (!label) return null;
  const className = "hover:underline";
  if (row.targetType === "user" && row.targetId) {
    return (
      <Link to="/users/$userId" params={{ userId: row.targetId }} className={className}>
        {label}
      </Link>
    );
  }
  if (row.targetType === "tab" && row.targetId) {
    return (
      <Link to="/tabs/$tabId" params={{ tabId: row.targetId }} className={className}>
        {label}
      </Link>
    );
  }
  if (row.targetType === "app" && row.targetId) {
    return (
      <Link to="/apps/$clientId" params={{ clientId: row.targetId }} className={className}>
        {label}
      </Link>
    );
  }
  return label;
}

function LogDetails({ details }: { details: Record<string, unknown> | null }) {
  if (!details) return null;
  const { reason, note, changes, days, count, app, error, result, userId: _, ...rest } = details;
  const lines = [
    reason && `“${String(reason)}”`,
    note && String(note),
    typeof days === "number" && `For ${days} ${days === 1 ? "day" : "days"}`,
    typeof count === "number" && `${count} ${count === 1 ? "job" : "jobs"}`,
    app && String(app),
    error && String(error),
    result === "busy" && "It was already running",
  ].filter(Boolean) as string[];
  const parsed = changes ? readChanges(changes, {}) : null;
  return (
    <div className="max-w-md space-y-1 whitespace-pre-wrap break-words text-[13px]">
      {lines.map((l) => (
        <div key={l}>{l}</div>
      ))}
      {parsed && <ChangeList changes={parsed} />}
      {Object.keys(rest).length > 0 && <Details details={rest} people={{}} />}
    </div>
  );
}

export function logColumns({ target = true }: { target?: boolean } = {}): Column<LogRow>[] {
  return [
    {
      key: "action",
      header: "Action",
      cell: (l) => {
        const { label, tone } = adminAction(l.action);
        return (
          <div className="space-y-1">
            <Pill tone={tone}>{label}</Pill>
            {target && (
              <div className="max-w-64 truncate">
                <LogTarget row={l} />
              </div>
            )}
          </div>
        );
      },
    },
    { key: "details", header: "Details", cell: (l) => <LogDetails details={l.details} /> },
    { key: "admin", header: "Admin", cell: (l) => <span className="text-soft">{l.adminEmail}</span> },
    { key: "at", header: "When", cell: (l) => <Time value={l.createdAt} className="text-muted-foreground" /> },
  ];
}
