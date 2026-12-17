export const OFFLINE_MESSAGE =
  "Couldn't reach Tab It. Check your connection and try again.";

/**
 * Whether a request never got an answer (offline, DNS, dropped connection).
 * Browsers only report this as a TypeError with wording of their own, e.g.
 * "Failed to fetch" (Chrome), "Load failed" (Safari), "NetworkError…" (Firefox).
 */
export function isNetworkError(err: unknown): boolean {
  return (
    err instanceof TypeError &&
    /fetch|load failed|network|connection/i.test(err.message)
  );
}
