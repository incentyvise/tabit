import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Receipt } from "lucide-react";
import { orpc } from "@/lib/orpc";
import { fmtDate, fmtMoney } from "@/lib/format";
import { splitType } from "@/lib/labels";
import { CopyId, ErrorState, KeyValue, LoadingBlock, PageHeader, Pill, Section, Time } from "@/components/common";
import { DataTable } from "@/components/data-table";
import { auditColumns, TabLink, Via } from "@/components/ledger";
import { PersonLink } from "@/components/person";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_admin/expenses/$expenseId")({
  component: ExpensePage,
});

function ExpensePage() {
  const { expenseId } = Route.useParams();
  const query = useQuery(orpc.expenses.get.queryOptions({ input: { expenseId } }));
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <LoadingBlock />;
  const { expense: e, splits, history, reactions } = query.data;
  const foreign = e.currency !== e.tabCurrency;
  const shares = splits.reduce((sum, s) => sum + s.amount, 0);
  const off = Math.abs(shares - e.amount) > 0.005;

  return (
    <>
      <PageHeader
        documentTitle={e.description || "Expense"}
        leading={
          <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-quiet text-quiet-foreground">
            <Receipt className="size-6" />
          </span>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            {e.description || "No description"}
            {e.deletedAt && <Pill tone="negative">Deleted</Pill>}
            <Via row={e} />
          </span>
        }
        description={`${fmtMoney(e.amount, e.tabCurrency)} on ${fmtDate(e.expenseDate)}`}
        actions={
          <Button asChild variant="quiet">
            <Link to="/tabs/$tabId" params={{ tabId: e.tabId }}>
              Open tab
            </Link>
          </Button>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Details">
          <KeyValue
            items={[
              ["Total", fmtMoney(e.amount, e.tabCurrency)],
              ...(foreign
                ? ([
                    ["Entered as", fmtMoney(e.originalAmount, e.currency)],
                    [
                      "Rate used",
                      `1 ${e.currency} = ${(e.amount / e.originalAmount).toLocaleString(undefined, { maximumSignificantDigits: 6 })} ${e.tabCurrency}`,
                    ],
                  ] as Array<[string, string]>)
                : []),
              ["Paid by", <PersonLink key="p" id={e.paidByUserId} name={e.paidByName} />],
              ["Split", splitType(e.splitType)],
              ["Tab", <TabLink key="t" id={e.tabId} name={e.tabName} />],
              ["Date", <Time key="d" value={e.expenseDate} exact="date" />],
              ["Added", <Time key="a" value={e.createdAt} exact="datetime" />],
              ...(e.deletedAt
                ? ([["Deleted", <Time key="x" value={e.deletedAt} exact="datetime" />]] as Array<[string, React.ReactNode]>)
                : []),
              ...(e.rulePostedFor ? ([["Repeats, due", e.rulePostedFor]] as Array<[string, string]>) : []),
              ...(reactions.length
                ? ([
                    [
                      "Reactions",
                      <span key="r" className="flex flex-wrap gap-2">
                        {reactions.map((r) => (
                          <span key={r.userId + r.emoji} title={r.name ?? undefined}>
                            {r.emoji}
                          </span>
                        ))}
                      </span>,
                    ],
                  ] as Array<[string, React.ReactNode]>)
                : []),
              ["Id", <CopyId key="i" value={e.id} label="expense id" />],
            ]}
          />
        </Section>
        <Section title="Shares" className="lg:col-span-2" flush>
          <DataTable
            rows={splits}
            rowKey={(s) => s.id}
            empty="Nobody has a share of this expense."
            columns={[
              { key: "person", header: "Person", cell: (s) => <PersonLink id={s.userId} name={s.name} /> },
              ...(splits.some((s) => s.weight != null)
                ? [
                    {
                      key: "weight",
                      header: e.splitType === "percent" ? "Percent" : "Shares",
                      align: "right" as const,
                      cell: (s: (typeof splits)[number]) => s.weight ?? "—",
                    },
                  ]
                : []),
              { key: "amount", header: "Owes", align: "right", cell: (s) => fmtMoney(s.amount, e.tabCurrency) },
            ]}
          />
          <div className="flex justify-between border-t border-border-subtle px-5 py-3 text-sm">
            <span className={off ? "text-danger-text" : "text-muted-foreground"}>
              {off ? `The shares don’t add up to ${fmtMoney(e.amount, e.tabCurrency)}` : "Total"}
            </span>
            <span className="font-medium tabular-nums">{fmtMoney(shares, e.tabCurrency)}</span>
          </div>
        </Section>
        <Section title="History" className="lg:col-span-3" flush>
          <DataTable
            rows={history.items}
            rowKey={(a) => a.id}
            empty="No changes recorded."
            columns={auditColumns({ people: history.people, tab: false, entity: false })}
          />
        </Section>
      </div>
    </>
  );
}
