import { expect, it } from "vitest";

it("saves new sessions without the IP address", async () => {
  process.env.DATABASE_URL ??= "postgresql://localhost:1/unused";
  process.env.BETTER_AUTH_SECRET ??= "test_secret_that_is_at_least_32_chars";
  const { auth } = await import("./index.js");
  const now = new Date();
  const session = {
    id: "s1",
    userId: "u1",
    token: "t",
    createdAt: now,
    updatedAt: now,
    expiresAt: now,
    ipAddress: "203.0.113.7",
    userAgent: "Test",
  };
  const result = await auth.options.databaseHooks.session.create.before(session);
  expect(result.data).toEqual({ ...session, ipAddress: null });
});
