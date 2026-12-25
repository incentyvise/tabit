import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Face } from "@/components/face";
import { SectionTitle } from "@/components/screen";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { getDisplayName } from "@/lib/display-name";
import { formatAppDate } from "@/lib/format-date";
import { useNavigate } from "@/lib/navigation";
import { pendingFriendRequestsQuery, pendingTabInviteRequestsQuery } from "@/lib/queries";

type Request = {
  kind: "tab" | "friend";
  id: string;
  userId: string;
  name: string;
  username: string | null;
  tabName?: string;
  createdAt: Date | string;
};

export function usePendingRequests(): { requests: Request[]; refresh: () => Promise<unknown> } {
  const friends = useQuery(pendingFriendRequestsQuery());
  const invites = useQuery(pendingTabInviteRequestsQuery());
  const person = (name: string | null, username: string | null) =>
    getDisplayName({ name, username }) || "Someone";
  return {
    refresh: () => Promise.all([friends.refetch(), invites.refetch()]),
    requests: [
      ...(invites.data ?? []).map((r) => ({
        kind: "tab" as const,
        id: r.id,
        userId: r.fromUserId,
        name: person(r.fromUserName, r.fromUserUsername),
        username: r.fromUserUsername,
        tabName: r.tabName,
        createdAt: r.createdAt,
      })),
      ...(friends.data ?? []).map((r) => ({
        kind: "friend" as const,
        id: r.id,
        userId: r.fromUserId,
        name: person(r.fromUserName, r.fromUserUsername),
        username: r.fromUserUsername,
        createdAt: r.createdAt,
      })),
    ],
  };
}

/** Enough to answer at once without pushing the activity off the screen. */
const SHOWN = 3;

/** Friend requests and tab invites, answered in place. */
export function WaitingRequests({ requests }: { requests: Request[] }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [declining, setDeclining] = useState<Request | null>(null);
  const [showAll, setShowAll] = useState(false);

  if (requests.length === 0) return null;
  // One more fits in the place of the button.
  const shown = showAll || requests.length === SHOWN + 1 ? requests : requests.slice(0, SHOWN);

  async function accept(r: Request) {
    setBusy(r.id);
    if (r.kind === "tab") {
      const result = await api.tabInvites.acceptRequest(r.id);
      setBusy(null);
      if (!result.success) toast.error(result.error || "Couldn’t join the tab");
      else if (result.tabId) void navigate(`/tabs/${result.tabId}`);
      return;
    }
    const result = await api.friends.acceptRequest(r.id);
    setBusy(null);
    if (!result.success) toast.error(result.error || "Couldn’t accept the request");
    else if (result.friendTabId) void navigate(`/tabs/${result.friendTabId}`);
  }

  async function decline(r: Request) {
    setBusy(r.id);
    const result = await (r.kind === "tab"
      ? api.tabInvites.rejectRequest(r.id)
      : api.friends.rejectRequest(r.id));
    setBusy(null);
    setDeclining(null);
    if (!result.success) toast.error(result.error || "Couldn’t decline");
    else toast.success("Declined");
  }

  return (
    <section className="pb-2">
      <SectionTitle className="px-5">Waiting for your reply</SectionTitle>
      {shown.map((r) => (
        <div key={r.id} className="px-5 pb-4 pt-2">
          <div className="flex items-center gap-3.5">
            <Face person={{ id: r.userId }} size={52} />
            <div className="min-w-0 flex-1">
              <p className="text-lg font-semibold leading-snug">
                {r.kind === "tab" ? `Join ${r.tabName}` : `Be friends with ${r.name}`}
              </p>
              <p className="text-sm text-muted-foreground">
                {r.kind === "tab"
                  ? `${r.name}${r.username && !r.name.startsWith("@") ? ` (@${r.username})` : ""} invited you, `
                  : r.username
                    ? `@${r.username}, `
                    : ""}
                {formatAppDate(r.createdAt)}
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <Button
              variant="quiet"
              disabled={busy !== null}
              onClick={() => (r.kind === "friend" ? setDeclining(r) : void decline(r))}
            >
              Decline
            </Button>
            <Button disabled={busy !== null} onClick={() => void accept(r)}>
              {r.kind === "tab" ? "Join tab" : "Accept"}
            </Button>
          </div>
        </div>
      ))}
      {shown.length < requests.length && (
        <div className="px-5 pb-2">
          <Button variant="quiet" className="w-full" onClick={() => setShowAll(true)}>
            Show all {requests.length}
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={declining !== null}
        onOpenChange={(o) => !o && setDeclining(null)}
        title={`Decline ${declining?.name ?? "this"}’s request?`}
        description="They won’t be told. They can ask again."
        confirmLabel="Decline"
        pending={busy !== null}
        onConfirm={() => declining && void decline(declining)}
      />
    </section>
  );
}
