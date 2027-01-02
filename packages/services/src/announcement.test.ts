import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { announcement as data } from "data";
import { enqueueNotification, enqueueNotifications } from "queue";
import { allChanges } from "shared";
import { announcementService, delayUntilDaytime } from "./announcement.js";

const [change, other] = allChanges() as [ReturnType<typeof allChanges>[0], ReturnType<typeof allChanges>[0]];
const words = { changeId: change.id, name: "profile pictures", text: "Swap your face." };
const NOON = new Date("2030-06-15T12:00:00Z");

function person(userId: string, over: object = {}) {
  return {
    userId,
    timezone: "UTC",
    joinedAt: new Date("2020-01-01"),
    seenId: null as string | null,
    push: null as string | null,
    ...over,
  };
}

function row(changeId: string, over: object = {}) {
  return {
    changeId, name: "a name", text: "A text.", updatedAt: NOON,
    publishedAt: null as Date | null, publishedBy: null, recipients: null as number | null,
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: NOON });
  vi.stubEnv("VAPID_PUBLIC_KEY", "public");
  vi.stubEnv("VAPID_PRIVATE_KEY", "private");
  vi.mocked(data.list).mockResolvedValue([]);
  vi.mocked(data.publish).mockResolvedValue(true);
  vi.mocked(data.saveDraft).mockResolvedValue(true);
  vi.mocked(data.candidates).mockResolvedValue([person("ana")]);
  vi.mocked(enqueueNotifications).mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("publish", () => {
  const publish = (notify = true) => announcementService.publish("admin", { ...words, notify });

  test("notifies only people it's news to, who want it, in their daytime", async () => {
    vi.mocked(data.candidates).mockResolvedValue([
      person("ana"),
      person("night", { timezone: "America/Los_Angeles" }),
      person("saw-it", { seenId: change.id }),
      person("saw-another", { seenId: other.id }),
      person("off", { push: "off" }),
      person("new-here", { joinedAt: new Date(change.date) }),
    ]);

    expect(await publish()).toEqual({ success: true, data: { recipients: 3 } });
    expect(data.publish).toHaveBeenCalledWith(words, { by: "admin", recipients: 3 });
    const jobs = vi.mocked(enqueueNotifications).mock.calls[0]![0];
    // 12:00 UTC is 05:00 in Los Angeles.
    expect(jobs.map((j) => [j.userId, j.delay])).toEqual([
      ["ana", 0],
      ["night", 5 * 3_600_000],
      ["saw-another", 0],
    ]);
    expect(jobs[0]).toMatchObject({
      jobId: `announce-${change.id}-ana`,
      payload: { type: "new_feature", title: "New in Tab: profile pictures", body: "Swap your face." },
    });
  });

  test("can be the card alone, also right after a notification", async () => {
    vi.mocked(data.list).mockResolvedValue([row(other.id, { publishedAt: NOON, recipients: 7 })]);
    expect(await publish(false)).toEqual({ success: true, data: { recipients: null } });
    expect(enqueueNotifications).toHaveBeenCalledWith([]);
  });

  test("notifies at most once a day", async () => {
    const last = (publishedAt: string, recipients: number | null = 7) =>
      vi.mocked(data.list).mockResolvedValue([
        row(other.id, { publishedAt: new Date(publishedAt), recipients }),
      ]);
    last("2030-06-14T13:00:00Z");
    expect(await publish()).toMatchObject({ success: false, status: 409 });
    expect(data.publish).not.toHaveBeenCalled();

    // Only the card, so nobody was notified.
    last("2030-06-14T13:00:00Z", null);
    expect(await publish()).toMatchObject({ success: true });
    last("2030-06-14T12:00:00Z");
    expect(await publish()).toMatchObject({ success: true });
  });

  test("works once per change, also for two admins at the same moment", async () => {
    vi.mocked(data.publish).mockResolvedValue(false);
    expect(await publish()).toMatchObject({ success: false, status: 409 });
    expect(enqueueNotifications).not.toHaveBeenCalled();
  });

  test("is a draft again when queueing fails", async () => {
    vi.mocked(enqueueNotifications).mockRejectedValue(new Error("queue down"));
    await expect(publish()).rejects.toThrow("queue down");
    expect(data.unpublish).toHaveBeenCalledWith(change.id);
  });

  test("refuses an unknown change, and a notification without push keys", async () => {
    expect(
      await announcementService.publish("admin", { ...words, changeId: "nope", notify: true }),
    ).toMatchObject({ status: 404 });
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    expect(await publish()).toMatchObject({ status: 409 });
    expect(data.publish).not.toHaveBeenCalled();
    expect(await publish(false)).toMatchObject({ success: true });
  });
});

test("the overview has drafts first and suggests words for the rest", async () => {
  vi.mocked(data.list).mockResolvedValue([row(other.id)]);
  vi.mocked(data.candidates).mockResolvedValue([person("ana"), person("bo", { seenId: change.id })]);
  const { changes, notifyBlocked } = await announcementService.overview();
  expect(notifyBlocked).toBeNull();
  expect(changes[0]).toMatchObject({ changeId: other.id, status: "draft", name: "a name", reach: 2 });
  expect(changes[1]).toMatchObject({ changeId: change.id, status: "none", reach: 1 });
  expect(change.text.startsWith(changes[1]!.text)).toBe(true);
});

describe("sendTest", () => {
  test("goes to the admin alone, also after they've seen it or turned these off", async () => {
    vi.mocked(data.candidates).mockResolvedValue([
      person("admin", { seenId: change.id, push: "off" }),
    ]);
    expect(await announcementService.sendTest("admin", words)).toMatchObject({ success: true });
    expect(enqueueNotification).toHaveBeenCalledWith(
      "admin",
      expect.objectContaining({ title: "New in Tab: profile pictures", test: true }),
    );
    expect(data.publish).not.toHaveBeenCalled();
  });

  test("says so when none of their devices get notifications", async () => {
    vi.mocked(data.candidates).mockResolvedValue([]);
    expect(await announcementService.sendTest("admin", words)).toMatchObject({ status: 400 });
    expect(enqueueNotification).not.toHaveBeenCalled();
  });
});

test("stillWanted is false once they've seen it, turned these off, or something newer came", async () => {
  const wanted = async (over: object, latest = change.id) => {
    vi.mocked(data.candidates).mockResolvedValue([person("ana", over)]);
    vi.mocked(data.latest).mockResolvedValue({ changeId: latest, name: "x" });
    return announcementService.stillWanted("ana", change.id);
  };
  expect(await wanted({})).toBe(true);
  expect(await wanted({ seenId: change.id })).toBe(false);
  expect(await wanted({ push: "off" })).toBe(false);
  expect(await wanted({}, other.id)).toBe(false);
});

test.each([
  ["UTC", "2030-06-15T10:00:00Z", 0],
  ["UTC", "2030-06-15T19:59:00Z", 0],
  ["UTC", "2030-06-15T20:00:00Z", 14],
  ["UTC", "2030-06-15T09:00:00Z", 1],
  ["Asia/Kolkata", "2030-06-15T00:30:00Z", 4],
  [null, "2030-06-15T09:00:00Z", 1],
  ["Not/AZone", "2030-06-15T09:00:00Z", 1],
  // The clocks go forward that night, so 10:00 comes an hour sooner.
  ["Europe/Berlin", "2030-03-30T19:00:00Z", 13],
])("in %s at %s it waits %d hours", (timezone, now, hours) => {
  expect(delayUntilDaytime(timezone, new Date(now)) / 3_600_000).toBe(hours);
});
