import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Share2 } from "lucide-react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { trackEvent } from "@/lib/analytics";
import { copyText } from "@/lib/copy-text";
import {
  friendTokenQuery,
  queryKeys,
  tabInviteTokenQuery,
} from "@/lib/queries";
import { appConfig } from "@/src/config";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Card } from "@/components/rows";
import { Sheet, useSheet } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type InviteShareProps =
  | { kind: "tab"; tabId: string; tabName: string }
  | { kind: "friend" };

/** QR code, share and copy for an invite link, plus a way to revoke it. */
export function InviteShare(props: InviteShareProps) {
  const isTab = props.kind === "tab";
  const tabId = isTab ? props.tabId : "";
  const queryClient = useQueryClient();
  const tabLink = useQuery({ ...tabInviteTokenQuery(tabId), enabled: isTab });
  const friendLink = useQuery({ ...friendTokenQuery(), enabled: !isTab });
  const { data: url, error } = isTab ? tabLink : friendLink;

  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [askReset, setAskReset] = useState(false);
  const codeSheet = useSheet("invite-code");

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function handleCopy() {
    if (!url) return;
    const ok = await copyText(url);
    setCopied(ok);
    setCopyFailed(!ok);
    if (ok) trackEvent("invite_link_shared", { kind: props.kind, method: "copy" });
  }

  async function handleShare() {
    if (!url) return;
    try {
      await navigator.share({
        title:
          props.kind === "tab"
            ? `Join ${props.tabName} on ${appConfig.name}`
            : `Add me on ${appConfig.name}`,
        text:
          props.kind === "tab"
            ? `Join "${props.tabName}" on ${appConfig.name} so we can split expenses`
            : `Add me on ${appConfig.name} so we can split expenses`,
        url,
      });
      trackEvent("invite_link_shared", { kind: props.kind, method: "share" });
    } catch (err) {
      // Closing the share sheet isn't a failure.
      if (!(err instanceof Error && err.name === "AbortError")) await handleCopy();
    }
  }

  async function handleReset() {
    setResetting(true);
    const result = isTab
      ? await api.tabInvites.resetToken(tabId)
      : await api.friends.resetToken();
    setResetting(false);
    setAskReset(false);
    if (!result.success) {
      toast.error(result.error ?? "Couldn’t reset the link");
      return;
    }
    queryClient.setQueryData(
      isTab ? queryKeys.tabInviteToken(tabId) : queryKeys.friendToken,
      result.url,
    );
    toast.success("New link ready. The old one no longer works.");
  }

  const canShare = typeof navigator.share === "function";

  if (error && !url) {
    return (
      <Card className="text-center">
        <p role="alert">{error.message}</p>
        <Button
          variant="quiet"
          className="mt-3"
          onClick={() => void (isTab ? tabLink : friendLink).refetch()}
        >
          Try again
        </Button>
      </Card>
    );
  }

  // Same layout while the link loads, so nothing jumps when it arrives.
  return (
    <Card aria-busy={!url}>
      <div className="flex items-center gap-4">
        <button
          type="button"
          aria-label="Show the QR code larger"
          disabled={!url}
          onClick={codeSheet.show}
          className="shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
        >
          {url ? <QRImage value={url} size={112} /> : <Skeleton className="size-28 rounded-xl" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {props.kind === "tab" ? `${props.tabName} invite` : "Your friend link"}
          </p>
          <p className="text-sm text-muted-foreground">
            Works for anyone until it expires. Tap the code to make it bigger.
          </p>
        </div>
      </div>
      <div className="mt-3 flex gap-2.5">
        {canShare && (
          <Button className="flex-1 px-2.5" onClick={() => void handleShare()} disabled={!url}>
            <Share2 />
            Share
          </Button>
        )}
        <Button
          variant={canShare ? "quiet" : "default"}
          className="flex-1 px-2.5"
          onClick={() => void handleCopy()}
          disabled={!url}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      {copyFailed && (
        <div className="pt-3 text-center text-sm">
          <p className="text-negative-text">Couldn’t copy. Select the link below instead.</p>
          <p className="select-all break-all pt-1 text-muted-foreground">{url}</p>
        </div>
      )}
      <Button
        variant="link"
        size="inline"
        className="mx-auto -mb-2 mt-1.5 flex font-medium text-muted-foreground"
        disabled={resetting || !url}
        onClick={() => setAskReset(true)}
      >
        Reset link
      </Button>

      <Sheet
        sheet={codeSheet}
        title={props.kind === "tab" ? `Join ${props.tabName}` : "Add me as a friend"}
      >
        <div className="grid justify-items-center gap-3 pb-4 pt-3 text-center">
          {url && <QRImage value={url} size={280} />}
          <p className="text-soft">Point another phone’s camera at this code.</p>
        </div>
      </Sheet>
      <ConfirmDialog
        open={askReset}
        onOpenChange={setAskReset}
        title="Reset this link?"
        description={
          isTab
            ? "Every link and QR code shared for this tab, by you or other members, stops working. People already in the tab stay."
            : "Links and QR codes you’ve already shared stop working. Your friends stay."
        }
        confirmLabel="Reset link"
        pending={resetting}
        onConfirm={() => void handleReset()}
      />
    </Card>
  );
}

function QRImage({ value, size }: { value: string; size: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    // Drawn larger than shown so it stays sharp on high-density screens.
    QRCode.toDataURL(value, { width: size * 3, margin: 1 })
      .then((dataUrl) => {
        if (!cancelled) setSrc(dataUrl);
      })
      .catch(() => {
        // Share and copy still work without the picture.
      });
    return () => {
      cancelled = true;
    };
  }, [value, size]);

  return (
    <span
      style={{ width: size, height: size }}
      className="block rounded-xl bg-white p-1"
    >
      {src && <img src={src} alt="Invite QR code" className="size-full" />}
    </span>
  );
}
