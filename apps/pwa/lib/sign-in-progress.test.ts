import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSignIn, readSignIn, saveSignIn } from "@/lib/sign-in-progress";

describe("sign-in progress", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const save = () => saveSignIn({ email: "a@b.co", sentAt: Date.now(), page: "/login?x=1" });

  it("comes back", () => {
    save();
    expect(readSignIn()).toMatchObject({ email: "a@b.co", page: "/login?x=1" });
  });

  it("is gone once the code no longer works", () => {
    save();
    vi.advanceTimersByTime(5 * 60_000 + 1);
    expect(readSignIn()).toBeNull();
  });

  it("remembers which code an email change waits for", () => {
    saveSignIn({ email: "a@b.co", sentAt: Date.now(), page: "/me/email", step: "new" });
    expect(readSignIn()?.step).toBe("new");
  });

  it("can be cleared", () => {
    save();
    clearSignIn();
    expect(readSignIn()).toBeNull();
  });
});
