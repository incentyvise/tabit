import { describe, expect, it } from "vitest";
import { findEnvProblems } from "./env-problems.js";

const valid = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://localhost/tabit",
  PUBLIC_URL: "https://tab.example.com",
  BETTER_AUTH_SECRET: "x".repeat(32),
};

describe("findEnvProblems", () => {
  it("accepts the three required settings", () => {
    expect(findEnvProblems(valid).errors).toEqual([]);
  });

  it("names each missing setting, counting empty as missing", () => {
    const { errors } = findEnvProblems({ NODE_ENV: "production", PUBLIC_URL: "", DATABASE_URL: " " });
    expect(errors.map((error) => error.split(" ")[0])).toEqual([
      "DATABASE_URL", "PUBLIC_URL", "BETTER_AUTH_SECRET",
    ]);
  });

  it("checks nothing outside production", () => {
    expect(findEnvProblems({ NODE_ENV: "development" })).toEqual({ errors: [], warnings: [] });
  });

  it.each(["tab.example.com", "https://example.com/tab", "ftp://example.com"])(
    "rejects %s as PUBLIC_URL",
    (PUBLIC_URL) => {
      expect(findEnvProblems({ ...valid, PUBLIC_URL }).errors).toHaveLength(1);
    },
  );

  it("rejects the example secret and warns about a short one", () => {
    const example = { ...valid, BETTER_AUTH_SECRET: "your_secret_min_32_chars_long" };
    expect(findEnvProblems(example).errors).toHaveLength(1);
    const short = findEnvProblems({ ...valid, BETTER_AUTH_SECRET: "short" });
    expect(short.errors).toEqual([]);
    expect(short.warnings.join()).toContain("shorter than 32");
  });

  it.each(["me@example.com", "http://example.com", "https://"])("rejects %s as VAPID_SUBJECT", (VAPID_SUBJECT) => {
    expect(findEnvProblems({ ...valid, VAPID_SUBJECT }).errors.join()).toContain("VAPID_SUBJECT");
  });

  it.each(["", "mailto:me@example.com", "https://example.com"])("accepts %j as VAPID_SUBJECT", (VAPID_SUBJECT) => {
    expect(findEnvProblems({ ...valid, VAPID_SUBJECT }).errors).toEqual([]);
  });

  it("needs EMAIL_FROM with SMTP, and warns without an email provider", () => {
    expect(findEnvProblems({ ...valid, SMTP_HOST: "smtp.example.com" }).errors.join()).toContain("EMAIL_FROM");
    expect(findEnvProblems(valid).warnings.join()).toContain("sign-in codes are printed");
    expect(findEnvProblems({ ...valid, SEQUENZY_API_KEY: "key" }).warnings.join()).not.toContain("sign-in codes");
  });
});
