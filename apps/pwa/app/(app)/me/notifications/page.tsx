import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, Check, CircleAlert, Smartphone } from "lucide-react";
import { toast } from "sonner";
import {
  useNeedsPushResubscription,
  useSetPushResubscriptionRequired,
} from "@/app/(app)/context/push-resubscription-context";
import { Card, Notice, SwitchRow } from "@/components/rows";
import { BackButton, Screen, ScreenFooter, ScreenHeader, SectionTitle } from "@/components/screen";
import { Steps } from "@/components/steps";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api-client";
import { Link } from "@/lib/navigation";
import { getPlatform } from "@/lib/platform";
import { enablePush, getPushStatus, repairPush, usePushStatus } from "@/lib/push";
import { preferencesQuery } from "@/lib/queries";

const WHAT = [
  "Expenses and payments that include you",
  "Reminders, pokes and reactions",
  "Friend requests and tab invites",
  "Repeating expenses that need attention",
];

type Busy = "enable" | "repair" | "friend" | "tab" | null;

export function NotificationsPage() {
  const [status, setStatus] = usePushStatus();
  const needsFix = useNeedsPushResubscription();
  const setNeedsFix = useSetPushResubscriptionRequired();
  const [busy, setBusy] = useState<Busy>(null);

  async function enable() {
    setBusy("enable");
    try {
      const next = await enablePush();
      setStatus(next);
      if (next === "on") {
        setNeedsFix?.(false);
        toast.success("Notifications are on");
      }
    } catch {
      toast.error("Couldn’t turn on notifications. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function repair() {
    setBusy("repair");
    try {
      await repairPush();
      setNeedsFix?.(false);
      toast.success("Set up again. Send yourself a test.");
    } catch {
      toast.error("Couldn’t set them up again. Try again later.");
    } finally {
      setBusy(null);
    }
  }

  async function checkAgain() {
    const next = await getPushStatus();
    // Allowed in the phone's settings by now: subscribing needs no question.
    if (next === "off" && Notification.permission === "granted") {
      await enable();
      return;
    }
    setStatus(next);
    if (next === "blocked") toast("Still turned off for Tab");
  }

  async function test(kind: "friend" | "tab") {
    setBusy(kind);
    const result = await (kind === "friend" ? api.push.test() : api.push.testTabInvite());
    setBusy(null);
    if (result.success) toast.success("Test sent");
    else toast.error(result.error ?? "Couldn’t send the test");
  }

  return (
    <Screen
      className="px-4 pb-6"
      header={<ScreenHeader left={<BackButton href="/me" />} title="Notifications" />}
      footer={
        status === "off" ? (
          <ScreenFooter>
            <Button size="lg" disabled={busy !== null} onClick={() => void enable()}>
              <Bell />
              Turn on notifications
            </Button>
          </ScreenFooter>
        ) : (
          status === "blocked" && (
            <ScreenFooter>
              <Button size="lg" disabled={busy !== null} onClick={() => void checkAgain()}>
                Check again
              </Button>
            </ScreenFooter>
          )
        )
      }
    >
      <div className="pt-2">
        {status === "checking" ? (
          <Skeleton className="h-[58px] rounded-[20px]" />
        ) : status === "on" && needsFix ? (
          <Notice
            icon={CircleAlert}
            tone="danger"
            title="This device stopped receiving them"
            action={
              <Button size="sm" variant="white" disabled={busy !== null} onClick={() => void repair()}>
                Fix
              </Button>
            }
          />
        ) : status === "on" ? (
          <div
            role="status"
            className="flex min-h-[58px] items-center gap-3 rounded-[20px] bg-positive-panel px-4 py-2.5"
          >
            <Bell size={20} className="shrink-0 text-[#6fd3a2]" />
            <p className="font-semibold">On for this device</p>
          </div>
        ) : status === "blocked" ? (
          <Notice icon={BellOff} tone="warning" title="Off for this device">
            Turned off in {getPlatform().os === "desktop" ? "your browser" : "your phone’s settings"}
          </Notice>
        ) : status === "unsupported" ? (
          <Unsupported />
        ) : (
          <Notice icon={BellOff} title="Off for this device" />
        )}
      </div>

      {status === "blocked" && <Unblock />}

      <SectionTitle>{status === "on" ? "You’ll hear about" : "What you’d hear about"}</SectionTitle>
      <Card className="grid gap-2.5">
        {WHAT.map((line) => (
          <p key={line} className="flex gap-2.5">
            <Check size={18} className="mt-0.5 shrink-0 text-link" />
            {line}
          </p>
        ))}
      </Card>

      {status !== "checking" && status !== "unsupported" && <NewFeatures />}

      {status === "on" && (
        <>
          <SectionTitle>Send yourself a test</SectionTitle>
          <div className="flex gap-2.5 *:flex-1">
            <Button variant="quiet" disabled={busy !== null} onClick={() => void test("friend")}>
              Friend request
            </Button>
            <Button variant="quiet" disabled={busy !== null} onClick={() => void test("tab")}>
              Tab invite
            </Button>
          </div>
          {!needsFix && (
            <>
              <SectionTitle>Not arriving?</SectionTitle>
              <Button
                variant="quiet"
                className="w-full"
                disabled={busy !== null}
                onClick={() => void repair()}
              >
                Set up again on this device
              </Button>
            </>
          )}
          <p className="px-1 pt-3 text-sm text-muted-foreground">
            When this device stops receiving them, You gets a red dot.
          </p>
        </>
      )}
    </Screen>
  );
}

/** Kept with the account, so it counts for all their devices. */
function NewFeatures() {
  const { data: preferences } = useQuery(preferencesQuery());
  const queryClient = useQueryClient();

  async function save(changelogPush: boolean) {
    const { queryKey } = preferencesQuery();
    const show = (value: boolean) =>
      queryClient.setQueryData(queryKey, (old) => old && { ...old, changelogPush: value });
    show(changelogPush);
    const result = await api.preferences.update({ changelogPush });
    if (result.success) return;
    show(!changelogPush);
    toast.error(result.error ?? "Couldn’t save that. Try again.");
  }

  return (
    <>
      <SectionTitle>Also</SectionTitle>
      <Card>
        <SwitchRow
          label="New features in Tab"
          description="Once a month at most"
          // On unless they turned it off, also before the answer is here.
          checked={preferences?.changelogPush ?? true}
          disabled={!preferences}
          onCheckedChange={(on) => void save(on)}
        />
      </Card>
    </>
  );
}

/** Once refused, the app can't ask again; only the person can undo it. */
function Unblock() {
  const { os, standalone } = getPlatform();
  return (
    <>
      <SectionTitle>Only you can turn them back on</SectionTitle>
      <Steps
        steps={
          os === "ios"
            ? [
                <>
                  Open <b>Settings</b> on your iPhone
                </>,
                <>
                  Tap <b>Notifications</b>, then <b>Tab</b>
                </>,
                <>
                  Turn on <b>Allow Notifications</b>
                </>,
              ]
            : os === "android"
              ? [
                  standalone ? (
                    <>
                      Press and hold the Tab icon, then tap <b>App info</b>
                    </>
                  ) : (
                    <>Tap the icon left of the address</>
                  ),
                  <>
                    Tap <b>{standalone ? "Notifications" : "Permissions"}</b>
                  </>,
                  <>Allow notifications</>,
                ]
              : [
                  <>Click the icon left of the address</>,
                  <>Allow notifications for this site</>,
                ]
        }
      />
    </>
  );
}

function Unsupported() {
  const { os, standalone, inApp } = getPlatform();
  if (!standalone && (os === "ios" || inApp)) {
    return (
      <Notice
        icon={Smartphone}
        title={os === "ios" ? "Put Tab on your Home Screen first" : "Open Tab in your browser first"}
        action={
          <Button asChild size="sm" variant="white">
            <Link to="/onboarding?step=install&returnTo=/me/notifications">Show me</Link>
          </Button>
        }
      >
        {os === "ios"
          ? "iPhone only allows notifications for apps on the Home Screen."
          : "This app’s own browser can’t receive them."}
      </Notice>
    );
  }
  return (
    <Notice icon={BellOff} title="Not available here">
      This browser can’t receive notifications.
    </Notice>
  );
}
