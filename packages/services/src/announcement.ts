import { DateTime } from "luxon";
import { announcement as announcementData, type AnnouncementCandidate } from "data";
import type { NewFeatureNotificationPayload } from "models";
import { log } from "otel";
import { enqueueNotification, enqueueNotifications } from "queue";
import {
  announcedChanges,
  announcementCopy,
  envValue,
  unseenChange,
  type AnnouncedChange,
} from "shared";
import { CHANGELOG_PUSH_KEY, CHANGELOG_SEEN_KEY } from "./user.js";
import { err, ok, type Result } from "./types.js";

/** The app promises "once a month at most". */
const MIN_DAYS_BETWEEN = 28;
/** Notifications arrive in these hours of the person's own day. */
const FIRST_HOUR = 10;
const LAST_HOUR = 20;

export type Announcement = {
  changeId: string;
  /** When the change reached people, as YYYY-MM-DD. */
  date: string;
  /** The notification, word for word. */
  title: string;
  body: string;
  sentAt: Date | null;
  /** How many people it went to, or would go to now. Null for an old one that was never sent. */
  recipients: number | null;
  /** Why it can't be sent now, or null when it can. */
  blocked: string | null;
};

function payloadFor(change: AnnouncedChange, test?: true): NewFeatureNotificationPayload {
  return {
    type: "new_feature",
    changeId: change.id,
    ...announcementCopy(change),
    ...(test ? { test } : {}),
    createdAt: new Date().toISOString(),
  };
}

/** They haven't turned these off, and `changeId` is still news to them. */
function wants(person: AnnouncementCandidate, changeId: string): boolean {
  return person.push !== "off" && unseenChange(person)?.id === changeId;
}

async function recipientsOf(changeId: string): Promise<AnnouncementCandidate[]> {
  const people = await announcementData.candidates({
    seen: CHANGELOG_SEEN_KEY,
    push: CHANGELOG_PUSH_KEY,
  });
  return people.filter((p) => wants(p, changeId));
}

/** Milliseconds until it's daytime for them; 0 when it is now. */
export function delayUntilDaytime(timezone: string | null, now = new Date()): number {
  const zoned = DateTime.fromJSDate(now, { zone: timezone ?? "utc" });
  const local = zoned.isValid ? zoned : DateTime.fromJSDate(now, { zone: "utc" });
  if (local.hour >= FIRST_HOUR && local.hour < LAST_HOUR) return 0;
  const day = local.hour < FIRST_HOUR ? local : local.plus({ days: 1 });
  return day.startOf("day").set({ hour: FIRST_HOUR }).toMillis() - now.getTime();
}

function pushIsSetUp(): boolean {
  return !!envValue("VAPID_PUBLIC_KEY") && !!envValue("VAPID_PRIVATE_KEY");
}

async function list(): Promise<Announcement[]> {
  const sent = await announcementData.listSent();
  const lastSentAt = sent[0]?.sentAt;
  const nextAt = lastSentAt && DateTime.fromJSDate(lastSentAt).plus({ days: MIN_DAYS_BETWEEN });

  return Promise.all(
    announcedChanges().map(async (change, i) => {
      const row = sent.find((s) => s.changeId === change.id);
      const recipients = row
        ? row.recipients
        : i === 0
          ? (await recipientsOf(change.id)).length
          : null;
      const blocked = row
        ? "Already sent"
        : i > 0
          ? "Only the newest one can be sent"
          : !pushIsSetUp()
            ? "Notifications aren’t set up on this server"
            : nextAt && nextAt > DateTime.now()
              ? `The last one was less than ${MIN_DAYS_BETWEEN} days ago. Possible from ${nextAt.toUTC().toISODate()}`
              : recipients === 0
                ? "Nobody left to tell"
                : null;
      return {
        changeId: change.id,
        date: change.date,
        ...announcementCopy(change),
        sentAt: row?.sentAt ?? null,
        recipients,
        blocked,
      };
    }),
  );
}

/**
 * Notifications about big new features. The words come from the changelog, so
 * this only decides whether, when and to whom. Callers check for an admin.
 */
export const announcementService = {
  /** Every announced change, newest first. */
  list,

  /** Sends it to the admin's own devices now, as often as they like. */
  sendTest: async (adminId: string, changeId: string): Promise<Result<void>> => {
    const change = announcedChanges().find((c) => c.id === changeId);
    if (!change) return err("There is no announced change with that id", 404);
    if (!pushIsSetUp()) return err("Notifications aren’t set up on this server", 400);
    const [me] = await announcementData.candidates(
      { seen: CHANGELOG_SEEN_KEY, push: CHANGELOG_PUSH_KEY },
      adminId,
    );
    if (!me) {
      return err("None of your devices get notifications. Turn them on in Tab under You → Notifications", 400);
    }
    await enqueueNotification(adminId, payloadFor(change, true));
    return ok(undefined);
  },

  /** Sends it to everyone it's news to, in their daytime. Works once per change. */
  send: async (adminId: string, changeId: string): Promise<Result<{ recipients: number }>> => {
    const item = (await list()).find((a) => a.changeId === changeId);
    const change = announcedChanges().find((c) => c.id === changeId);
    if (!item || !change) return err("There is no announced change with that id", 404);
    if (item.blocked) return err(item.blocked, 409);

    const people = await recipientsOf(changeId);
    const recipients = people.length;
    const claimed = await announcementData.claim({ changeId, sentBy: adminId, recipients });
    if (!claimed) return err("Already sent", 409);

    const now = new Date();
    const payload = payloadFor(change);
    try {
      await enqueueNotifications(
        people.map((p) => ({
          // Trying again after a failure halfway doesn't reach anyone twice.
          jobId: `announce-${changeId}-${p.userId}`,
          userId: p.userId,
          payload,
          delay: delayUntilDaytime(p.timezone, now),
        })),
      );
    } catch (e) {
      await announcementData.release(changeId);
      throw e;
    }
    log("info", `Announcement sent: ${changeId}`, {
      event: "announcement.sent",
      userId: adminId,
      changeId,
      recipients,
    });
    return ok({ recipients });
  },

  /** Checked again on delivery: hours later they may have seen it or turned these off. */
  stillWanted: async (userId: string, changeId: string): Promise<boolean> => {
    const [person] = await announcementData.candidates(
      { seen: CHANGELOG_SEEN_KEY, push: CHANGELOG_PUSH_KEY },
      userId,
    );
    return !!person && wants(person, changeId);
  },
};
