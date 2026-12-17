import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bell,
  Check,
  Copy,
  Ellipsis,
  EllipsisVertical,
  Loader2,
  Share,
  SquarePlus,
} from "lucide-react";
import { toast } from "sonner";
import { copyText } from "@/lib/copy-text";
import {
  promptInstall,
  useCanPromptInstall,
  useJustInstalled,
} from "@/lib/install-prompt";
import { getPlatform } from "@/lib/platform";
import { enablePush } from "@/lib/push";
import { FlowHeading, FlowShell } from "@/components/onboarding/flow-shell";
import { NotificationPreview } from "@/components/onboarding/previews";
import { Button } from "@/components/ui/button";
import { appConfig } from "@/src/config";

/** `done` is false when the person chose to skip. */
type DeviceStepProps = { onDone: (done: boolean) => void };

function AppIcon() {
  return (
    <div className="flex flex-col items-center gap-2">
      <img
        src={appConfig.icons.sm.src}
        alt=""
        className="size-20 rounded-2xl shadow-lg"
      />
      <span className="text-sm font-medium">{appConfig.name}</span>
    </div>
  );
}

function Instruction({
  step,
  icon,
  children,
}: {
  step: number;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-4 rounded-xl border border-border bg-card p-4 md:bg-background">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary [&_svg]:size-5">
        {icon}
      </span>
      <span className="text-sm">
        <span className="sr-only">Step {step}: </span>
        {children}
      </span>
    </li>
  );
}

export function InstallStep({ onDone }: DeviceStepProps) {
  const platform = getPlatform();
  const canPrompt = useCanPromptInstall();
  const justInstalled = useJustInstalled();
  const [copied, setCopied] = useState(false);
  // Accepting the dialog and the `appinstalled` event both end this step.
  const finished = useRef(false);

  function finish(done: boolean) {
    if (finished.current) return;
    finished.current = true;
    onDone(done);
  }

  useEffect(() => {
    if (justInstalled) finish(true);
    // Only the moment it becomes installed matters, not a new callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justInstalled]);

  const later = (
    <Button
      variant="ghost"
      className="h-11 w-full"
      onClick={() => finish(false)}
    >
      Not now
    </Button>
  );
  const aside = <AppIcon />;

  if (platform.inApp) {
    const browser = platform.os === "ios" ? "Safari" : "Chrome";
    return (
      <FlowShell
        progress={0.85}
        aside={aside}
        footer={
          <>
            <Button
              className="h-12 w-full text-base"
              onClick={async () => {
                const ok = await copyText(window.location.origin);
                setCopied(ok);
                if (!ok) {
                  toast.error(
                    `Couldn't copy. Go to ${window.location.host} in ${browser}.`,
                  );
                }
              }}
            >
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy address"}
            </Button>
            <Button
              variant="ghost"
              className="h-11 w-full"
              onClick={() => finish(false)}
            >
              Continue here
            </Button>
          </>
        }
      >
        <FlowHeading title={`Open Tab It in ${browser}`}>
          You're inside another app's browser, which can't install Tab It or send
          you notifications. Copy the address, open it in {browser} and sign in
          with the same email.
        </FlowHeading>
      </FlowShell>
    );
  }

  if (canPrompt) {
    return (
      <FlowShell
        progress={0.85}
        aside={aside}
        footer={
          <>
            <Button
              className="h-12 w-full text-base"
              onClick={() =>
                // Cancelling the browser's dialog is an answer too.
                void promptInstall().then(finish)
              }
            >
              Install Tab It
            </Button>
            {later}
          </>
        }
      >
        <FlowHeading title="Keep Tab It one tap away">
          {platform.os === "desktop"
            ? "Install Tab It on this computer. It opens in its own window."
            : "Install Tab It on your home screen. It opens full screen, like any other app."}
        </FlowHeading>
        <div className="flex justify-center py-6 md:hidden">
          <AppIcon />
        </div>
      </FlowShell>
    );
  }

  const isIos = platform.os === "ios";
  // iOS 26 moved Share into Safari's ••• menu.
  const shareInMenu = (platform.safariVersion ?? 0) >= 26;

  return (
    <FlowShell
      progress={0.85}
      aside={aside}
      footer={
        <>
          <Button
            className="h-12 w-full text-base"
            onClick={() => finish(true)}
          >
            I've added it
          </Button>
          {later}
        </>
      }
    >
      <FlowHeading
        title={`Add Tab It to your ${isIos ? "Home Screen" : "home screen"}`}
      >
        {isIos
          ? "It opens full screen and can notify you when something changes. You'll stay signed in."
          : "It opens full screen, like any other app."}
      </FlowHeading>
      <ol className="space-y-3">
        {isIos ? (
          <>
            <Instruction
              step={1}
              icon={shareInMenu ? <Ellipsis /> : <Share />}
            >
              {shareInMenu ? (
                <>
                  Tap <b>•••</b> next to the address bar, then <b>Share</b>
                </>
              ) : (
                <>
                  Tap <b>Share</b> in your browser's toolbar
                </>
              )}
            </Instruction>
            <Instruction step={2} icon={<SquarePlus />}>
              Scroll down and tap <b>Add to Home Screen</b>
            </Instruction>
            <Instruction step={3} icon={<Check />}>
              Tap <b>Add</b>, then open Tab It from your Home Screen
            </Instruction>
          </>
        ) : (
          <>
            <Instruction step={1} icon={<EllipsisVertical />}>
              Open your browser's menu
            </Instruction>
            <Instruction step={2} icon={<SquarePlus />}>
              Tap <b>Add to Home screen</b> or <b>Install app</b>
            </Instruction>
          </>
        )}
      </ol>
    </FlowShell>
  );
}

export function NotificationsStep({
  currency,
  onDone,
}: DeviceStepProps & { currency: string }) {
  const [enabling, setEnabling] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const preview = <NotificationPreview currency={currency} />;

  async function handleEnable() {
    setEnabling(true);
    try {
      const status = await enablePush();
      if (status === "on") {
        toast.success("Notifications are on");
        onDone(true);
      } else if (status === "blocked") {
        setBlocked(true);
      }
      // Otherwise they closed the browser's question: let them try again.
    } catch {
      toast.error("Couldn't turn on notifications. Try again.");
    } finally {
      setEnabling(false);
    }
  }

  return (
    <FlowShell
      progress={0.95}
      aside={preview}
      footer={
        blocked ? (
          <Button
            className="h-12 w-full text-base"
            onClick={() => onDone(false)}
          >
            Continue
          </Button>
        ) : (
          <>
            <Button
              className="h-12 w-full text-base"
              onClick={() => void handleEnable()}
              disabled={enabling}
            >
              {enabling ? <Loader2 className="animate-spin" /> : <Bell />}
              Turn on notifications
            </Button>
            <Button
              variant="ghost"
              className="h-11 w-full"
              onClick={() => onDone(false)}
            >
              Not now
            </Button>
          </>
        )
      }
    >
      <FlowHeading title="Know when you're added to an expense">
        {blocked
          ? "Notifications are blocked for Tab It. You can allow them later in your browser or phone settings."
          : "Get a notification when someone adds an expense with you, pays you back or joins your tab."}
      </FlowHeading>
      <div className="md:hidden">{preview}</div>
    </FlowShell>
  );
}
