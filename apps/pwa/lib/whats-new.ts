import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { unseenChange } from "shared";
import { api } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { preferencesQuery } from "@/lib/queries";

/**
 * The announced change this account hasn't seen yet, for the card and the dots.
 * Kept with the account, so seeing it on one device clears it on the others.
 */
export function useWhatsNew() {
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user;
  const { data: preferences } = useQuery({ ...preferencesQuery(), enabled: !!user });
  const queryClient = useQueryClient();

  // Preferences saved on this device by an older version don't have it.
  const seenId = preferences?.changelogSeen;
  const unseen =
    user && seenId !== undefined
      ? unseenChange({ seenId, joinedAt: user.createdAt })
      : null;
  const unseenId = unseen?.id;

  const markSeen = useCallback(() => {
    if (!unseenId) return;
    // Gone at once; offline it comes back with the next answer from the server.
    queryClient.setQueryData(
      preferencesQuery().queryKey,
      (old) => old && { ...old, changelogSeen: unseenId },
    );
    void api.preferences.update({ changelogSeen: unseenId });
  }, [unseenId, queryClient]);

  return {
    unseen,
    markSeen,
    /** Whether `unseen` can be trusted yet. Signed out, there's nothing to see. */
    loaded: !isPending && (!user || seenId !== undefined),
  };
}

/** `27 December`, with the year when it isn't this one. */
export function formatChangelogDate(date: string, now = new Date()): string {
  return new Date(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: date.startsWith(String(now.getFullYear())) ? undefined : "numeric",
    timeZone: "UTC",
  });
}
