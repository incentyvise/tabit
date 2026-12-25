export type InviteTarget = { kind: "tab" | "friend"; token: string };

export function parseInviteParams(params: URLSearchParams): InviteTarget | null {
  const token = params.get("token");
  if (params.get("type") === "tab" && token) return { kind: "tab", token };
  const qr = params.get("qr");
  return qr ? { kind: "friend", token: qr } : null;
}

/**
 * Finds an invite in pasted text, which may be the bare link or the whole
 * message it came in. Only the token is used, so the host doesn't matter.
 */
export function parseInviteLink(text: string): InviteTarget | null {
  for (const [match] of text.matchAll(/https?:\/\/\S+/g)) {
    try {
      const url = new URL(match.replace(/[.,;:!?)\]}>"'”’»*]+$/, ""));
      const target = parseInviteParams(url.searchParams);
      if (target) return target;
      // Older friend codes: /friends/add-by-qr?token=…
      const token = url.searchParams.get("token");
      if (token && url.pathname.includes("add-by-qr")) {
        return { kind: "friend", token };
      }
    } catch {
      // not a link after all
    }
  }
  return null;
}

export function invitePath({ kind, token }: InviteTarget): string {
  const params = new URLSearchParams(
    kind === "tab" ? { type: "tab", token } : { qr: token },
  );
  return `/invite?${params.toString()}`;
}
