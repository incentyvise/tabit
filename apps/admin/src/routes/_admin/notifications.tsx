import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import { describeUserAgent, fmtNumber, fmtPercent } from "@/lib/format";
import { BarList, ErrorState, LoadingBlock, PageHeader, Section, Stat, StatGrid, Time } from "@/components/common";
import { DataTable } from "@/components/data-table";
import { PersonLink } from "@/components/person";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_admin/notifications")({
  component: NotificationsPage,
});

function NotificationsPage() {
  const query = useQuery(orpc.push.queryOptions());
  const { totals, byPlatform, byService, recent } = query.data ?? {};
  return (
    <>
      <PageHeader
        title="Notifications"
        description="Which devices get push messages."
        actions={
          <Button asChild variant="quiet">
            <Link to="/queue">See the jobs that send them</Link>
          </Button>
        }
      />
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : !totals ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-4">
          <StatGrid>
            <Stat
              label="Users with push"
              value={fmtNumber(totals.users)}
              hint={`${fmtPercent(totals.users, totals.allUsers)} of all users`}
            />
            <Stat label="Devices" value={fmtNumber(totals.subscriptions)} />
            <Stat label="Turned on this week" value={fmtNumber(totals.new7d)} />
          </StatGrid>
          <div className="grid gap-4 md:grid-cols-2">
            <Section title="By device">
              <BarList format={fmtNumber} items={byPlatform!.map((p) => ({ name: p.name, value: p.count }))} />
            </Section>
            <Section title="By push service">
              <BarList format={fmtNumber} items={byService!.map((p) => ({ name: p.name, value: p.count }))} />
            </Section>
          </div>
          <Section title="Turned on last" flush>
            <DataTable
              rows={recent}
              rowKey={(s) => s.id}
              empty="Nobody has push on yet."
              columns={[
                { key: "user", header: "User", cell: (s) => <PersonLink id={s.userId} name={s.userName} /> },
                { key: "device", header: "Device", cell: (s) => describeUserAgent(s.userAgent) },
                {
                  key: "service",
                  header: "Push service",
                  cell: (s) => <span className="text-muted-foreground">{s.endpointHost}</span>,
                },
                { key: "at", header: "When", cell: (s) => <Time value={s.createdAt} className="text-muted-foreground" /> },
              ]}
            />
          </Section>
        </div>
      )}
    </>
  );
}
