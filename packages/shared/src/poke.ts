/** Most pokes one push can stand for. */
export const MAX_POKES_PER_PUSH = 999;

/** Used by the server for a push, and by the service worker to add up several. */
export function pokeTitle(fromUserName: string | null | undefined, count = 1): string {
  const who = fromUserName?.trim() || "Someone";
  return count > 1 ? `${who} poked you ${count} times` : `${who} poked you`;
}
