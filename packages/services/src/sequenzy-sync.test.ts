import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  cutoff: vi.fn(),
  listUsers: vi.fn(),
  listEvents: vi.fn(),
  saveProfile: vi.fn(),
  saveEventsThrough: vi.fn(),
  markRemoved: vi.fn(),
}));
const mocks = vi.hoisted(() => ({ log: vi.fn(), construct: vi.fn() }));
vi.mock("data", () => ({ sequenzySync: store }));
vi.mock("otel", () => ({ log: mocks.log }));
vi.mock("sequenzy", () => ({
  SequenzyClient: class {
    constructor(options: unknown) {
      mocks.construct(options);
    }
  },
}));

import { sequenzySyncService, syncToSequenzy, toProfile } from "./sequenzy-sync.js";

const CUTOFF = "2026-12-31 10:00:00";
const alex = {
  id: "user-1",
  email: "alex@example.com",
  name: "Alex Morgan Lee",
  username: "alex",
  timezone: "Asia/Kolkata",
  defaultCurrency: "INR",
  createdAt: new Date("2026-12-01T00:00:00Z"),
  onboarding: JSON.stringify({ v: 1, intent: "trip" }),
  pushEnabled: true,
  groupTabs: 2,
  friends: 1,
  expensesAdded: 3,
  lastActiveOn: "2026-12-30",
  profileHash: null as string | null,
  sentEmail: null as string | null,
  eventsThrough: null as string | null,
};

function fakeClient() {
  return {
    create: vi.fn().mockResolvedValue({ subscriber: { created: true } }),
    // Nobody is there yet.
    update: vi.fn().mockRejectedValue(failure(404)),
    updateByExternalId: vi.fn().mockResolvedValue({}),
    importEvents: vi.fn().mockResolvedValue({ success: true }),
  };
}
let client: ReturnType<typeof fakeClient>;
const run = () => syncToSequenzy(client as never);
const failure = (statusCode: number) =>
  Object.assign(new Error("refused alex@example.com"), { statusCode });

beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  client = fakeClient();
  store.cutoff.mockResolvedValue(CUTOFF);
  store.listUsers.mockResolvedValue([alex]);
  store.listEvents.mockResolvedValue([]);
});

describe("never causing an email", () => {
  it("creates contacts outside sequences, lists and double opt-in", async () => {
    await run();
    expect(client.create).toHaveBeenCalledWith(
      expect.objectContaining({
        externalId: "user-1",
        createdAt: alex.createdAt,
        enrollInSequences: false,
        lists: [],
        optInMode: "confirmed",
        duplicateStrategy: "skip",
      }),
    );
  });

  it("only reads people and events more than an hour old", async () => {
    await run();
    expect(store.cutoff.mock.calls[0]![0]).toBeGreaterThan(1);
    expect(store.listUsers).toHaveBeenCalledWith(CUTOFF);
    expect(store.listEvents).toHaveBeenCalledWith("user-1", null, CUTOFF);
  });

  it("sends every event with the time it happened", async () => {
    const at = new Date("2026-12-02T00:00:00Z");
    store.listEvents.mockResolvedValue([{ id: "tab.created:x", name: "tab.created", at }]);
    await run();
    expect(client.importEvents).toHaveBeenCalledWith({
      events: [{ externalId: "user-1", eventId: "tab.created:x", name: "tab.created", occurredAt: at }],
    });
  });

  it("never touches the subscription of someone already there", async () => {
    client.update.mockResolvedValue({});
    expect(await run()).toMatchObject({ created: 0, updated: 1 });
    expect(client.create).not.toHaveBeenCalled();
    store.listUsers.mockResolvedValue([{ ...alex, profileHash: "old", sentEmail: alex.email }]);
    await run();
    for (const call of [client.update.mock.calls[0]![0], client.updateByExternalId.mock.calls[0]![0]]) {
      expect(call).toMatchObject({ customAttributesStrategy: "merge" });
      expect(call).not.toHaveProperty("status");
      expect(call).not.toHaveProperty("email");
      expect(call).not.toHaveProperty("tags");
    }
  });

  it("never brings back a contact deleted in Sequenzy", async () => {
    store.listUsers.mockResolvedValue([{ ...alex, profileHash: "old", sentEmail: alex.email }]);
    client.updateByExternalId.mockRejectedValue(failure(404));
    expect(await run()).toMatchObject({ removed: 1, failed: 0 });
    expect(store.markRemoved).toHaveBeenCalledWith("user-1");
    expect(client.create).not.toHaveBeenCalled();
    expect(client.importEvents).not.toHaveBeenCalled();
  });
});

