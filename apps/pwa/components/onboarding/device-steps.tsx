import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  Bell,
  Check,
  Compass,
  Copy,
  Ellipsis,
  EllipsisVertical,
  Share,
  Smartphone,
  SquarePlus,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { FlowShell } from "@/components/onboarding/flow-shell";
import { IconBubble } from "@/components/rows";
import { IconSteps } from "@/components/steps";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/copy-text";
import { formatAmount } from "@/lib/format-amount";
import { promptInstall, useCanPromptInstall, useJustInstalled } from "@/lib/install-prompt";
import { getPlatform } from "@/lib/platform";
import { enablePush } from "@/lib/push";
import { appConfig } from "@/src/config";

/** `done` is false when the person chose to skip. */
type DeviceStepProps = { onDone: (done: boolean) => void };

const step = (icon: LucideIcon, text: React.ReactNode) => ({
  icon: <IconBubble icon={icon} size={52} />,
  text,
});

const TITLE = "Keep Tab on your Home Screen";
const IOS_REASON = "You need this for notifications on iPhone.";

/** What an iPhone shows: Share behind ••• (iOS 26), in the toolbar, or neither. */
type IosLook = "menu" | "toolbar" | "other";

export function InstallStep({ onDone }: DeviceStepProps) {
  const platform = getPlatform();
  const canPrompt = useCanPromptInstall();
  const justInstalled = useJustInstalled();
  const [look, setLook] = useState<IosLook>(
    platform.inApp ? "other" : (platform.safariVersion ?? 0) >= 26 ? "menu" : "toolbar",
  );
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
    <Button size="lg" variant="ghost" onClick={() => finish(false)}>
      Not now
    </Button>
  );

  if (platform.inApp || (platform.os === "ios" && look === "other")) {
    return (
      <OpenInBrowser
        browser={platform.os === "ios" ? "Safari" : "Chrome"}
        onBack={platform.inApp ? undefined : () => setLook("menu")}
        later={later}
      />
    );
  }

  if (canPrompt) {
    return (
      <FlowShell
        progress={0.85}
        center
        title="Keep Tab one tap away"
        intro={
          platform.os === "desktop"
            ? "It opens in its own window, like any other app."
            : "It opens full screen, like any other app."
        }
        footer={
          <>
            {/* Cancelling the browser's dialog is an answer too. */}
            <Button size="lg" onClick={() => void promptInstall().then(finish)}>
              Install Tab
            </Button>
            {later}
          </>
        }
      >
        <AppIcon className="mt-9" />
      </FlowShell>
    );
  }

  if (platform.os !== "ios") {
    return (
      <FlowShell
        progress={0.85}
        title={TITLE}
        intro="It opens full screen, like any other app."
        footer={
          <>
            <Button size="lg" onClick={() => finish(true)}>
              I’ve added it
            </Button>
            {later}
          </>
        }
      >
        <IconSteps
          steps={[
            step(EllipsisVertical, "Open your browser’s menu"),
            step(
              SquarePlus,
              <>
                Tap <b>Add to Home screen</b> or <b>Install app</b>
              </>,
            ),
          ]}
        />
      </FlowShell>
    );
  }

  const isPhone = /iPhone/.test(navigator.userAgent);
  return (
    <FlowShell
      progress={0.85}
      title={TITLE}
      intro={IOS_REASON}
      footer={
        <>
          <Button size="lg" onClick={() => finish(true)}>
            I’ve added it
          </Button>
          <div className="relative grid">
            {later}
            {/* Safari's own ••• sits right below, unless the address bar was moved to the top. */}
            {look === "menu" && platform.iosSafari && isPhone && (
              <ArrowDown
                aria-hidden
                size={26}
                className="absolute right-0.5 top-2.5 animate-bounce text-link"
              />
            )}
          </div>
        </>
      }
    >
      <IconSteps
        steps={
          look === "menu"
            ? [
                step(
                  Ellipsis,
                  <>
                    Tap <b>•••</b> next to the address, then <b>Share</b>
                  </>,
                ),
                step(
                  SquarePlus,
                  <>
                    Scroll down, tap <b>Add to Home Screen</b>
                  </>,
                ),
                step(
                  Smartphone,
                  <>
                    Keep <b>Open as Web App</b> on, then tap <b>Add</b>
                  </>,
                ),
              ]
            : [
                step(
                  Share,
                  <>
                    Tap <b>Share</b> in your browser’s bar
                  </>,
                ),
                step(
                  SquarePlus,
                  <>
                    Scroll down, tap <b>Add to Home Screen</b>
                  </>,
                ),
                step(
                  Smartphone,
                  <>
                    Tap <b>Add</b> at the top
                  </>,
                ),
              ]
        }
      />
      <Button
        variant="link"
        size="inline"
        className="mx-auto mt-4 flex"
        onClick={() => setLook(look === "menu" ? "toolbar" : "other")}
      >
        {look === "menu" ? "My screen looks different" : "I don’t see these buttons"}
      </Button>
    </FlowShell>
  );
}

