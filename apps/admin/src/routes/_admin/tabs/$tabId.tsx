import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { orpc } from "@/lib/orpc";
import { displayName, fmtDate, fmtMoney, fmtNumber, plural, tabTitle } from "@/lib/format";
import {
  CopyId, Empty, ErrorState, KeyValue, LoadingBlock, PageHeader, Pill, Section, Stat, StatGrid, Time,
} from "@/components/common";
import { DataTable } from "@/components/data-table";
import { auditColumns, expenseColumns, paymentColumns, ruleColumns } from "@/components/ledger";
import { AdminHistory, Notes } from "@/components/notes";
import { PersonAvatar, PersonCell, PersonLink } from "@/components/person";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_admin/tabs/$tabId")({
  component: TabPage,
});

const FEW = 10;

function TabPage() {
  const { tabId } = Route.useParams();
  const query = useQuery(orpc.tabs.get.queryOptions({ input: { tabId } }));
  const expenses = useQuery(orpc.expenses.list.queryOptions({ input: { tabId, limit: FEW } }));
  const payments = useQuery(orpc.settlements.queryOptions({ input: { tabId, limit: FEW } }));
  const audit = useQuery(orpc.audit.list.queryOptions({ input: { tabId, limit: FEW } }));
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <LoadingBlock rows={4} />;

  const { tab, totals, members, participants, recurringRules, invites, balances, transfers, residualMinorUnits } =
    query.data;
  const title = tabTitle({ ...tab, memberNames: members.map(displayName).join(" and ") });
  const money = (n: number) => fmtMoney(n, tab.currency);
  const others = participants.filter((p) => p.kind !== "member" && !p.userId);
  const open = balances.filter((b) => Math.abs(b.amount) > 0.004);

  return (
    <>
      <PageHeader
        documentTitle={title}
        leading={
          <span className="flex -space-x-3">
            {members.slice(0, 3).map((m) => (
              <PersonAvatar
                key={m.userId}
                id={m.userId}
                pictureId={m.pictureId}
                className="size-12 ring-4 ring-background"
              />
            ))}
          </span>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            {title}
            {tab.isDirect && <Pill>Friends</Pill>}
            {tab.archivedAt && <Pill>Archived</Pill>}
          </span>
        }
        description={`${tab.currency}, since ${fmtDate(tab.createdAt)}`}
      />

      <div className="space-y-4">
        {residualMinorUnits !== 0 && (
          <Section className="border border-danger-strong">
            <p className="flex items-center gap-2 text-sm">
              <AlertTriangle className="size-4 shrink-0 text-danger-text" />
              The balances of this tab don’t cancel out. An expense in it has shares that don’t match its total.
              <Link to="/checks" className="text-link hover:underline">
                Open data checks
              </Link>
            </p>
          </Section>
        )}
        <StatGrid>
          <Stat label="Spent" value={money(totals.expenseVolume)} />
          <Stat
            label="Expenses"
            value={fmtNumber(totals.expenses)}
            hint={totals.deletedExpenses ? `${totals.deletedExpenses} more deleted` : undefined}
          />
          <Stat label="Paid back" value={money(totals.settlementVolume)} hint={plural(totals.settlements, "payment")} />
          <Stat label="Still owed" value={money(balances.reduce((sum, b) => sum + Math.max(b.amount, 0), 0))} />
        </StatGrid>

        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Balances">
            {open.length === 0 ? (
              <p className="text-sm text-muted-foreground">Everyone is settled up.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {open.map((b) => (
                  <li key={b.participantId} className="flex items-center justify-between gap-3">
                    <PersonLink id={b.userId} name={b.name} />
                    <span className={b.amount > 0 ? "text-positive-text" : "text-negative-text"}>
                      {b.amount > 0 ? "is owed" : "owes"}{" "}
                      <span className="font-medium tabular-nums">{money(Math.abs(b.amount))}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Who pays whom" description="The fewest payments that settle the tab">
            {transfers.length === 0 ? (
              <p className="text-sm text-muted-foreground">No payments needed.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {transfers.map((t, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <span className="truncate">{t.fromName}</span>
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-label="pays" />
                    <span className="truncate">{t.toName}</span>
                    <span className="ml-auto font-medium tabular-nums">{money(t.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Section title={plural(members.length, "member")} className="lg:col-span-2" flush>
            <DataTable
              rows={members}
              rowKey={(m) => m.userId}
              empty="Nobody is in this tab."
              columns={[
                { key: "person", header: "Person", cell: (m) => <PersonCell user={{ ...m, id: m.userId }} /> },
                { key: "username", header: "Username", cell: (m) => (m.username ? `@${m.username}` : "—") },
                { key: "role", header: "Role", cell: (m) => (m.role === "owner" ? "Owner" : m.role === "admin" ? "Admin" : "Member") },
              ]}
            />
            {others.length > 0 && (
              <div className="border-t border-border-subtle px-5 py-4 text-sm">
                <h3 className="mb-2 font-medium">Not in the tab as members</h3>
                <ul className="space-y-1.5">
                  {others.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center gap-2">
                      {p.displayName}
                      <span className="text-muted-foreground">
                        {p.mergedInto
                          ? `merged into ${p.mergedInto}`
                          : `placeholder${p.createdByName ? `, added by ${p.createdByName}` : ""}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Section>
          <div className="space-y-4">
            <Section title="Details">
              <KeyValue
                items={[
                  ["Currency", tab.currency],
                  ["Created", <Time key="c" value={tab.createdAt} exact="datetime" />],
                  ...(tab.archivedAt
                    ? ([["Archived", <Time key="a" value={tab.archivedAt} exact="datetime" />]] as Array<
                        [string, React.ReactNode]
                      >)
                    : []),
                  ["Id", <CopyId key="i" value={tab.id} label="tab id" />],
                ]}
              />
              {invites.length > 0 && (
                <div className="mt-5 border-t border-border-subtle pt-4 text-sm">
                  <h3 className="mb-2 font-medium">Open invites</h3>
                  <ul className="space-y-1.5 text-muted-foreground">
                    {invites.map((i) => (
                      <li key={i.id}>
                        {i.kind === "link" ? "Link" : (i.toName ?? "Someone")}, from {i.fromName ?? "a member"},{" "}
                        <Time value={i.createdAt} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Section>
          </div>
        </div>

        <Section
          title="Latest expenses"
          flush
          actions={
            <Button asChild variant="ghost" size="sm">
              <Link to="/expenses" search={{ tabId, deleted: "include" }}>
                All expenses
              </Link>
            </Button>
          }
        >
          <DataTable
            rows={expenses.data?.items}
            loading={expenses.isPending}
            rowKey={(e) => e.id}
            columns={expenseColumns({ tab: false })}
            empty={expenses.error?.message ?? "No expenses yet."}
          />
        </Section>

        <Section
          title="Latest payments"
          flush
          actions={
            <Button asChild variant="ghost" size="sm">
              <Link to="/payments" search={{ tabId }}>
                All payments
              </Link>
            </Button>
          }
        >
          <DataTable
            rows={payments.data?.items}
            loading={payments.isPending}
            rowKey={(s) => s.id}
            columns={paymentColumns({ tab: false })}
            empty={payments.error?.message ?? "No payments yet."}
          />
        </Section>

        {recurringRules.length > 0 && (
          <Section title="Repeating expenses" flush>
            <DataTable rows={recurringRules} rowKey={(r) => r.id} columns={ruleColumns({ tab: false })} />
          </Section>
        )}

        <Section
          title="Latest changes"
          flush
          actions={
            <Button asChild variant="ghost" size="sm">
              <Link to="/audit" search={{ tabId }}>
                All changes
              </Link>
            </Button>
          }
        >
          {audit.isError ? (
            <Empty>{audit.error.message}</Empty>
          ) : (
            <DataTable
              rows={audit.data?.items}
              loading={audit.isPending}
              rowKey={(a) => a.id}
              columns={auditColumns({ people: audit.data?.people ?? {}, tab: false })}
              empty="No changes recorded."
            />
          )}
        </Section>

        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Notes targetType="tab" targetId={tabId} />
          <AdminHistory targetType="tab" targetId={tabId} />
        </div>
      </div>
    </>
  );
}
