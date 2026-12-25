import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, Link2, QrCode, UserPlus, WifiOff } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { FlowPoster } from "@/components/onboarding/flow-shell";
import { IconBubble } from "@/components/rows";
import { IconButton, Screen, ScreenFooter, ScreenHeader } from "@/components/screen";
import { IconSteps } from "@/components/steps";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { UserAvatar } from "@/components/user-avatar";
import { acceptInvite } from "@/lib/accept-invite";
import { trackEvent } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { copyText } from "@/lib/copy-text";
import { invitePath, parseInviteParams, type InviteTarget } from "@/lib/invite-link";
import { invitePreviewQuery, isInviteOffline } from "@/lib/invite-preview";
import { Link, useNavigate, useSearchParams } from "@/lib/navigation";
import { clearPendingInvite, getPendingInvite, setPendingInvite } from "@/lib/pending-invite";
import { getPlatform } from "@/lib/platform";
import { openKeyboard } from "@/lib/open-keyboard";
import { needsProfileSetup } from "@/lib/profile";
import { appConfig } from "@/src/config";

export function InvitePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const invite = parseInviteParams(searchParams);
  const kind = invite?.kind;
  const token = invite?.token;
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const preview = useQuery(invitePreviewQuery(invite));

  const [haveApp, setHaveApp] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const autoJoined = useRef(false);

  const join = useCallback(async () => {
    if (!kind || !token) return;
    setJoining(true);
    setJoinError(null);
    const result = await acceptInvite({ kind, token });
    clearPendingInvite();
    if ("error" in result) {
      setJoining(false);
      setJoinError(result.error);
      return;
    }
    navigate(`/tabs/${result.tabId}`, { replace: true });
  }, [kind, token, navigate]);

  useEffect(() => {
    if (kind) {
      trackEvent("onboarding_step_viewed", { step: "invite", entry: "invite" });
    }
  }, [kind]);

  // Back from signing in, having already tapped Join on this same link.
  useEffect(() => {
    if (sessionPending || !session?.user || autoJoined.current) return;
    const pending = getPendingInvite();
    if (!pending || pending.kind !== kind || pending.token !== token) return;
    autoJoined.current = true;
    if (needsProfileSetup(session.user)) {
      navigate("/onboarding", { replace: true });
    } else {
      void join();
    }
  }, [session, sessionPending, kind, token, join, navigate]);

  function handleJoin() {
    if (!invite || !preview.data) return;
    if (session?.user && !needsProfileSetup(session.user)) {
      void join();
      return;
    }
    setPendingInvite({ ...invite, title: preview.data.title });
    trackEvent("onboarding_step_completed", { step: "invite", entry: "invite" });
    // A name or an email comes next.
    openKeyboard();
    navigate(
      session?.user
        ? "/onboarding"
        : `/signup?callbackURL=${encodeURIComponent(invitePath(invite))}`,
    );
  }

  const signedIn = !!session?.user;
  const home = signedIn ? "/tabs" : "/welcome";

  if (!invite || (preview.error && !preview.data)) {
    const offline = !!invite && isInviteOffline(preview.error);
    return (
      <Screen
        className="grid place-content-center"
        footer={
          <ScreenFooter>
            {offline && (
              <Button size="lg" onClick={() => void preview.refetch()} disabled={preview.isFetching}>
                {preview.isFetching ? "Trying again…" : "Try again"}
              </Button>
            )}
            <Button asChild size="lg" variant={offline ? "quiet" : "default"}>
              <Link to={home}>Go to Tab</Link>
            </Button>
          </ScreenFooter>
        }
      >
        {offline ? (
          <EmptyState icon={WifiOff} title="We couldn’t load this invite">
            Check your connection and try again.
          </EmptyState>
        ) : (
          <EmptyState icon={Link2} title="This invite link doesn’t work any more">
            It expired or was reset. Ask for a new one.
          </EmptyState>
        )}
      </Screen>
    );
  }

  if (sessionPending || !preview.data || (joining && autoJoined.current)) {
    return (
      <div className="grid flex-1 place-items-center">
        <Spinner />
      </div>
    );
  }

  const { inviter, title, memberIds, memberCount } = preview.data;

  if (kind === "friend" && inviter.id === session?.user?.id) {
    return (
      <Screen
        className="grid place-content-center"
        footer={
          <ScreenFooter>
            <Button asChild size="lg">
              <Link to="/friends/addFriend?share=1">Share my link</Link>
            </Button>
            <Button asChild size="lg" variant="quiet">
              <Link to="/tabs">Go to Tabs</Link>
            </Button>
          </ScreenFooter>
        }
      >
        <EmptyState icon={QrCode} title="This is your own link">
          Send it to a friend. When they open it, you’ll be connected.
        </EmptyState>
      </Screen>
    );
  }

  if (haveApp) {
    return <OpenInApp invite={invite} onBack={() => setHaveApp(false)} onJoinHere={handleJoin} />;
  }

  // iPhone opens links in Safari, never in the app on the Home Screen.
  const platform = getPlatform();
  const mayHaveApp = !signedIn && platform.os === "ios" && !platform.standalone;

  return (
    <FlowPoster
      faces={
        <div aria-hidden className="flex justify-center -space-x-[18px]">
          {memberIds.slice(0, 3).map((id) => (
            <UserAvatar
              key={id}
              userId={id}
              className="size-[104px] rounded-full ring-4 ring-primary"
            />
          ))}
        </div>
      }
      title={
        kind === "tab"
          ? `${inviter.name} invited you to ${title}`
          : `${inviter.name} wants to split expenses with you`
      }
      footer={
        <>
          {joinError && (
            <p role="alert" className="px-1 text-center text-danger-text">
              {joinError}
            </p>
          )}
          <Button size="lg" onClick={handleJoin} disabled={joining}>
            <span className="truncate">
              {joining ? "Joining…" : kind === "tab" ? `Join ${title}` : `Add ${title}`}
            </span>
          </Button>
          {mayHaveApp ? (
            <Button size="lg" variant="quiet" onClick={() => setHaveApp(true)}>
              I have Tab on my Home Screen
            </Button>
          ) : (
            <Button asChild size="lg" variant="quiet">
              <Link to={home}>Not now</Link>
            </Button>
          )}
        </>
      }
    >
      {kind === "tab"
        ? `${memberCount} ${memberCount === 1 ? "person is" : "people are"} in it.`
        : "Keep track of what you share, and who owes whom."}
    </FlowPoster>
  );
}

