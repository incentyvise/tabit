import { api } from "@/lib/api-client";
import { apiErrorMessage } from "@/lib/api-result";
import type { PendingInvite } from "@/lib/pending-invite";

/** Joins the tab / adds the friend and returns the tab to open. */
export async function acceptInvite(
  invite: PendingInvite,
): Promise<{ tabId: string; alreadyIn: boolean } | { error: string }> {
  if (invite.kind === "tab") {
    const result = await api.tabInvites.joinByToken(invite.token);
    return result.success
      ? { tabId: result.tabId, alreadyIn: !!result.alreadyMember }
      : { error: apiErrorMessage(result, "Failed to join tab") };
  }
  const result = await api.friends.addByToken(invite.token);
  return result.success
    ? { tabId: result.friendTabId, alreadyIn: !!result.alreadyFriends }
    : { error: apiErrorMessage(result, "Failed to add friend") };
}
