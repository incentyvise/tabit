import { expect, test } from "vitest";
import {
  afterSaveHref,
  cancelFallbackHref,
  expenseAddedMessage,
  landsWhereStarted,
} from "./expense-added";

test("one expense lands on its tab, highlighted", () => {
  expect(afterSaveHref([{ tabId: "t1", expenseId: "e1" }])).toBe("/tabs/t1?added=e1");
});

test("several expenses in one tab land there, all highlighted", () => {
  expect(
    afterSaveHref([
      { tabId: "t1", expenseId: "e1" },
      { tabId: "t1", expenseId: "e2" },
    ]),
  ).toBe("/tabs/t1?added=e1,e2");
});

test("expenses in several tabs land on the activity feed", () => {
  expect(
    afterSaveHref([
      { tabId: "t1", expenseId: "e1" },
      { tabId: "t2", expenseId: "e2" },
    ]),
  ).toBe("/activity");
});

test("without an expense id the tab opens unhighlighted", () => {
  expect(afterSaveHref([{ tabId: "t1" }])).toBe("/tabs/t1");
});

test("nothing saved goes nowhere", () => {
  expect(afterSaveHref([])).toBeNull();
});

test("Cancel falls back to the preselected tab, else the tab list", () => {
  expect(cancelFallbackHref("t1")).toBe("/tabs/t1");
  expect(cancelFallbackHref(null)).toBe("/tabs");
});

test("the toast names the expense when it can", () => {
  expect(
    expenseAddedMessage({ tabId: "t1", description: "Dinner", amount: 90, currency: "EUR" }),
  ).toBe("Dinner · €90.00 added");
  expect(expenseAddedMessage({ tabId: "t1" })).toBe("Expense added");
});

test("saving goes back to the page it started from, rather than stacking a copy", () => {
  expect(landsWhereStarted("/tabs/t1?added=e1", "/tabs/t1")).toBe(true);
  expect(landsWhereStarted("/tabs/t2?added=e1", "/tabs/t1")).toBe(false);
  expect(landsWhereStarted("/activity", "/tabs/t1")).toBe(false);
  expect(landsWhereStarted("/tabs/t1?added=e1", undefined)).toBe(false);
});
