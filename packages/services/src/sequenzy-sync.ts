import { createHash } from "node:crypto";
import { sequenzySync as store, type SyncUserRow } from "data";
import { parseOnboardingState } from "models";
import { log } from "otel";
import { SequenzyClient } from "sequenzy";
import { envValue } from "shared";

/**
 * One-way copy of people and their milestones to Sequenzy. Off unless
 * `SEQUENZY_SYNC_ENABLED` is true: a server that only sends its sign-in codes
 * through Sequenzy never uploads its users.
 *
 * It must never cause an email, whatever the API key allows:
 * - contacts are created outside sequences, lists and double opt-in
 * - it only touches people and events older than `MIN_AGE_HOURS`. Sequenzy files
 *   anything over an hour old as history, which starts nothing
 * - it never sends a status, and sends an existing contact's email address only
 *   after the person changed it in Tab: a new address makes a bounced contact
 *   active again
 * - it never brings back a contact that was deleted there
 */
const MIN_AGE_HOURS = 2;

/** Sequenzy's limit for one batch. */
const EVENTS_PER_REQUEST = 25;

type Client = Pick<
  SequenzyClient["subscribers"],
  "create" | "update" | "updateByExternalId" | "importEvents"
>;

function isTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** What Sequenzy knows about someone. Empty values are left out: it rejects some of them. */
export function toProfile(user: SyncUserRow) {
  const [firstName = "", ...rest] = (user.name ?? "").trim().split(/\s+/);
  const intent = parseOnboardingState(user.onboarding)?.intent;
  return {
    firstName: firstName.slice(0, 255),
    lastName: rest.join(" ").slice(0, 255),
    ...(user.timezone && isTimezone(user.timezone) && { timezone: user.timezone }),
    customAttributes: {
      ...(user.username && { username: user.username }),
      ...(user.defaultCurrency && { default_currency: user.defaultCurrency }),
      ...(intent && { onboarding_intent: intent }),
      ...(user.lastActiveOn && { last_active_on: user.lastActiveOn }),
      profile_completed: Boolean(user.username),
      push_enabled: user.pushEnabled,
      group_tabs: user.groupTabs,
      friends: user.friends,
      expenses_added: user.expensesAdded,
    },
  };
}

type Profile = ReturnType<typeof toProfile>;

function statusCode(err: unknown): number | undefined {
  return (err as { statusCode?: number } | null)?.statusCode;
}

/** Sequenzy's messages can quote the address. */
function describe(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/[^\s<>"'(),;:]+@[^\s<>"'(),;:]+/g, "[email]").slice(0, 500);
}

/** Returns whether the contact is new. */
async function addContact(client: Client, user: SyncUserRow, profile: Profile): Promise<boolean> {
  // Someone added by hand, or by a run that stopped halfway, keeps their
  // subscription. Creating them again might resubscribe them.
  try {
    await client.update({
      emailPathParam: user.email,
      externalId: user.id,
      ...profile,
      customAttributesStrategy: "merge",
    });
    return false;
  } catch (err) {
    if (statusCode(err) !== 404) throw err;
  }
  await client.create({
    ...profile,
    email: user.email,
    externalId: user.id,
    createdAt: user.createdAt,
    lists: [],
    enrollInSequences: false,
    optInMode: "confirmed",
    duplicateStrategy: "skip",
  });
  return true;
}

async function syncEvents(client: Client, user: SyncUserRow, cutoff: string): Promise<number> {
  const events = await store.listEvents(user.id, user.eventsThrough, cutoff);
  for (let i = 0; i < events.length; i += EVENTS_PER_REQUEST) {
    const batch = events.slice(i, i + EVENTS_PER_REQUEST);
    const result = await client.importEvents({
      events: batch.map((e) => ({
        externalId: user.id,
        eventId: e.id,
        name: e.name,
        occurredAt: e.at,
      })),
    });
    if (result.failed || result.sideEffectFailed) {
      throw new Error(`Sequenzy refused events: ${result.error ?? "side effects failed"}`);
    }
  }
  if (events.length > 0 || !user.eventsThrough) await store.saveEventsThrough(user.id, cutoff);
  return events.length;
}

export type SequenzySyncResult = {
  created: number;
  updated: number;
  events: number;
  removed: number;
  failed: number;
};

export async function syncToSequenzy(client: Client): Promise<SequenzySyncResult> {
  const result = { created: 0, updated: 0, events: 0, removed: 0, failed: 0 };
  const cutoff = await store.cutoff(MIN_AGE_HOURS);

  for (const user of await store.listUsers(cutoff)) {
    try {
      const profile = toProfile(user);
      const hash = createHash("sha256").update(JSON.stringify(profile)).digest("hex");
      const newEmail = user.sentEmail && user.sentEmail !== user.email ? user.email : null;
      if (!user.profileHash) {
        const created = await addContact(client, user, profile);
        await store.saveProfile(user.id, hash, user.email);
        result[created ? "created" : "updated"]++;
      } else if (user.profileHash !== hash || newEmail) {
        await client.updateByExternalId({
          externalId: user.id,
          ...profile,
          ...(newEmail && { email: newEmail }),
          customAttributesStrategy: "merge",
        });
        await store.saveProfile(user.id, hash, user.email);
        result.updated++;
      }
      result.events += await syncEvents(client, user, cutoff);
    } catch (err) {
      const status = statusCode(err);
      if (status === 404 && user.profileHash) {
        await store.markRemoved(user.id);
        result.removed++;
        continue;
      }
      // A bad key or a rate limit would fail for everyone else too. The next run
      // carries on from here.
      if (status === 401 || status === 403 || status === 429) {
        throw new Error(`Sequenzy sync stopped (${status}): ${describe(err)}`);
      }
      result.failed++;
      log("warn", "Could not sync a person to Sequenzy", {
        event: "sequenzy.sync.user_failed",
        userId: user.id,
        status,
        error: describe(err),
      });
    }
  }
  return result;
}

export const sequenzySyncService = {
  enabled: () =>
    envValue("SEQUENZY_SYNC_ENABLED") === "true" && Boolean(envValue("SEQUENZY_API_KEY")),

  run: async (): Promise<SequenzySyncResult | null> => {
    const apiKey = envValue("SEQUENZY_API_KEY");
    if (!apiKey || !sequenzySyncService.enabled()) return null;
    const result = await syncToSequenzy(new SequenzyClient({ apiKey }).subscribers);
    log("info", "Synced people to Sequenzy", { event: "sequenzy.sync.completed", ...result });
    return result;
  },
};
