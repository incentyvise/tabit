import { forgetUser } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { clearDrafts } from "@/lib/form-drafts";
import { clear as clearOfflineQueue } from "@/lib/offline-queue";
import { disconnectPush } from "@/lib/push";
import { persister } from "@/src/lib/persister";
import { queryClient } from "@/src/lib/query-client";

const LAST_USER_KEY = "tabit:lastUserId";
const PUSH_DISCONNECT_MS = 3_000;

/** Someone's session expired on this device, as opposed to a first visit. */
export function hasSignedInBefore(): boolean {
  try {
    return localStorage.getItem(LAST_USER_KEY) !== null;
  } catch {
    return false;
  }
}

/** Drop every trace of the current user's data (memory, IndexedDB, offline queue, drafts). */
export async function clearUserData(): Promise<void> {
  await queryClient.cancelQueries();
  queryClient.clear();
  clearDrafts();
  await Promise.allSettled([persister.removeClient(), clearOfflineQueue()]);
}

export async function signOutAndClear(): Promise<void> {
  try {
    // Needs the session, so first. Capped: signing out has to work offline too.
    await Promise.race([
      disconnectPush().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, PUSH_DISCONNECT_MS)),
    ]);
    await authClient.signOut();
  } finally {
    forgetUser();
    await clearUserData();
    try {
      localStorage.removeItem(LAST_USER_KEY);
    } catch {
      // storage unavailable
    }
    window.location.replace("/login");
  }
}

/**
 * Guard against a cache restored from a different account (e.g. the session
 * expired and another user signed in on a shared device).
 */
export async function ensureCacheOwner(userId: string): Promise<void> {
  let previous: string | null = null;
  try {
    previous = localStorage.getItem(LAST_USER_KEY);
    localStorage.setItem(LAST_USER_KEY, userId);
  } catch {
    return;
  }
  if (previous && previous !== userId) {
    await clearUserData();
  }
}
