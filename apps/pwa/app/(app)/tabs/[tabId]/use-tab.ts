import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Person } from "@/components/face";
import { authClient } from "@/lib/auth-client";
import { getDisplayName } from "@/lib/display-name";
import { tabQuery } from "@/lib/queries";

export type TabPerson = {
  participantId: string;
  userId: string | null;
  /** "You" for the viewer. */
  name: string;
  username: string | null;
  isMe: boolean;
  /** Not in the tab any more, but still on some of its entries. */
  left: boolean;
  /** For Face / FaceGroup. */
  person: Person;
};

/** A tab with everyone in it, ready to show. The viewer comes first. */
export function useTab(tabId: string) {
  const { data: session } = authClient.useSession();
  const userId = session?.user?.id ?? "";
  const query = useQuery(tabQuery(tabId));
  const tab = query.data;

  /** Everyone on an entry of this tab, so also people who have left. */
  const people = useMemo((): TabPerson[] => {
    const members = new Set(tab?.members.map((m) => m.userId));
    const list = (tab?.participants ?? []).map((p): TabPerson => {
      const name = p.user ? getDisplayName(p.user, userId) : p.displayName;
      return {
        participantId: p.id,
        userId: p.userId,
        name,
        username: p.user?.username ?? null,
        isMe: !!userId && p.userId === userId,
        left: !!p.userId && !tab?.isDirect && !members.has(p.userId),
        person: { id: p.userId ?? p.id, name, placeholder: !p.userId },
      };
    });
    return [...list.filter((p) => p.isMe), ...list.filter((p) => !p.isMe)];
  }, [tab?.participants, tab?.members, tab?.isDirect, userId]);
  const current = useMemo(() => people.filter((p) => !p.left), [people]);

  /** By user id, or participant id for someone without an account. */
  const findPerson = useCallback(
    (id: string | null | undefined) =>
      id ? people.find((p) => p.userId === id || p.participantId === id) : undefined,
    [people],
  );

  /**
   * Someone an expense or payment mentions, even after they left the tab.
   * `userId` is null for someone without an account.
   */
  const mentioned = useCallback(
    (
      mentionedId: string | null,
      user: { id: string; name?: string | null; username?: string | null },
    ): { name: string; person: Person } => {
      const found = findPerson(user.id);
      if (found) return found;
      const name = getDisplayName(user, userId) || "Someone";
      return { name, person: { id: user.id, name, placeholder: !mentionedId } };
    },
    [findPerson, userId],
  );

  const others = useMemo(() => current.filter((p) => !p.isMe), [current]);
  const friend = tab?.isDirect ? others[0] : undefined;

  return {
    tab,
    query,
    userId,
    people,
    /** Without the ones who left. */
    current,
    others,
    /** The other person in a tab for two friends. */
    friend,
    me: people.find((p) => p.isMe),
    findPerson,
    mentioned,
    currency: tab?.currency ?? "USD",
    title: tab ? (friend?.name ?? tab.name) : "",
  };
}

export type TabView = ReturnType<typeof useTab>;
