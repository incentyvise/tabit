import { describe, expect, test } from "vitest";
import { safeQuery, safeReferrer, trackEndpoint } from "./analytics";

describe("analytics sanitising", () => {
  test("drops everything but attribution params", () => {
    expect(safeQuery("?type=tab&token=secret&sig=abc&ref=landing-hero")).toBe("?ref=landing-hero");
    expect(safeQuery("?callbackURL=%2Finvite%3Ftoken%3Dsecret")).toBe("");
  });

  test("referrer is reduced to another site's origin", () => {
    const own = "https://app.example.com";
    expect(safeReferrer("https://mail.example.org/u/0?token=x", own)).toBe("https://mail.example.org/");
    expect(safeReferrer("https://app.example.com/invite?token=x", own)).toBe("");
    expect(safeReferrer("", own)).toBe("");
  });

  test("endpoint comes from the script URL", () => {
    expect(trackEndpoint("https://app.rybbit.io/api/script.js?siteId=1")).toBe(
      "https://app.rybbit.io/api/track",
    );
    expect(trackEndpoint("nope")).toBeNull();
  });
});
