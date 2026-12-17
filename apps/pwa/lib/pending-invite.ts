/**
 * The invite someone agreed to join ("Join Goa Trip") before signing up. Kept in
 * sessionStorage, not the URL, so a crafted link can't make a signed-in person
 * join something without tapping the button.
 */
export type PendingInvite = {
  kind: "tab" | "friend";
  token: string;
  /** Tab or person name, for "to join Goa Trip" on the sign-up screen. */
  title?: string;
};

const KEY = "tabit:pendingInvite";

export function setPendingInvite(invite: PendingInvite): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(invite));
  } catch {
    // storage unavailable: they'll tap Join once more after signing up
  }
}

export function getPendingInvite(): PendingInvite | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as
      | Partial<PendingInvite>
      | null;
    return (value?.kind === "tab" || value?.kind === "friend") &&
      typeof value.token === "string"
      ? {
          kind: value.kind,
          token: value.token,
          ...(typeof value.title === "string" ? { title: value.title } : {}),
        }
      : null;
  } catch {
    return null;
  }
}

export function clearPendingInvite(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // storage unavailable
  }
}
