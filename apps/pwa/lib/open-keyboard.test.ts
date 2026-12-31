// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cancelKeyboard, openKeyboard, startsWithTyping, takeOverFocus } from "./open-keyboard";

function field(hidden = false): HTMLInputElement {
  const input = document.createElement("input");
  // jsdom focuses fields in hidden parents, browsers don't.
  if (hidden) input.focus = () => undefined;
  document.body.append(input);
  return input;
}

const stored = new Map<string, string>();
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("localStorage", { getItem: (key: string) => stored.get(key) ?? null });
});
afterEach(() => {
  cancelKeyboard();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  stored.clear();
  document.body.innerHTML = "";
});

describe("openKeyboard", () => {
  test("holds the focus until the real field takes it", () => {
    openKeyboard();
    expect(document.activeElement?.tagName).toBe("INPUT");
    const real = field();
    takeOverFocus(real);
    expect(document.activeElement).toBe(real);
    expect(document.querySelectorAll("input")).toHaveLength(1);
  });

  test("a hidden field leaves it for the next one", () => {
    openKeyboard();
    takeOverFocus(field(true));
    const real = field();
    takeOverFocus(real);
    expect(document.activeElement).toBe(real);
  });

  test("a page opened without a tap doesn't take the focus", () => {
    takeOverFocus(field());
    expect(document.activeElement).toBe(document.body);
  });

  test("a field that focuses itself ends it", () => {
    openKeyboard();
    const real = field();
    real.focus();
    takeOverFocus(field());
    expect(document.activeElement).toBe(real);
  });

  test("gives up when no field shows", () => {
    openKeyboard();
    openKeyboard();
    expect(document.querySelectorAll("input")).toHaveLength(1);
    vi.advanceTimersByTime(3000);
    expect(document.querySelectorAll("input")).toHaveLength(0);
  });
});

describe("startsWithTyping", () => {
  test.each([
    "/search",
    "/login?callbackURL=%2Ftabs",
    "/signup",
    "/me/profile",
    "/me/email",
    "/tabs/new",
    "/tabs/new?mode=friend",
    "/friends/addFriend",
    "/tabs/abc/search",
    "/tabs/abc/members?add=1",
    "/expense/new",
    "/expense/new?tabId=abc&mode=write",
  ])("%s", (href) => expect(startsWithTyping(href)).toBe(true));

  test.each([
    "/tabs",
    "/tabs/abc",
    "/tabs/abc/members",
    "/tabs/new?mode=link",
    "/friends/addFriend?share=1",
    "/expense/new?tabId=abc&mode=form",
    "/me",
  ])("not %s", (href) => expect(startsWithTyping(href)).toBe(false));

  test("adding an expense follows how it was done last", () => {
    stored.set("add_expense_preference", "manual");
    expect(startsWithTyping("/expense/new")).toBe(false);
    expect(startsWithTyping("/expense/new?mode=write")).toBe(true);
  });
});
