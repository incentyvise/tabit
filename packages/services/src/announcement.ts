import { DateTime } from "luxon";
import { announcement as announcementData, type AnnouncementCandidate } from "data";
import type { AnnouncementWords, NewFeatureNotificationPayload } from "models";
import { log } from "otel";
import { enqueueNotification, enqueueNotifications } from "queue";
import { allChanges, announcementTitle, envValue, isNewsTo, type DatedChange } from "shared";
import { CHANGELOG_PUSH_KEY, CHANGELOG_SEEN_KEY } from "./user.js";
import { err, ok, type Result } from "./types.js";

/** At most one notification a day. */
const MIN_HOURS_BETWEEN = 24;
/** Notifications arrive in these hours of the person's own day. */
const FIRST_HOUR = 10;
const LAST_HOUR = 20;
/** Older changes aren't worth announcing any more. */
const LISTED = 20;

const KEYS = { seen: CHANGELOG_SEEN_KEY, push: CHANGELOG_PUSH_KEY };

export type Announcement = {
  changeId: string;
  /** The change as the changelog has it. */
  changeTitle: string;
  changeText: string;
  date: string;
  status: "none" | "draft" | "published";
  /** Suggested from the change until there is a draft. */
  name: string;
  text: string;
  publishedAt: Date | null;
  /** How many people a notification went to. Null when it was only the card. */
  recipients: number | null;
  /** How many people a notification would go to now. */
  reach: number;
};

export type AnnouncementOverview = {
  /** Drafts first, then the newest changes. */
  changes: Announcement[];
  /** Why no notification can go out now, or null when it can. The card always can. */
  notifyBlocked: string | null;
};

const findChange = (id: string): DatedChange | undefined => allChanges().find((c) => c.id === id);

function payloadFor(words: AnnouncementWords, test?: true): NewFeatureNotificationPayload {
  return {
    type: "new_feature",
    changeId: words.changeId,
    title: announcementTitle(words.name),
    body: words.text,
    ...(test ? { test } : {}),
    createdAt: new Date().toISOString(),
  };
}

/** They haven't turned these off, and the change is still news to them. */
const wants = (person: AnnouncementCandidate, change: DatedChange): boolean =>
  person.push !== "off" && isNewsTo(change, person);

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

function notifyBlockedBy(rows: Array<{ publishedAt: Date | null; recipients: number | null }>): string | null {
  if (!pushIsSetUp()) return "Notifications aren’t set up on this server";
  const last = Math.max(
    ...rows.map((r) => (r.recipients === null ? 0 : (r.publishedAt?.getTime() ?? 0))),
    0,
  );
  return Date.now() - last < MIN_HOURS_BETWEEN * 3_600_000
    ? "One went out in the last 24 hours. Only one a day is possible"
    : null;
}

/**
 * Announcing a big change: a card and a dot in the app, and a notification.
 * Anyone's draft changes nothing for people until an admin publishes it.
 * Callers check for an admin.
 */
export const announcementService = {
  overview: async (): Promise<AnnouncementOverview> => {
    const [rows, people] = await Promise.all([
      announcementData.list(),
      announcementData.candidates(KEYS),
    ]);
    const changes = allChanges()
      .slice(0, LISTED)
      .map((change): Announcement => {
        const row = rows.find((r) => r.changeId === change.id);
        return {
          changeId: change.id,
          changeTitle: change.title,
          changeText: change.text,
          date: change.date,
          status: !row ? "none" : row.publishedAt ? "published" : "draft",
          name: row?.name ?? change.title.charAt(0).toLowerCase() + change.title.slice(1),
          text: row?.text ?? change.text.split(/(?<=[.!?])\s/)[0]!,
          publishedAt: row?.publishedAt ?? null,
          recipients: row?.recipients ?? null,
          reach: people.filter((p) => wants(p, change)).length,
        };
      });
    const isDraft = (a: Announcement) => a.status === "draft";
    return {
      changes: [...changes.filter(isDraft), ...changes.filter((a) => !isDraft(a))],
      notifyBlocked: notifyBlockedBy(rows),
    };
  },

  saveDraft: async (words: AnnouncementWords): Promise<Result<void>> => {
    if (!findChange(words.changeId)) return err("There is no change with that id", 404);
    if (!(await announcementData.saveDraft(words))) return err("Already published", 409);
    return ok(undefined);
  },

  /** Sends these words to the admin's own devices, as often as they like. */
  sendTest: async (adminId: string, words: AnnouncementWords): Promise<Result<void>> => {
    if (!findChange(words.changeId)) return err("There is no change with that id", 404);
    if (!pushIsSetUp()) return err("Notifications aren’t set up on this server", 400);
    const [me] = await announcementData.candidates(KEYS, adminId);
    if (!me) {
      return err("None of your devices get notifications. Turn them on in Tab under You → Notifications", 400);
    }
    await enqueueNotification(adminId, payloadFor(words, true));
    return ok(undefined);
  },

  /**
   * Shows the card to everyone it's news to and, with `notify`, sends them a
   * notification in their daytime. Takes the words, not the saved draft, so
   * what goes out is what the admin had in front of them.
   */
  publish: async (
    adminId: string,
    { notify, ...words }: AnnouncementWords & { notify: boolean },
  ): Promise<Result<{ recipients: number | null }>> => {
    const change = findChange(words.changeId);
    if (!change) return err("There is no change with that id", 404);

    let people: AnnouncementCandidate[] = [];
    if (notify) {
      const blocked = notifyBlockedBy(await announcementData.list());
      if (blocked) return err(blocked, 409);
      people = (await announcementData.candidates(KEYS)).filter((p) => wants(p, change));
    }
    const recipients = notify ? people.length : null;
    if (!(await announcementData.publish(words, { by: adminId, recipients }))) {
      return err("Already published", 409);
    }

    const now = new Date();
    const payload = payloadFor(words);
    try {
      await enqueueNotifications(
        people.map((p) => ({
          // Trying again after a failure halfway doesn't reach anyone twice.
          jobId: `announce-${change.id}-${p.userId}`,
          userId: p.userId,
          payload,
          delay: delayUntilDaytime(p.timezone, now),
        })),
      );
    } catch (e) {
      await announcementData.unpublish(change.id);
      throw e;
    }
    log("info", `Announcement published: ${change.id}`, {
      event: "announcement.published",
      userId: adminId,
      changeId: change.id,
      recipients,
    });
    return ok({ recipients });
  },

  /**
   * Checked again on delivery: hours later they may have seen it or turned these
   * off, or something newer was announced.
   */
  stillWanted: async (userId: string, changeId: string): Promise<boolean> => {
    const change = findChange(changeId);
    if (!change) return false;
    const [latest, [person]] = await Promise.all([
      announcementData.latest(),
      announcementData.candidates(KEYS, userId),
    ]);
    return latest?.changeId === changeId && !!person && wants(person, change);
  },
};
