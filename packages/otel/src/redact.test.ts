import { expect, it } from "vitest";
import { safeError, safeFields } from "./redact.js";

const query = 'Failed query: insert into "expense" ("description") values ($1, $2)';
const failed = () => new Error(`${query}\nparams: Dinner\n    at Sam's,alex@example.com`);

it("keeps the query and the stack of a failed query, but not its values", () => {
  const safe = safeError(failed());
  expect(safe.message).toBe(query);
  expect(safe.stack).toContain("redact.test.ts");
  expect(`${safe.message}${safe.stack}`).not.toMatch(/Dinner|Sam's|alex@/);
});

it("leaves other errors as they are", () => {
  const err = new TypeError("params: none");
  expect(safeError(err)).toBe(err);
  expect(safeError("offline").message).toBe("offline");
});

it("cleans log fields, whether they hold the error or its text", () => {
  expect(safeFields({ text: String(failed()), err: failed(), count: 2 })).toEqual({
    text: `Error: ${query}`,
    err: `Error: ${query}`,
    count: 2,
  });
});
