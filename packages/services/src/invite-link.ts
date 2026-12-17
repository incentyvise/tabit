/** Invite links are reusable until they expire or someone resets them. */
export const INVITE_LINK_DAYS = 30;

/** A link shared with less time left than this is replaced by a fresh one. */
const MIN_DAYS_LEFT = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

export function inviteLinkExpiry(now = new Date()): Date {
  return new Date(now.getTime() + INVITE_LINK_DAYS * DAY_MS);
}

/** Whether an existing link still lives long enough to hand out again. */
export function isInviteLinkFresh(expiresAt: Date, now = new Date()): boolean {
  return expiresAt.getTime() - now.getTime() >= MIN_DAYS_LEFT * DAY_MS;
}

export function inviteBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_PWA_URL ??
    process.env.NEXT_PUBLIC_WEB_URL ??
    process.env.APP_URL ??
    "http://localhost:3003"
  );
}

/** Generates a token and stores it, retrying when it collides with another. */
export async function createWithUniqueToken(
  generate: () => string,
  store: (token: string) => Promise<void>,
): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const token = generate();
    try {
      await store(token);
      return token;
    } catch {
      if (attempt === 5) {
        throw new Error("Failed to generate invite token");
      }
    }
  }
}
