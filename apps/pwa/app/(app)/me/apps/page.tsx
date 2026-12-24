import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Check, Copy, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { RowsSkeleton } from "@/components/page-skeletons";
import { QueryErrorInline } from "@/components/query-error";
import { Card, IconBubble } from "@/components/rows";
import { BackButton, Screen, ScreenHeader, SectionTitle } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { getApiUrl } from "@/lib/api";
import { copyText } from "@/lib/copy-text";
import { formatAbsoluteDate } from "@/lib/format-date";
import { connectedAppsQuery, queryKeys } from "@/lib/queries";
import { orpcClient } from "@/src/lib/orpc-client";

/**
 * AI apps (Claude, ChatGPT, Cursor…) connected to the account, plus the address
 * to add Tab to one. Disconnecting takes access away immediately.
 */
export function ConnectedAppsPage() {
  const queryClient = useQueryClient();
  const address = `${getApiUrl().replace(/\/$/, "")}/mcp`;
  const { data: apps, isError, refetch, isFetching } = useQuery(connectedAppsQuery());
  const [copied, setCopied] = useState(false);
  const [leaving, setLeaving] = useState<{ clientId: string; label: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    if (await copyText(address)) setCopied(true);
    else toast.error("Couldn’t copy. Press and hold the address instead.");
  }

  async function disconnect() {
    if (!leaving) return;
    setDisconnecting(true);
    try {
      await orpcClient.connectedApps.revoke({ clientId: leaving.clientId });
      toast.success(`${leaving.label} disconnected`);
      setAsking(false);
      await queryClient.invalidateQueries({ queryKey: queryKeys.connectedApps });
    } catch {
      toast.error("Couldn’t disconnect it. Try again.");
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <Screen
      className="px-4 pb-6"
      header={<ScreenHeader left={<BackButton href="/me" />} title="Connected apps" />}
    >
      <p className="px-1 pb-3.5 pt-2 text-soft">
        Let Claude, ChatGPT, Cursor or another AI app read your tabs and add expenses for you. Add
        this address there as a custom connector, then sign in when it asks.
      </p>
      <Card className="first:mt-0">
        <p className="font-semibold">Your connection address</p>
        <p className="select-all break-all pt-1 text-soft">{address}</p>
        <Button className="mt-3 w-full" onClick={() => void copy()}>
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy address"}
        </Button>
      </Card>

      <SectionTitle>Has access</SectionTitle>
      {apps ? (
        apps.length === 0 ? (
          <p className="px-1 text-muted-foreground">No apps connected yet.</p>
        ) : (
          <ul>
            {apps.map((app) => (
              <li
                key={app.clientId}
                className="flex items-center gap-3 border-b border-border px-1 py-3 last:border-0"
              >
                <IconBubble icon={Bot} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-medium">
                    <span className="truncate">{app.name}</span>
                    {app.verifiedAs && (
                      <ShieldCheck size={16} aria-label="Verified" className="shrink-0 text-link" />
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {[
                      app.host,
                      app.scopes.includes("tab:write") ? "can read and add" : "can only read",
                      `since ${formatAbsoluteDate(app.connectedAt)}`,
                      `live updates ${app.liveUpdates}`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
                <Button
                  variant="link"
                  size="inline"
                  className="font-medium text-muted-foreground"
                  aria-label={`Disconnect ${app.label}`}
                  onClick={() => {
                    setLeaving({ clientId: app.clientId, label: app.label });
                    setAsking(true);
                  }}
                >
                  Disconnect
                </Button>
              </li>
            ))}
          </ul>
        )
      ) : isError ? (
        <QueryErrorInline
          message="We couldn’t load your apps."
          retrying={isFetching}
          onRetry={() => void refetch()}
        />
      ) : (
        <RowsSkeleton count={2} className="-mx-4" />
      )}

      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Disconnect ${leaving?.label}?`}
        description="It can’t see or change your tabs any more, from right now. Expenses it already added stay."
        confirmLabel="Disconnect"
        pending={disconnecting}
        onConfirm={() => void disconnect()}
      />
    </Screen>
  );
}
