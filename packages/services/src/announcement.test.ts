import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { announcement as data } from "data";
import { enqueueNotification, enqueueNotifications } from "queue";
import { announcedChanges, announcementCopy } from "shared";
import { announcementService, delayUntilDaytime } from "./announcement.js";

const latest = announcedChanges()[0]!;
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

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: NOON });
  vi.stubEnv("VAPID_PUBLIC_KEY", "public");
  vi.stubEnv("VAPID_PRIVATE_KEY", "private");
  vi.mocked(data.listSent).mockResolvedValue([]);
  vi.mocked(data.claim).mockResolvedValue(true);
  vi.mocked(data.candidates).mockResolvedValue([person("ana")]);
  vi.mocked(enqueueNotifications).mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("send", () => {
  test("reaches only people it's news to, who want it, in their daytime", async () => {
    vi.mocked(data.candidates).mockResolvedValue([
      person("ana"),
      person("night", { timezone: "America/Los_Angeles" }),
      person("saw-it", { seenId: latest.id }),
      person("newer-version", { seenId: "from-the-future" }),
      person("off", { push: "off" }),
      person("new-here", { joinedAt: new Date(latest.date) }),
    ]);

    const result = await announcementService.send("admin", latest.id);

    expect(result).toEqual({ success: true, data: { recipients: 2 } });
    expect(data.claim).toHaveBeenCalledWith({
      changeId: latest.id,
      sentBy: "admin",
      recipients: 2,
    });
    const jobs = vi.mocked(enqueueNotifications).mock.calls[0]![0];
    // 12:00 UTC is 05:00 in Los Angeles.
    expect(jobs.map((j) => [j.userId, j.delay])).toEqual([
      ["ana", 0],
      ["night", 5 * 3_600_000],
    ]);
    expect(jobs[0]).toMatchObject({
      jobId: `announce-${latest.id}-ana`,
      payload: { type: "new_feature", changeId: latest.id, ...announcementCopy(latest) },
    });
  });

  test("works once per change", async () => {
    vi.mocked(data.listSent).mockResolvedValue([
      { changeId: latest.id, sentBy: "admin", sentAt: new Date("2030-01-01"), recipients: 7 },
    ]);
    expect(await announcementService.send("admin", latest.id)).toMatchObject({
      success: false,
      status: 409,
    });
    expect(enqueueNotifications).not.toHaveBeenCalled();
  });

  test("two admins at the same moment send it once", async () => {
    vi.mocked(data.claim).mockResolvedValue(false);
    expect(await announcementService.send("admin", latest.id)).toMatchObject({ status: 409 });
    expect(enqueueNotifications).not.toHaveBeenCalled();
  });

  test("waits 28 days after the last one", async () => {
    const sent = (sentAt: string) => [
      { changeId: "earlier", sentBy: "admin", sentAt: new Date(sentAt), recipients: 7 },
    ];
    vi.mocked(data.listSent).mockResolvedValue(sent("2030-05-20T12:00:00Z"));
    expect(await announcementService.send("admin", latest.id)).toMatchObject({
      success: false,
      error: expect.stringContaining("2030-06-17"),
    });

    vi.mocked(data.listSent).mockResolvedValue(sent("2030-05-10T12:00:00Z"));
    expect(await announcementService.send("admin", latest.id)).toMatchObject({ success: true });
  });

  test("can be tried again when queueing fails", async () => {
    vi.mocked(enqueueNotifications).mockRejectedValue(new Error("queue down"));
    await expect(announcementService.send("admin", latest.id)).rejects.toThrow("queue down");
    expect(data.release).toHaveBeenCalledWith(latest.id);
  });

  test("refuses an unknown change and a server without push keys", async () => {
    expect(await announcementService.send("admin", "nope")).toMatchObject({ status: 404 });
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    expect(await announcementService.send("admin", latest.id)).toMatchObject({ status: 409 });
    expect(data.claim).not.toHaveBeenCalled();
  });
});

describe("sendTest", () => {
  test("goes to the admin alone, also after they've seen it or turned these off", async () => {
    vi.mocked(data.candidates).mockResolvedValue([
      person("admin", { seenId: latest.id, push: "off" }),
    ]);
    expect(await announcementService.sendTest("admin", latest.id)).toMatchObject({ success: true });
    expect(enqueueNotification).toHaveBeenCalledWith(
      "admin",
      expect.objectContaining({ type: "new_feature", test: true }),
    );
    expect(data.claim).not.toHaveBeenCalled();
  });

  test("says so when none of their devices get notifications", async () => {
    vi.mocked(data.candidates).mockResolvedValue([]);
    expect(await announcementService.sendTest("admin", latest.id)).toMatchObject({ status: 400 });
    expect(enqueueNotification).not.toHaveBeenCalled();
  });
});

test("stillWanted is false once they've seen it or turned these off", async () => {
  const wanted = async (over: object) => {
    vi.mocked(data.candidates).mockResolvedValue([person("ana", over)]);
    return announcementService.stillWanted("ana", latest.id);
  };
  expect(await wanted({})).toBe(true);
  expect(await wanted({ seenId: latest.id })).toBe(false);
  expect(await wanted({ push: "off" })).toBe(false);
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
