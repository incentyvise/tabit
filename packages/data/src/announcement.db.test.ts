/**
 * Who a new-feature notification can reach, against a real Postgres. Run with
 * `pnpm test:db` (needs TEST_DATABASE_URL with migrations applied); skipped otherwise.
 */
import { beforeAll, describe, expect, test } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.REQUIRE_DB_TESTS) {
  throw new Error("REQUIRE_DB_TESTS is set but TEST_DATABASE_URL is not");
}
if (url) process.env.DATABASE_URL = url;

const KEYS = { seen: "changelog_seen", push: "changelog_push" };

let dbm: typeof import("db");
let data: typeof import("./index.js");

let n = 0;
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${++n}`;

async function mkUser(over: { banned?: boolean; banExpires?: Date } = {}, devices = 1) {
  const id = uid("u");
  await dbm.db.insert(dbm.user).values({ id, name: "Ana", email: `${id}@example.com`, ...over });
  for (let i = 0; i < devices; i++) {
    await data.push.insert({ userId: id, endpoint: `https://push.example.com/${uid("e")}`, p256dh: "p", auth: "a" });
  }
  return id;
}

describe.skipIf(!url)("announcement", () => {
  beforeAll(async () => {
    dbm = await import("db");
    data = await import("./index.js");
  });

  test("lists each person with a device once, with their preferences", async () => {
    const plain = await mkUser({}, 2);
    const chose = await mkUser();
    await data.preference.upsert(chose, KEYS.seen, "pictures");
    await data.preference.upsert(chose, KEYS.push, "off");
    await data.preference.upsert(chose, "onboarding", "{}");
    const noDevice = await mkUser({}, 0);
    const banned = await mkUser({ banned: true });
    const banOver = await mkUser({ banned: true, banExpires: new Date("2020-01-01") });

    const all = await data.announcement.candidates(KEYS);
    const of = (id: string) => all.filter((c) => c.userId === id);
    expect(of(plain)).toMatchObject([{ seenId: null, push: null }]);
    expect(of(chose)).toMatchObject([{ seenId: "pictures", push: "off" }]);
    expect(of(noDevice)).toEqual([]);
    expect(of(banned)).toEqual([]);
    expect(of(banOver)).toHaveLength(1);

    expect((await data.announcement.candidates(KEYS, plain)).map((c) => c.userId)).toEqual([plain]);
  });

  test("is a draft until it's published, once", async () => {
    const admin = await mkUser();
    const words = { changeId: uid("change"), name: "pictures", text: "Swap your face." };
    const row = async () => (await data.announcement.list()).find((a) => a.changeId === words.changeId);

    expect(await data.announcement.saveDraft(words)).toBe(true);
    expect(await data.announcement.saveDraft({ ...words, name: "photos" })).toBe(true);
    expect(await row()).toMatchObject({ name: "photos", publishedAt: null });
    expect((await data.announcement.latest())?.changeId).not.toBe(words.changeId);

    expect(await data.announcement.publish(words, { by: admin, recipients: 3 })).toBe(true);
    expect(await row()).toMatchObject({ name: "pictures", recipients: 3, publishedBy: admin });
    expect(await data.announcement.latest()).toEqual({ changeId: words.changeId, name: "pictures" });

    expect(await data.announcement.publish(words, { by: admin, recipients: 3 })).toBe(false);
    expect(await data.announcement.saveDraft({ ...words, name: "too late" })).toBe(false);
    expect(await row()).toMatchObject({ name: "pictures" });

    await data.announcement.unpublish(words.changeId);
    expect(await row()).toMatchObject({ publishedAt: null, recipients: null });
  });
});
