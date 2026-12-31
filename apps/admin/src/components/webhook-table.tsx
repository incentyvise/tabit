import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { adminRpc, orpc, type AdminData, type Rows } from "@/lib/orpc";
import { StatusPill, Time } from "@/components/common";
import { ConfirmButton } from "@/components/confirm";
import type { Column } from "@/components/data-table";
import { PersonLink } from "@/components/person";
import { Link } from "@tanstack/react-router";

export type WebhookRow = Rows<AdminData["webhooks"]["list"]>;

export function useWebhookColumns({ app = true }: { app?: boolean } = {}): Column<WebhookRow>[] {
  const queryClient = useQueryClient();
  return [
    {
      key: "url",
      header: "Address",
      cell: (w) => (
        <div>
          <Link
            to="/webhooks"
            search={{ id: w.id }}
            className="row-link block max-w-64 truncate font-medium"
            title="See its deliveries"
          >
            {w.host}
          </Link>
          {app && <div className="text-xs text-muted-foreground">{w.clientLabel}</div>}
        </div>
      ),
    },
    { key: "user", header: "User", cell: (w) => <PersonLink id={w.userId} name={w.userName} className="max-w-40" /> },
    {
      key: "status",
      header: "Status",
      cell: (w) => (
        <div className="space-y-0.5">
          <StatusPill code={w.status} />
          {w.disabledReason && <div className="max-w-60 text-xs text-muted-foreground">{w.disabledReason}</div>}
          {w.status === "failing" && w.failingSince && (
            <div className="text-xs text-muted-foreground">
              since <Time value={w.failingSince} />
            </div>
          )}
        </div>
      ),
    },
    {
      key: "week",
      header: "This week",
      align: "right",
      cell: (w) => (
        <span className="whitespace-nowrap">
          {w.deliveries7d} sent
          {w.failed7d > 0 && <span className="text-danger-text">, {w.failed7d} failed</span>}
        </span>
      ),
    },
    { key: "ok", header: "Last delivered", cell: (w) => <Time value={w.lastSuccessAt} className="text-muted-foreground" /> },
    {
      key: "act",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      cell: (w) => {
        const enable = w.status === "disabled";
        return (
          <ConfirmButton
            variant="ghost"
            size="sm"
            className="relative z-10"
            title={enable ? `Turn on the webhook to ${w.host}?` : `Turn off the webhook to ${w.host}?`}
            description={
              enable
                ? "Its failures are cleared and new changes are sent again. Missed ones aren’t."
                : "The app stops hearing about changes, and what is waiting is dropped."
            }
            confirmLabel={enable ? "Turn on" : "Turn off"}
            destructive={!enable}
            onConfirm={async () => {
              await adminRpc.webhooks.setEnabled({ id: w.id, enabled: enable });
              toast.success(enable ? "Turned on" : "Turned off");
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: orpc.webhooks.key() }),
                queryClient.invalidateQueries({ queryKey: orpc.apps.key() }),
              ]);
            }}
          >
            {enable ? "Turn on" : "Turn off"}
          </ConfirmButton>
        );
      },
    },
  ];
}
