import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";

export type FoundUser = { id: string; username: string | null; name: string | null };

/** Results and the text they belong to. */
export type UserSearchResult = { q: string; users: FoundUser[]; error?: string };

/** People by username, once there are 3 letters. Keeps the last answer while typing on. */
export function useUserSearch(
  q: string,
  { includeFriends }: { includeFriends: boolean },
): UserSearchResult | null {
  const [found, setFound] = useState<UserSearchResult | null>(null);

  useEffect(() => {
    if (q.length < 3) return;
    let stale = false;
    const timer = window.setTimeout(async () => {
      const result = await api.friends.search(q, { includeFriends });
      if (stale) return;
      setFound(
        result.success ? { q, users: result.users } : { q, users: [], error: result.error },
      );
    }, 300);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [q, includeFriends]);

  return q.length >= 3 ? found : null;
}
