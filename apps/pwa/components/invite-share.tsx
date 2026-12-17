import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Loader2, RotateCcw, Share2 } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { QRSkeleton } from "@/components/page-skeletons";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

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
    if (!result.success) {
      toast.error(result.error ?? "Couldn't reset the link");
      return;
    }
    queryClient.setQueryData(
      isTab ? queryKeys.tabInviteToken(tabId) : queryKeys.friendToken,
      result.url,
    );
    toast.success("New link ready. The old one no longer works.");
  }

  if (error && !url) {
    return (
      <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
        {error.message}
      </div>
    );
  }

  const canShare = typeof navigator.share === "function";

  // Same layout while the link loads, so nothing jumps when it arrives.
  return (
    <div className="flex flex-col items-center gap-4" aria-busy={!url}>
      {url ? <QRImage value={url} /> : <QRSkeleton />}
      {/* Phones: above the code, which would push them off small screens. */}
      <div className="flex w-full max-w-xs flex-wrap gap-2 max-md:-order-1">
        {canShare && (
          <Button
            size="lg"
            className="h-11 flex-1 px-3"
            onClick={handleShare}
            disabled={!url}
          >
            <Share2 />
            Share link
          </Button>
        )}
        <Button
          variant={canShare ? "outline" : "default"}
          size="lg"
          className="h-11 flex-1 px-3"
          onClick={handleCopy}
          disabled={!url}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
      {copyFailed && (
        <div className="space-y-1 text-center">
          <p className="text-xs text-destructive">
            Couldn't copy. Select the link below instead.
          </p>
          <p className="select-all break-all text-xs text-muted-foreground">
            {url}
          </p>
        </div>
      )}
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            disabled={resetting || !url}
          >
            {resetting ? <Loader2 className="animate-spin" /> : <RotateCcw />}
            Reset link
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent className="max-w-[90vw] rounded-lg sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Reset invite link?</AlertDialogTitle>
            <AlertDialogDescription>
              {isTab
                ? "Every link and QR code shared for this tab, by you or other members, stops working. People already in the tab stay."
                : "Links and QR codes you've already shared stop working. Your friends stay."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => void handleReset()}
            >
              Reset link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function QRImage({ value }: { value: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    // Drawn at 2x so it stays sharp on high-density screens.
    QRCode.toDataURL(value, { width: 360, margin: 1 })
      .then((dataUrl) => {
        if (!cancelled) setSrc(dataUrl);
      })
      .catch(() => {
        // Share and copy still work without the picture.
      });
    return () => {
      cancelled = true;
    };
  }, [value]);

  return (
    <div className="flex size-48 items-center justify-center rounded-xl border bg-white p-2">
      {src && (
        <img src={src} alt="Invite QR code" className="size-full rounded" />
      )}
    </div>
  );
}