/** The browser inside Instagram, Gmail and so on can't install anything. */
function OpenInBrowser({
  browser,
  onBack,
  later,
}: {
  browser: string;
  onBack?: () => void;
  later: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <FlowShell
      progress={0.85}
      onBack={onBack}
      title={`Open this page in ${browser}`}
      intro="This app’s own browser can’t add Tab to your Home Screen or send you notifications."
      footer={
        <>
          <Button
            size="lg"
            onClick={async () => {
              const ok = await copyText(window.location.origin);
              setCopied(ok);
              if (!ok) {
                toast.error(`Couldn’t copy. Go to ${window.location.host} in ${browser}.`);
              }
            }}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? "Link copied" : "Copy link"}
          </Button>
          {later}
        </>
      }
    >
      <IconSteps
        steps={[
          step(Copy, "Copy the link below"),
          step(
            Compass,
            <>
              Open <b>{browser}</b> and paste it in the address bar
            </>,
          ),
          step(Smartphone, "Sign in with the same email"),
        ]}
      />
    </FlowShell>
  );
}

function AppIcon({ className }: { className?: string }) {
  return (
    <div className={className}>
      <img
        src={appConfig.icons.sm.src}
        alt=""
        className="mx-auto size-24 rounded-[23px] ring-1 ring-white/20"
      />
      <p className="pt-2 text-center text-[15px] font-medium">{appConfig.name}</p>
    </div>
  );
}

/** iPhone: notifications only work in the installed app, so this page ends here. */
export function InstalledStep({ onBack, onStay }: { onBack: () => void; onStay: () => void }) {
  return (
    <FlowShell
      center
      title="Now open Tab from your Home Screen"
      intro="You can close this page. If it asks, sign in with the same email."
      footer={
        <>
          <Button size="lg" variant="quiet" onClick={onBack}>
            I can’t find it
          </Button>
          <Button size="lg" variant="ghost" onClick={onStay}>
            Keep using Tab here
          </Button>
        </>
      }
    >
      <AppIcon className="pt-9" />
    </FlowShell>
  );
}

export function NotificationsStep({
  currency,
  onDone,
}: DeviceStepProps & { currency: string }) {
  const [enabling, setEnabling] = useState(false);
  const [blocked, setBlocked] = useState(false);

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
      toast.error("Couldn’t turn on notifications. Try again.");
    } finally {
      setEnabling(false);
    }
  }

  return (
    <FlowShell
      progress={0.95}
      title={blocked ? "Notifications stay off" : "Know when something changes"}
      intro={
        blocked
          ? "Changed your mind? You, then Notifications, shows how to turn them back on."
          : "New expenses, payments and reminders that include you."
      }
      footer={
        blocked ? (
          <Button size="lg" onClick={() => onDone(false)}>
            Continue
          </Button>
        ) : (
          <>
            <Button size="lg" onClick={() => void handleEnable()} disabled={enabling}>
              <Bell />
              Turn on notifications
            </Button>
            <Button size="lg" variant="ghost" onClick={() => onDone(false)}>
              Not now
            </Button>
          </>
        )
      }
    >
      {!blocked && (
        <div className="grid gap-2.5 pt-6" aria-label="Examples" role="group">
          <SampleNotification
            title={`Maya paid ${formatAmount(96, currency)} for Sunset boat`}
            body={`You owe ${formatAmount(24, currency)}`}
          />
          <SampleNotification title="Jonas joined Lisbon weekend" body="Tap to open the tab" />
        </div>
      )}
    </FlowShell>
  );
}

function SampleNotification({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex items-center gap-3 rounded-[22px] bg-[#2a2d34] p-3.5 leading-snug">
      <img src={appConfig.icons.sm.src} alt="" className="size-[42px] rounded-[11px] ring-1 ring-white/15" />
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        <p className="text-[15px] text-soft">{body}</p>
      </div>
    </div>
  );
}
