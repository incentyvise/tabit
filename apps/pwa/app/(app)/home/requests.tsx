import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Face, FaceGroup } from "@/components/face";
import { Sheet, type SheetControl } from "@/components/sheet";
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

export function usePendingRequests(): { requests: Request[]; refresh: () => Promise<number> } {
  const friends = useQuery(pendingFriendRequestsQuery());
  const invites = useQuery(pendingTabInviteRequestsQuery());
  const person = (name: string | null, username: string | null) =>
    getDisplayName({ name, username }) || "Someone";
  return {
    /** Fetches them again; resolves with how many there are. */
    refresh: async () => {
      const [f, i] = await Promise.all([friends.refetch(), invites.refetch()]);
      return (f.data?.length ?? 0) + (i.data?.length ?? 0);
    },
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

/** Line on Home: "Omar and Noor need a reply". */
export function RequestsBanner({
  requests,
  onOpen,
}: {
  requests: Request[];
  onOpen: () => void;
}) {
  const people = [...new Map(requests.map((r) => [r.userId, r.name])).entries()];
  if (people.length === 0) return null;
  const names = people.map(([, name]) => name);
  const text =
    names.length === 1
      ? `${names[0]} needs a reply`
      : names.length === 2
        ? `${names[0]} and ${names[1]} need a reply`
        : `${names[0]} and ${names.length - 1} others need a reply`;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mx-4 mt-3 flex min-h-[54px] items-center gap-3 rounded-[18px] bg-secondary py-2 pl-2.5 pr-3.5 text-left text-[#d9deff] active:brightness-125 focus-visible:outline-2 focus-visible:outline-link"
    >
      <FaceGroup people={people.map(([id]) => ({ id }))} size={38} />
      <span className="min-w-0 flex-1 truncate">{text}</span>
      <ChevronRight size={18} className="text-muted-foreground" />
    </button>
  );
}

export function RequestsSheet({
  sheet,
  requests,
}: {
  sheet: SheetControl;
  requests: Request[];
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [declining, setDeclining] = useState<Request | null>(null);

  // The last one was answered, here or on another device.
  const { open, close } = sheet;
  useEffect(() => {
    if (open && requests.length === 0) close();
  }, [open, close, requests.length]);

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
    <Sheet sheet={sheet} title="Waiting for your reply">
      {requests.map((r) => (
        <div key={r.id} className="mt-5 first:mt-3">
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
      <ConfirmDialog
        open={declining !== null}
        onOpenChange={(o) => !o && setDeclining(null)}
        title={`Decline ${declining?.name ?? "this"}’s request?`}
        description="They won’t be told. They can ask again."
        confirmLabel="Decline"
        pending={busy !== null}
        onConfirm={() => declining && void decline(declining)}
      />
    </Sheet>
  );
}
