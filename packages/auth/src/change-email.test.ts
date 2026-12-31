import { beforeEach, describe, expect, it, vi } from "vitest";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";

const { codes } = vi.hoisted(() => ({ codes: [] as { email: string; otp: string; type: string }[] }));
vi.mock("./email.js", () => ({
  CODE_EXPIRES_IN_MINUTES: 5,
  sendsEmail: true,
  sendSignInCode: async (request: (typeof codes)[number]) => void codes.push(request),
}));

const lastCode = () => codes[codes.length - 1]!;

const OLD = "old@example.com";
const NEW = "new@example.com";

/** Tab's own settings for email codes, on a database in memory. */
async function start() {
  process.env.DATABASE_URL ??= "postgresql://localhost:1/unused";
  process.env.BETTER_AUTH_SECRET ??= "test_secret_that_is_at_least_32_chars";
  const { auth } = await import("./index.js");
  const db: Record<string, Record<string, unknown>[]> = {
    user: [], session: [], account: [], verification: [],
  };
  const { api } = betterAuth({
    ...auth.options,
    database: memoryAdapter(db),
    databaseHooks: {},
    plugins: auth.options.plugins.filter((plugin) => plugin.id === "email-otp"),
  }) as unknown as typeof auth;

  const signIn = async (email: string) => {
    await api.sendVerificationOTP({ body: { email, type: "sign-in" } });
    const { headers } = await api.signInEmailOTP({
      body: { email, otp: lastCode().otp },
      returnHeaders: true,
    });
    return new Headers({ cookie: headers.get("set-cookie")!.split(";")[0]! });
  };
  const confirmCurrent = async () => {
    await api.sendVerificationOTP({ body: { email: OLD, type: "email-verification" } });
    return lastCode().otp;
  };
  return { api, db, signIn, confirmCurrent };
}

beforeEach(() => void codes.splice(0));

describe("changing an email", () => {
  it("takes a code from the current address, then one from the new", async () => {
    const { api, db, signIn, confirmCurrent } = await start();
    const headers = await signIn(OLD);
    const otp = await confirmCurrent();
    expect(lastCode()).toMatchObject({ email: OLD, type: "email-verification" });

    await api.requestEmailChangeEmailOTP({ headers, body: { newEmail: NEW, otp } });
    expect(lastCode()).toMatchObject({ email: NEW, type: "change-email" });
    expect(db.user![0]!.email).toBe(OLD);

    await api.changeEmailEmailOTP({ headers, body: { newEmail: NEW, otp: lastCode().otp } });
    expect(db.user).toHaveLength(1);
    expect(db.user![0]).toMatchObject({ email: NEW, emailVerified: true });
    expect((await api.getSession({ headers }))?.user.email).toBe(NEW);
  });

  it("sends nothing to the new address without the code from the current one", async () => {
    const { api, signIn } = await start();
    const headers = await signIn(OLD);
    codes.splice(0);
    await expect(
      api.requestEmailChangeEmailOTP({ headers, body: { newEmail: NEW } }),
    ).rejects.toThrow("OTP is required");
    await expect(
      api.requestEmailChangeEmailOTP({ headers, body: { newEmail: NEW, otp: "000000" } }),
    ).rejects.toThrow();
    expect(codes).toEqual([]);
  });

  it("doesn't say or send anything when the new address has an account", async () => {
    const { api, signIn, confirmCurrent } = await start();
    await signIn(NEW);
    const headers = await signIn(OLD);
    const otp = await confirmCurrent();
    codes.splice(0);
    expect(
      await api.requestEmailChangeEmailOTP({ headers, body: { newEmail: NEW, otp } }),
    ).toEqual({ success: true });
    expect(codes).toEqual([]);
  });
});
