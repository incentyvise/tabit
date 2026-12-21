import { describe, expect, it } from "vitest";
import { hasScope } from "./scopes.js";

describe("hasScope", () => {
  it("accepts a scope the token carries", () => {
    expect(hasScope(["openid", "expenses:read"], "expenses:read")).toBe(true);
  });

  it("does not let one granular scope stand in for another", () => {
    expect(hasScope(["tabs:read"], "expenses:read")).toBe(false);
    expect(hasScope(["expenses:read"], "webhooks:manage")).toBe(false);
  });

  it("does not let the MCP scopes stand in for REST scopes", () => {
    for (const s of ["tabs:read", "expenses:read", "webhooks:manage"]) expect(hasScope(["tab:read", "tab:write"], s)).toBe(false);
  });

  it("is not fooled by lookalikes", () => {
    expect(hasScope(["tabs:read:extra", "tab"], "tabs:read")).toBe(false);
    expect(hasScope([], "tabs:read")).toBe(false);
  });
});
