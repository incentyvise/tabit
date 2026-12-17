import { describe, expect, test } from "vitest";
import { buildChecklist } from "./onboarding-checklist";

const base = { userId: "me", tabs: [], friends: [], deviceSteps: [] };
const byId = (items: ReturnType<typeof buildChecklist>) =>
  Object.fromEntries(items.map((i) => [i.id, i]));

describe("buildChecklist", () => {
  test("a new account has only its profile done", () => {
    const items = buildChecklist(base);
    expect(items.filter((i) => i.done).map((i) => i.id)).toEqual(["profile"]);
    expect(byId(items).invite!.href).toBe("/friends/addFriend");
  });

  test("a tab with only yourself in it doesn't count as inviting someone", () => {
    const items = byId(
      buildChecklist({ ...base, tabs: [{ id: "t1", memberUserIds: ["me"] }] }),
    );
    expect(items.tab!.done).toBe(true);
    expect(items.invite).toMatchObject({ done: false, href: "/tabs/t1/members" });
    expect(items.expense!.href).toBe("/expense/new?tabId=t1");
  });

  test("a friend covers tab and invite", () => {
    const items = byId(
      buildChecklist({ ...base, friends: [{ id: "f1", expenseCount: 2 }] }),
    );
    expect([items.tab!.done, items.invite!.done, items.expense!.done]).toEqual([
      true,
      true,
      true,
    ]);
  });

  test("Splitwise movers are sent to the import once they have a tab", () => {
    const splitwise = { ...base, intent: "splitwise" as const };
    expect(byId(buildChecklist(splitwise)).expense!.href).toBe("/expense/new");
    expect(
      byId(buildChecklist({ ...splitwise, tabs: [{ id: "t1" }] })).expense!.href,
    ).toBe("/tabs/t1/manage");
  });

  test("device steps appear only while open", () => {
    const ids = buildChecklist({ ...base, deviceSteps: ["notifications"] }).map(
      (i) => i.id,
    );
    expect(ids).toContain("notifications");
    expect(ids).not.toContain("install");
  });
});
