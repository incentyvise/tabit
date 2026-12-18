import { vi } from "vitest";

/** Node has its own, unusable `localStorage`, which hides jsdom's in tests. */
export function stubLocalStorage(): void {
  const { jsdom } = globalThis as unknown as { jsdom: { window: Window } };
  vi.stubGlobal("localStorage", jsdom.window.localStorage);
  localStorage.clear();
}
