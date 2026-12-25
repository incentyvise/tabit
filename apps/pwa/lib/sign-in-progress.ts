/**
 * Where someone was in signing in. They leave for their email app to get the
 * code, and iPhones often close the app meanwhile.
 */
const KEY = "tabit:signIn";
/** As long as a code works. */
const MAX_AGE_MS = 5 * 60_000;

export type SignInProgress = {
  email: string;
  sentAt: number;
  /** Path and query of the sign-in page, which says what they were signing in for. */
  page: string;
};

export function saveSignIn(progress: SignInProgress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // storage unavailable: they start over if the app closes
  }
}

/** The sign-in that's waiting for its code, if any. */
export function readSignIn(): SignInProgress | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<SignInProgress> | null;
    if (
      typeof saved?.email !== "string" ||
      typeof saved.sentAt !== "number" ||
      typeof saved.page !== "string" ||
      Date.now() - saved.sentAt > MAX_AGE_MS
    ) {
      return null;
    }
    return { email: saved.email, sentAt: saved.sentAt, page: saved.page };
  } catch {
    return null;
  }
}

export function clearSignIn(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage unavailable
  }
}
