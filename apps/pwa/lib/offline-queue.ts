import { createStore, get, set, update } from "idb-keyval";

/**
 * Actions to replay once there's a connection. Shared by the page and the
 * service worker (Accept/Reject on a push notification), so nothing here may
 * depend on `window`.
 */
const STORE_NAME = "tabit-offline-queue";
const QUEUE_KEY = "queue";
const LOCK_NAME = "tabit-offline-queue";

export type OfflineActionType =
  | "accept_friend_request"
  | "reject_friend_request"
  | "accept_tab_invite"
  | "reject_tab_invite";

export type OfflineAction = {
  id: string;
  type: OfflineActionType;
  payload: Record<string, unknown>;
  timestamp: number;
  retries: number;
};

/**
 * - `done`: succeeded, or the server said no for good
 * - `failed`: the server had a problem; try again a limited number of times
 * - `unreachable`: not sent (offline, signed out); keep it for as long as it takes
 */
export type ActionOutcome = "done" | "failed" | "unreachable";

const MAX_RETRIES = 3;

/** What to do with an action after the server's answer (no status: no answer). */
export function outcomeForStatus(status: number | undefined): ActionOutcome {
  if (status === undefined || status === 401) return "unreachable";
  if (status >= 500 || status === 408 || status === 429) return "failed";
  return "done";
}

function getStore() {
  if (typeof indexedDB === "undefined") return null;
  return createStore(STORE_NAME, "actions");
}

/** One read-and-write step, so the page and the worker can't undo each other. */
async function updateQueue(
  change: (queue: OfflineAction[]) => OfflineAction[],
): Promise<void> {
  const store = getStore();
  if (!store) return;
  await update<OfflineAction[]>(QUEUE_KEY, (queue) => change(queue ?? []), store);
}

export async function enqueue(
  action: Omit<OfflineAction, "id" | "timestamp" | "retries">,
): Promise<void> {
  const added: OfflineAction = {
    ...action,
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    retries: 0,
  };
  await updateQueue((queue) => [...queue, added]);
}

export async function getAll(): Promise<OfflineAction[]> {
  const store = getStore();
  if (!store) return [];
  return (await get<OfflineAction[]>(QUEUE_KEY, store)) ?? [];
}

export async function clear(): Promise<void> {
  const store = getStore();
  if (!store) return;
  await set(QUEUE_KEY, [], store);
}

export async function remove(actionId: string): Promise<void> {
  await updateQueue((queue) => queue.filter((a) => a.id !== actionId));
}

async function countRetry(actionId: string): Promise<void> {
  await updateQueue((queue) =>
    queue
      .map((a) => (a.id === actionId ? { ...a, retries: a.retries + 1 } : a))
      .filter((a) => a.retries < MAX_RETRIES),
  );
}

/**
 * Run every queued action once, oldest first. Only one page or worker does this
 * at a time, and an action stays queued until it's finished, so being killed
 * halfway loses nothing. Resolves to how many are left to retry.
 */
export async function drainQueue(
  run: (action: OfflineAction) => Promise<ActionOutcome>,
): Promise<number> {
  const drain = async () => {
    for (const action of await getAll()) {
      const outcome = await run(action).catch((): ActionOutcome => "failed");
      if (outcome === "unreachable") break;
      if (outcome === "done") await remove(action.id);
      else await countRetry(action.id);
    }
    return (await getAll()).length;
  };
  return typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request(LOCK_NAME, drain)
    : drain();
}
