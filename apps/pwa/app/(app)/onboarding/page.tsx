import { useEffect, useRef, useState } from "react";
import type { OnboardingIntent } from "models";
import { toast } from "sonner";
import {
  safeInternalPath,
  useNavigate,
  useSearchParams,
} from "@/lib/navigation";
import { acceptInvite } from "@/lib/accept-invite";
import { trackEvent } from "@/lib/analytics";
import { api } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import {
  getDeviceSteps,
  hasSeenDeviceSetup,
  markDeviceSetupSeen,
  type DeviceStep,
} from "@/lib/device-setup";
import { clearPendingInvite, getPendingInvite } from "@/lib/pending-invite";
import { openKeyboard } from "@/lib/open-keyboard";
import { getPlatform } from "@/lib/platform";
import { needsProfileSetup } from "@/lib/profile";
import { useHoldUpdates } from "@/lib/update-guard";
import {
  InstalledStep,
  InstallStep,
  NotificationsStep,
} from "@/components/onboarding/device-steps";
import { ProfileStep } from "@/components/onboarding/profile-step";
import {
  FriendStep,
  IntentStep,
  PeopleStep,
  TabStep,
} from "@/components/onboarding/start-steps";
import { Spinner } from "@/components/ui/spinner";

type Step =
  | "profile"
  | "intent"
  | "tab"
  | "people"
  | "friend"
  /** Added to an iPhone's Home Screen: go on in the app. */
  | "installed"
  | "working"
  | DeviceStep;

type SessionUser = {
  id: string;
  name?: string | null;
  username?: string | null;
  defaultCurrency?: string | null;
};

export function OnboardingPage() {
  const { data: session } = authClient.useSession();
  // The authenticated layout only renders this with a session.
  if (!session?.user) return null;
  return <OnboardingFlow user={session.user as SessionUser} />;
}

/**
 * New people: profile → (join the invite | pick and set up a first tab) →
 * this device. Everyone else: just the device steps, via `?step=`:
 *  - `device`: whatever this device hasn't been asked about yet (after sign-in)
 *  - `install` / `notifications`: that one step (from the checklist)
 */
function OnboardingFlow({ user }: { user: SessionUser }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { refetch } = authClient.useSession();
  // The step they're on isn't in the URL.
  useHoldUpdates(true);

  const requestedReturn = safeInternalPath(searchParams.get("returnTo"), "/tabs");
  const [destination, setDestination] = useState(
    requestedReturn.startsWith("/onboarding") ? "/tabs" : requestedReturn,
  );
  const requestedStep = searchParams.get("step");
  const [isNew] = useState(() => needsProfileSetup(user));
  const [entry] = useState(() =>
    !isNew ? "device" : getPendingInvite() ? "invite" : "organic",
  );
  const [step, setStep] = useState<Step>(isNew ? "profile" : "working");
  const [deviceQueue, setDeviceQueue] = useState<DeviceStep[]>([]);
  const [intent, setIntent] = useState<OnboardingIntent>("exploring");
  const [currency, setCurrency] = useState(user.defaultCurrency ?? "USD");
  const [tab, setTab] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    if (step !== "working") trackEvent("onboarding_step_viewed", { step, entry });
  }, [step, entry]);

  function finishStep(finished: Step, done: boolean) {
    trackEvent(done ? "onboarding_step_completed" : "onboarding_step_skipped", {
      step: finished,
      entry,
    });
  }

  function leave(to: string) {
    markDeviceSetupSeen();
    navigate(to, { replace: true });
  }

  /** Last leg: this device, then on to `to`. */
  async function startDeviceSetup(to: string) {
    setDestination(to);
    setStep("working");
    const steps = hasSeenDeviceSetup() ? [] : await getDeviceSteps();
    if (steps.length === 0) {
      leave(to);
      return;
    }
    setDeviceQueue(steps.slice(1));
    setStep(steps[0]!);
  }

  function nextDeviceStep() {
    const [next, ...rest] = deviceQueue;
    if (!next) {
      leave(destination);
      return;
    }
    setDeviceQueue(rest);
    setStep(next);
  }

  const started = useRef(false);
  useEffect(() => {
    if (isNew || started.current) return;
    started.current = true;
    if (requestedStep === "install" || requestedStep === "notifications") {
      setStep(requestedStep);
    } else if (requestedStep === "device") {
      void startDeviceSetup(destination);
    } else {
      navigate(destination, { replace: true });
    }
    // Runs once, with the values the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleProfileSaved(chosenCurrency: string) {
    setCurrency(chosenCurrency);
    finishStep("profile", true);
    // Marks this account as new, which turns on the getting-started checklist.
    // Not worth blocking on: without it they only miss the checklist.
    await api.preferences.update({ onboarding: { v: 1 } });
    const invite = getPendingInvite();
    await refetch();
    if (!invite) {
      // A link that still needs them, e.g. an invite they haven't tapped Join on.
      if (destination.startsWith("/invite")) leave(destination);
      else setStep("intent");
      return;
    }

    setStep("working");
    const result = await acceptInvite(invite);
    clearPendingInvite();
    if ("error" in result) {
      toast.error(result.error);
      setStep("intent");
      return;
    }
    toast.success(
      invite.title
        ? invite.kind === "tab"
          ? `You’re in ${invite.title}`
          : `You and ${invite.title} are connected`
        : "You’re in",
    );
    await startDeviceSetup(`/tabs/${result.tabId}`);
  }

  function handleIntent(picked: OnboardingIntent) {
    setIntent(picked);
    finishStep("intent", picked !== "exploring");
    void api.preferences.update({ onboarding: { v: 1, intent: picked } });
    if (picked === "exploring") void startDeviceSetup(destination);
    else if (picked === "friend") setStep("friend");
    else {
      openKeyboard();
      setStep("tab");
    }
  }

  switch (step) {
    case "profile":
      return <ProfileStep user={user} onDone={handleProfileSaved} />;
    case "intent":
      return <IntentStep onPick={handleIntent} />;
    case "tab":
      return (
        <TabStep
          intent={intent}
          defaultCurrency={currency}
          onBack={() => setStep("intent")}
          onSkip={() => {
            finishStep("tab", false);
            void startDeviceSetup(destination);
          }}
          onCreated={(created) => {
            finishStep("tab", true);
            setTab(created);
            setStep("people");
          }}
        />
      );
    case "people":
      return tab ? (
        <PeopleStep
          tab={tab}
          intent={intent}
          userId={user.id}
          onDone={(added) => {
            finishStep("people", added);
            void startDeviceSetup(`/tabs/${tab.id}`);
          }}
        />
      ) : null;
    case "friend":
      return (
        <FriendStep
          onBack={() => setStep("intent")}
          onDone={(added) => {
            finishStep("friend", added);
            void startDeviceSetup("/tabs");
          }}
        />
      );
    case "install":
      return (
        <InstallStep
          onDone={(done) => {
            finishStep("install", done);
            if (done && getPlatform().os === "ios") {
              // They may close this page now, so remember it here already.
              markDeviceSetupSeen();
              setStep("installed");
            } else {
              nextDeviceStep();
            }
          }}
        />
      );
    case "installed":
      return <InstalledStep onBack={() => setStep("install")} onStay={nextDeviceStep} />;
    case "notifications":
      return (
        <NotificationsStep
          currency={currency}
          onDone={(done) => {
            finishStep("notifications", done);
            nextDeviceStep();
          }}
        />
      );
    case "working":
      return (
        <div className="grid flex-1 place-items-center">
          <Spinner />
        </div>
      );
  }
}