describe("syncToSequenzy", () => {
  it("sends nothing when nothing changed", async () => {
    await run();
    const hash = store.saveProfile.mock.calls[0]![1];
    vi.clearAllMocks();
    store.listUsers.mockResolvedValue([{ ...alex, profileHash: hash, eventsThrough: CUTOFF }]);
    expect(await run()).toEqual({ created: 0, updated: 0, events: 0, removed: 0, failed: 0 });
    for (const call of Object.values(client)) expect(call).not.toHaveBeenCalled();
  });

  it("sends a new address only after the person changed theirs", async () => {
    await run();
    const hash = store.saveProfile.mock.calls[0]![1];
    store.listUsers.mockResolvedValue([
      { ...alex, email: "new@example.com", sentEmail: "alex@example.com", profileHash: hash },
    ]);
    expect(await run()).toMatchObject({ updated: 1 });
    expect(client.updateByExternalId).toHaveBeenCalledWith(
      expect.objectContaining({ externalId: "user-1", email: "new@example.com" }),
    );
    expect(store.saveProfile).toHaveBeenLastCalledWith("user-1", hash, "new@example.com");
  });

  it("splits events into batches of 25, and keeps its place if one is refused", async () => {
    const events = Array.from({ length: 30 }, (_, i) => ({
      id: `e${i}`, name: "tab.joined", at: new Date(i),
    }));
    store.listEvents.mockResolvedValue(events);
    await run();
    expect(client.importEvents.mock.calls.map(([r]) => r.events.length)).toEqual([25, 5]);
    expect(store.saveEventsThrough).toHaveBeenCalledWith("user-1", CUTOFF);

    store.saveEventsThrough.mockClear();
    client.importEvents.mockResolvedValue({ failed: 1, error: "no" });
    expect(await run()).toMatchObject({ failed: 1 });
    expect(store.saveEventsThrough).not.toHaveBeenCalled();
  });

  it("carries on after one person fails, without logging their address", async () => {
    store.listUsers.mockResolvedValue([alex, { ...alex, id: "user-2" }]);
    client.create.mockRejectedValueOnce(failure(400));
    expect(await run()).toMatchObject({ created: 1, failed: 1 });
    expect(JSON.stringify(mocks.log.mock.calls)).not.toContain("alex@");
  });

  it.each([401, 403, 429])("stops the run on %i", async (status) => {
    store.listUsers.mockResolvedValue([alex, { ...alex, id: "user-2" }]);
    client.update.mockRejectedValue(failure(status));
    await expect(run()).rejects.toThrow(`(${status}): refused [email]`);
    expect(client.update).toHaveBeenCalledOnce();
    expect(client.create).not.toHaveBeenCalled();
  });
});

describe("toProfile", () => {
  it("sends the profile and counts", () => {
    expect(toProfile(alex)).toEqual({
      firstName: "Alex",
      lastName: "Morgan Lee",
      timezone: "Asia/Kolkata",
      customAttributes: {
        username: "alex",
        default_currency: "INR",
        onboarding_intent: "trip",
        last_active_on: "2026-12-30",
        profile_completed: true,
        push_enabled: true,
        group_tabs: 2,
        friends: 1,
        expenses_added: 3,
      },
    });
  });

  it("leaves out what is missing or invalid", () => {
    const profile = toProfile({
      ...alex, name: null, username: null, timezone: "Mars/Base", defaultCurrency: null,
      onboarding: "{", lastActiveOn: null,
    });
    expect(profile).toMatchObject({ firstName: "", lastName: "" });
    expect(profile).not.toHaveProperty("timezone");
    expect(Object.keys(profile.customAttributes)).toEqual([
      "profile_completed", "push_enabled", "group_tabs", "friends", "expenses_added",
    ]);
  });
});

describe("turning it on", () => {
  it.each([
    ["key", ""],
    ["key", "false"],
    ["", "true"],
  ])("does nothing with key %j and SEQUENZY_SYNC_ENABLED %j", async (key, enabled) => {
    vi.stubEnv("SEQUENZY_API_KEY", key);
    vi.stubEnv("SEQUENZY_SYNC_ENABLED", enabled);
    expect(sequenzySyncService.enabled()).toBe(false);
    expect(await sequenzySyncService.run()).toBeNull();
    expect(mocks.construct).not.toHaveBeenCalled();
    expect(store.listUsers).not.toHaveBeenCalled();
  });

  it("needs the key and the setting", () => {
    vi.stubEnv("SEQUENZY_API_KEY", "key");
    vi.stubEnv("SEQUENZY_SYNC_ENABLED", "true");
    expect(sequenzySyncService.enabled()).toBe(true);
  });
});
