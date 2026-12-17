import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useNavigate, useSearchParams, Link } from "@/lib/navigation";
import { acceptInvite } from "@/lib/accept-invite";
import { trackEvent } from "@/lib/analytics";
import { api } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { detectLocale } from "@/lib/detect-locale";
import { getDisplayName } from "@/lib/display-name";
import {
  clearPendingInvite,
  getPendingInvite,
  setPendingInvite,
  type PendingInvite,
} from "@/lib/pending-invite";
import { needsProfileSetup } from "@/lib/profile";
import { shouldRetryQuery, unwrap } from "@/lib/queries";
import { FlowHeading, FlowShell } from "@/components/onboarding/flow-shell";
import { Avatars, SampleTab } from "@/components/onboarding/previews";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

type InvitePreview = {
  inviter: { id: string; name: string };
  /** Tab name or person name. */
  title: string;
  memberIds: string[];
  memberCount: number;
};

function parseInvite(params: URLSearchParams): PendingInvite | null {
  const token = params.get("token");
  if (params.get("type") === "tab" && token) return { kind: "tab", token };
  const qr = params.get("qr");
  return qr ? { kind: "friend", token: qr } : null;
}

async function loadPreview(invite: PendingInvite): Promise<InvitePreview> {
  if (invite.kind === "tab") {
    const r = unwrap(await api.tabInvites.getByToken(invite.token));
    return {
      inviter: { id: r.creator.id, name: getDisplayName(r.creator) },
      title: r.tab.name,
      memberIds: r.memberUserIds,
      memberCount: r.memberCount,
    };
  }
  const { user } = unwrap(await api.friends.previewToken(invite.token));
  const name = getDisplayName(user) || "A friend";
  return {
    inviter: { id: user.id, name },
    title: name,
    memberIds: [user.id],
    memberCount: 1,
  };
}

export function InvitePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const invite = parseInvite(searchParams);
  const kind = invite?.kind;
  const token = invite?.token;
  const { data: session, isPending: sessionPending } = authClient.useSession();

  const preview = useQuery({
    queryKey: ["invitePreview", kind, token],
    queryFn: () => loadPreview(invite!),
    enabled: !!invite,
    retry: shouldRetryQuery,
  });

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
    if (session?.user) {
      navigate("/onboarding");
      return;
    }
    const params = new URLSearchParams(
      invite.kind === "tab"
        ? { type: "tab", token: invite.token }
        : { qr: invite.token },
    );
    navigate(
      `/signup?callbackURL=${encodeURIComponent(`/invite?${params.toString()}`)}`,
    );
  }

  const signedIn = !!session?.user;
  const aside = <SampleTab currency={detectLocale().currency} />;

  if (!invite || preview.error) {
    const offline =
      !!preview.error && (preview.error as { status?: number }).status == null;
    return (
      <FlowShell
        aside={aside}
        footer={
          <>
            {offline && (
              <Button
                className="h-12 w-full text-base"
                onClick={() => void preview.refetch()}
              >
                Try again
              </Button>
            )}
            <Button
              asChild
              variant={offline ? "ghost" : "default"}
              className="h-12 w-full text-base"
            >
              <Link to={signedIn ? "/tabs" : "/welcome"}>
                {signedIn ? "Go to your tabs" : "Continue to Tab It"}
              </Link>
            </Button>
          </>
        }
      >
        <FlowHeading
          title={
            offline
              ? "Couldn't load this invite"
              : "This invite link doesn't work any more"
          }
        >
          {offline
            ? "Check your connection and try again."
            : "It may have expired or been reset. Ask the person who sent it for a new one."}
        </FlowHeading>
      </FlowShell>
    );
  }

  if (sessionPending || !preview.data || (joining && autoJoined.current)) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const { inviter, title, memberIds, memberCount } = preview.data;

  if (kind === "friend" && inviter.id === session?.user?.id) {
    return (
      <FlowShell
        aside={aside}
        footer={
          <Button asChild className="h-12 w-full text-base">
            <Link to="/friends/addFriend">Share my link</Link>
          </Button>
        }
      >
        <FlowHeading title="This is your own link">
          Send it to a friend. When they open it, you'll be connected.
        </FlowHeading>
      </FlowShell>
    );
  }

  return (
    <FlowShell
      aside={aside}
      footer={
        <>
          <Button
            className="h-12 w-full text-base"
            onClick={handleJoin}
            disabled={joining}
          >
            {joining && <Loader2 className="animate-spin" />}
            <span className="truncate">
              {kind === "tab" ? `Join ${title}` : `Add ${title}`}
            </span>
          </Button>
          <Button asChild variant="ghost" className="h-11 w-full">
            <Link to={signedIn ? "/tabs" : "/welcome"}>Not now</Link>
          </Button>
        </>
      }
    >
      <div className="flex flex-1 flex-col justify-center md:flex-none">
        <div className="mb-5 flex items-center gap-3">
          <Avatars ids={memberIds} />
          {kind === "tab" && (
            <span className="text-sm text-muted-foreground">
              {memberCount} {memberCount === 1 ? "person" : "people"} in this
              tab
            </span>
          )}
        </div>
        <FlowHeading
          title={
            kind === "tab"
              ? `${inviter.name} invited you to ${title}`
              : `${inviter.name} wants to split expenses with you`
          }
        >
          {kind === "tab"
            ? "Join to see what's been spent, add what you paid, and know who owes whom."
            : "Add each other to keep track of what you share and who owes whom."}
        </FlowHeading>
        {joinError && (
          <Alert variant="destructive">
            <AlertDescription>{joinError}</AlertDescription>
          </Alert>
        )}
      </div>
    </FlowShell>
  );
}
