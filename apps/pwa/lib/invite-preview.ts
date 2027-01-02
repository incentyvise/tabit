import { queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { getDisplayName } from "@/lib/display-name";
import type { InviteTarget } from "@/lib/invite-link";
import { shouldRetryQuery, unwrap } from "@/lib/queries";

export type InvitePreview = {
  inviter: { id: string; name: string };
  /** Tab name or person name. */
  title: string;
  memberIds: string[];
  memberCount: number;
};

async function loadPreview(invite: InviteTarget): Promise<InvitePreview> {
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
  const name = user.name || user.username ? getDisplayName(user) : "A friend";
  return {
    inviter: { id: user.id, name },
    title: name,
    memberIds: [user.id],
    memberCount: 1,
  };
}

/** Who sent an invite and to what. */
export const invitePreviewQuery = (invite: InviteTarget | null) =>
  queryOptions({
    queryKey: ["invitePreview", invite?.kind, invite?.token],
    queryFn: () => loadPreview(invite!),
    enabled: !!invite,
    retry: shouldRetryQuery,
  });

/** Failed because of the connection, not because the invite is gone. */
export function isInviteOffline(error: unknown): boolean {
  return (error as { status?: number } | null)?.status == null;
}
