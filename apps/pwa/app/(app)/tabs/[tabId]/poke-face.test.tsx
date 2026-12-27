// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ poke: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ api: { friends: { pokePerson: mocks.poke } } }));
vi.mock("@/components/face", () => ({ Face: () => null }));

const { usePoke } = await import("./poke-face");

beforeEach(() => {
  vi.useFakeTimers();
  mocks.poke.mockReset().mockResolvedValue({ success: true });
});
afterEach(() => vi.useRealTimers());

test("quick pokes are counted at once and sent together after a pause", () => {
  const { result } = renderHook(() => usePoke("u1"));
  act(() => {
    for (let i = 0; i < 7; i++) result.current.poke();
  });
  expect(result.current.count).toBe(7);
  expect(mocks.poke).not.toHaveBeenCalled();

  act(() => void vi.advanceTimersByTime(1000));
  expect(mocks.poke).toHaveBeenCalledExactlyOnceWith("u1", 7);
  expect(result.current.count).toBe(0);

  act(() => result.current.poke());
  act(() => void vi.advanceTimersByTime(1000));
  expect(mocks.poke).toHaveBeenLastCalledWith("u1", 1);
});

test("leaving right after a poke still sends it once", () => {
  const { result, unmount } = renderHook(() => usePoke("u1"));
  act(() => result.current.poke());
  unmount();
  vi.advanceTimersByTime(1000);
  expect(mocks.poke).toHaveBeenCalledExactlyOnceWith("u1", 1);
});
