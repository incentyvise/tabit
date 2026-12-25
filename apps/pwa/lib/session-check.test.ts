import { describe, expect, test, vi } from "vitest";

vi.mock("@/lib/auth-client", () => ({ authClient: {} }));
vi.mock("@/lib/session-cache", () => ({ hasSignedInBefore: () => true }));

import { isSessionUnknown, sessionRetryDelay } from "./session-check";

describe("isSessionUnknown", () => {
  test("a server or network failure doesn't mean signed out", () => {
    expect(isSessionUnknown({ status: 502 })).toBe(true);
    expect(isSessionUnknown({ status: 429 })).toBe(true);
    expect(isSessionUnknown(new TypeError("Load failed"))).toBe(true);
  });

  test("an answer from the server does", () => {
    expect(isSessionUnknown(null)).toBe(false);
    expect(isSessionUnknown({ status: 401 })).toBe(false);
  });
});

test("waits longer after each failure, up to 15 seconds", () => {
  expect([1, 2, 3, 4, 5, 20].map(sessionRetryDelay)).toEqual([
    1000, 2000, 4000, 8000, 15000, 15000,
  ]);
});
