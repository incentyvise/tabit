// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  clearDrafts,
  dismissUnfinishedForm,
  keepDraft,
  keepOpenDrafts,
  offerKeptDraft,
  readDraft,
  useFormDraft,
  useUnfinishedForm,
} from "./form-drafts";
import { stubLocalStorage } from "./test-storage";
import { hasUnsavedWork } from "./update-guard";

const open = (text: string, key: string | null = "k") =>
  renderHook(({ text, key }) => useFormDraft(key, { text }, text !== ""), {
    initialProps: { text, key },
    wrapper: StrictMode,
  });

beforeEach(stubLocalStorage);
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("keeps the form while it's open, for a page that dies", () => {
  const form = open("");
  expect(readDraft("k")).toBeNull();
  form.rerender({ text: "din", key: "k" });
  expect(readDraft("k")).toEqual({ text: "din" });
  expect(hasUnsavedWork()).toBe(true);
  form.rerender({ text: "", key: "k" });
  expect(readDraft("k")).toBeNull();
  expect(hasUnsavedWork()).toBe(false);
});

test("leaving the form inside the app discards it", () => {
  const form = open("dinner");
  expect(readDraft("k")).toEqual({ text: "dinner" });
  form.unmount();
  expect(readDraft("k")).toBeNull();
  expect(hasUnsavedWork()).toBe(false);
});

test("keeping a draft of a form that isn't open doesn't stick to the next one", () => {
  keepDraft("k");
  const form = renderHook(() => useFormDraft("k", { text: "dinner" }, true, { label: "Dinner", href: "/x" }));
  form.unmount();
  expect(readDraft("k")).toBeNull();
  expect(useUnfinishedForm.getState().form).toBeNull();
});

test("without a key nothing is stored, but updates still wait", () => {
  open("dinner", null);
  expect(localStorage.length).toBe(0);
  expect(hasUnsavedWork()).toBe(true);
});

test("expires after a day, survives bad data, and clears on sign-out", () => {
  vi.useFakeTimers();
  open("dinner");
  localStorage.setItem("tabit:draft:bad", "{");
  localStorage.setItem("other", "1");
  expect(readDraft("bad")).toBeNull();
  vi.advanceTimersByTime(25 * 60 * 60_000);
  expect(readDraft("k")).toBeNull();
  clearDrafts();
  expect(Object.keys(localStorage)).toEqual(["other"]);
});

test("a form left for a notification is kept and offered until it's opened again", () => {
  const resume = { label: "Dinner", href: "/expense/new" };
  const show = () =>
    renderHook(() => useFormDraft("expense:u1", { text: "dinner" }, true, resume), {
      wrapper: StrictMode,
    });
  const form = show();
  expect(useUnfinishedForm.getState().form).toBeNull();
  keepOpenDrafts();
  form.unmount();
  expect(readDraft("expense:u1")).toEqual({ text: "dinner" });
  expect(useUnfinishedForm.getState().form).toMatchObject(resume);

  // The app restarted meanwhile.
  useUnfinishedForm.setState({ form: null });
  offerKeptDraft("someone-else");
  expect(useUnfinishedForm.getState().form).toBeNull();
  offerKeptDraft("u1");
  expect(useUnfinishedForm.getState().form).toMatchObject(resume);

  dismissUnfinishedForm();
  offerKeptDraft("u1");
  expect(useUnfinishedForm.getState().form).toBeNull();
  expect(readDraft("expense:u1")).toEqual({ text: "dinner" });

  show();
  expect(useUnfinishedForm.getState().form).toBeNull();
});
