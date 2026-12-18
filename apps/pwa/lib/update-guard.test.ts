// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test } from "vitest";
import { hasUnsavedWork, holdUpdates, trackUserInput } from "./update-guard";

let stop: () => void;
beforeEach(() => {
  stop = trackUserInput();
});
afterEach(() => {
  stop();
  document.body.innerHTML = "";
});

function type(html: string, value: string) {
  document.body.innerHTML = html;
  const field = document.querySelector<HTMLInputElement>("input, textarea")!;
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  return field;
}

test("every hold has to be released", () => {
  expect(hasUnsavedWork()).toBe(false);
  const a = holdUpdates();
  const b = holdUpdates();
  a();
  expect(hasUnsavedWork()).toBe(true);
  b();
  expect(hasUnsavedWork()).toBe(false);
});

test("typed text counts until it's cleared or its form is gone", () => {
  const field = type("<textarea></textarea>", "dinner");
  expect(hasUnsavedWork()).toBe(true);
  field.value = "";
  expect(hasUnsavedWork()).toBe(false);

  type("<input>", "dinner").remove();
  expect(hasUnsavedWork()).toBe(false);
});

test("searches and switches don't count", () => {
  type('<input type="search">', "goa");
  expect(hasUnsavedWork()).toBe(false);
  type('<input type="checkbox">', "on");
  expect(hasUnsavedWork()).toBe(false);
});

test("an open dialog counts, a closing one doesn't", () => {
  document.body.innerHTML = '<div role="dialog" data-state="open"></div>';
  expect(hasUnsavedWork()).toBe(true);
  document.body.innerHTML = '<div role="dialog" data-state="closed"></div>';
  expect(hasUnsavedWork()).toBe(false);
});

test("a file picker counts while it's open", () => {
  document.body.innerHTML = '<input type="file">';
  const input = document.querySelector("input")!;
  input.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(hasUnsavedWork()).toBe(true);
  input.dispatchEvent(new Event("cancel", { bubbles: true }));
  expect(hasUnsavedWork()).toBe(false);
});
