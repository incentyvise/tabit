import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot } from "lucide-react";
import { toast } from "sonner";
import { adminRpc, orpc } from "@/lib/orpc";
import { fmtNumber, plural } from "@/lib/format";
import {
  CopyId, ErrorState, KeyValue, LoadingBlock, PageHeader, Pill, Section, Stat, StatGrid, Time,
} from "@/components/common";
import { ConfirmButton } from "@/components/confirm";
import { DataTable } from "@/components/data-table";
import { PersonCell } from "@/components/person";
import { useWebhookColumns } from "@/components/webhook-table";

export const Route = createFileRoute("/_admin/apps/$clientId")({
  component: AppPage,
});

function AppPage() {
  const { clientId } = Route.useParams();
  const queryClient = useQueryClient();
  const query = useQuery(orpc.apps.get.queryOptions({ input: { clientId } }));
  const webhookColumns = useWebhookColumns({ app: false });
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <LoadingBlock />;
  const { app, users, webhooks } = query.data;

  const setDisabled = async (disabled: boolean, reason?: string) => {
    await adminRpc.apps.setDisabled({ clientId, disabled, reason });
    toast.success(disabled ? "Turned off" : "Turned on");
    await queryClient.invalidateQueries({ queryKey: orpc.apps.key() });
  };

  return (
    <>
      <PageHeader
        documentTitle={app.label}
        leading={
          <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-quiet text-quiet-foreground">
            <Bot className="size-6" />
          </span>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            {app.label}
            {app.verifiedAs && <Pill tone="positive">Verified</Pill>}
            {app.disabled && <Pill tone="negative">Off</Pill>}
          </span>
        }
        description={app.host ?? "It gave no address."}
        actions={
          app.disabled ? (
            <ConfirmButton
              variant="positive"
              title={`Turn on ${app.label}?`}
              description="The people who had connected it can use it again. Webhooks it had may need setting up again."
              confirmLabel="Turn on"
              onConfirm={() => setDisabled(false)}
            >
              Turn on
            </ConfirmButton>
          ) : (
            <ConfirmButton
              variant="destructive"
              title={`Turn off ${app.label}?`}
              description={`It loses access to ${plural(app.users, "account")} right away${
                app.webhooks ? `, and ${plural(app.webhooks, "webhook")} will be deleted` : ""
              }. You can turn it on again.`}
              reason={{ label: "Why", placeholder: "Only admins see this" }}
              confirmLabel="Turn off"
              destructive
              onConfirm={(reason) => setDisabled(true, reason || undefined)}
            >
              Turn off
            </ConfirmButton>
          )
        }
      />
      <div className="space-y-4">
        <StatGrid>
          <Stat label="Users" value={fmtNumber(app.users)} />
          <Stat label="Entries added" value={fmtNumber(app.writes)} />
          <Stat label="Webhooks" value={fmtNumber(app.webhooks)} />
          <Stat label="Last used" value={<Time value={app.lastUsedAt} />} />
        </StatGrid>
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <Section title="Who uses it" className="lg:col-span-2" flush>
            <DataTable
              rows={users}
              rowKey={(u) => u.userId}
              empty="Nobody has it connected."
              columns={[
                {
                  key: "user",
                  header: "User",
                  cell: (u) => <PersonCell user={{ ...u, id: u.userId, username: null }} />,
                },
                {
                  key: "scopes",
                  header: "May",
                  cell: (u) => <span className="text-muted-foreground">{u.scopes.join(", ") || "—"}</span>,
                },
                { key: "writes", header: "Entries added", align: "right", cell: (u) => fmtNumber(u.writes) },
                { key: "since", header: "Connected", cell: (u) => <Time value={u.connectedAt} exact="date" /> },
              ]}
            />
          </Section>
          <Section title="Details">
            <KeyValue
              items={[
                ["Calls itself", app.name],
                ["Website", app.uri ?? "—"],
                ["Sends people to", app.redirectUris.join(", ") || "—"],
                ["Registered", <Time key="c" value={app.createdAt} exact="datetime" />],
                ["Id", <CopyId key="i" value={app.clientId} label="app id" />],
              ]}
            />
          </Section>
        </div>
        <Section title="Webhooks" flush>
          <DataTable rows={webhooks} rowKey={(w) => w.id} columns={webhookColumns} empty="It has no webhooks." />
        </Section>
      </div>
    </>
  );
}
