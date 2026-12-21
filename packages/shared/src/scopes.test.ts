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

  it("lets the older tab:read imply the read scopes, but not webhook management or writing", () => {
    for (const s of ["tabs:read", "expenses:read"]) expect(hasScope(["tab:read"], s)).toBe(true);
    expect(hasScope(["tab:read"], "webhooks:manage")).toBe(false);
    expect(hasScope(["tab:read"], "tab:write")).toBe(false);
  });

  it("is not fooled by lookalikes", () => {
    expect(hasScope(["tabs:read:extra", "tab"], "tabs:read")).toBe(false);
    expect(hasScope([], "tabs:read")).toBe(false);
  });
});