/** Carries the invite from the browser into the installed app with one copy. */
function OpenInApp({
  invite,
  onBack,
  onJoinHere,
}: {
  invite: InviteTarget;
  onBack: () => void;
  onJoinHere: () => void;
}) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const link = window.location.origin + invitePath(invite);
  return (
    <Screen
      className="px-5 pb-6"
      header={
        <ScreenHeader
          left={
            <IconButton label="Back" onClick={onBack}>
              <ArrowLeft />
            </IconButton>
          }
          title="Open this invite in Tab"
        />
      }
      footer={
        <ScreenFooter>
          <Button size="lg" onClick={async () => setCopied(await copyText(link))}>
            {copied ? <Check /> : <Copy />}
            {copied ? "Copied. Now open Tab" : "Copy invite"}
          </Button>
          <Button size="lg" variant="quiet" onClick={onJoinHere}>
            Join here instead
          </Button>
        </ScreenFooter>
      }
    >
      <p className="pt-2 text-[17px] text-soft">
        On iPhone, links open in the browser, not in the app on your Home Screen. Bring the invite
        over:
      </p>
      <IconSteps
        steps={[
          { icon: <IconBubble icon={Copy} size={52} />, text: "Copy the invite below" },
          {
            icon: <img src={appConfig.icons.sm.src} alt="" className="size-[52px] rounded-[13px] ring-1 ring-white/20" />,
            text: (
              <>
                Open <b>Tab</b> from your Home Screen
              </>
            ),
          },
          {
            icon: <IconBubble icon={UserPlus} size={52} />,
            text: (
              <>
                In <b>Tabs</b>, tap this icon, then <b>I have a link</b>
              </>
            ),
          },
        ]}
      />
      {copied === false && (
        <div className="pt-6 text-sm">
          <p className="text-negative-text">Couldn’t copy. Select the link instead:</p>
          <p className="select-all break-all pt-1 text-muted-foreground">{link}</p>
        </div>
      )}
    </Screen>
  );
}
