// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useSpeechRecognition } from "./use-speech-recognition";

class FakeRecognition {
  static all: FakeRecognition[] = [];
  onstart?: () => void;
  onend?: () => void;
  onresult?: (e: unknown) => void;
  start = vi.fn(() => this.onstart?.());
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    FakeRecognition.all.push(this);
  }
  hear(text: string) {
    act(() => this.onresult?.({ results: [[{ transcript: text }]] }));
  }
}

const stopTrack = vi.fn();
let allow: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  FakeRecognition.all = [];
  vi.stubGlobal("SpeechRecognition", FakeRecognition);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: () =>
        new Promise((resolve) => {
          allow = () => resolve({ getTracks: () => [{ stop: stopTrack }] });
        }),
    },
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const setup = () => {
  const onResult = vi.fn();
  return { onResult, ...renderHook(() => useSpeechRecognition({ onResult })) };
};
const permit = () =>
  act(async () => {
    allow();
    await vi.advanceTimersByTimeAsync(200);
  });

test("leaving while the microphone is being asked for never starts listening", async () => {
  const { result, unmount } = setup();
  act(() => result.current.start());
  unmount();
  await permit();
  expect(FakeRecognition.all).toHaveLength(0);
  expect(stopTrack).toHaveBeenCalled();
});

test("cancelling before it starts never starts listening", async () => {
  const { result } = setup();
  act(() => result.current.start());
  act(() => result.current.cancel());
  await permit();
  expect(FakeRecognition.all).toHaveLength(0);
});

test("the last words still arrive after stopping, but not after cancelling", async () => {
  const { result, onResult } = setup();
  act(() => result.current.start());
  await permit();
  const heard = FakeRecognition.all[0]!;
  expect(result.current.isListening).toBe(true);
  act(() => result.current.stop());
  heard.hear("Dinner 40");
  expect(onResult).toHaveBeenCalledExactlyOnceWith("Dinner 40");
  act(() => result.current.cancel());
  heard.hear("Dinner 40 euros");
  expect(onResult).toHaveBeenCalledOnce();
});
