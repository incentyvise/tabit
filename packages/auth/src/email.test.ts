import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
  sequenzySend: vi.fn(),
  log: vi.fn(),
}));

vi.mock("nodemailer", () => ({ createTransport: mocks.createTransport }));
vi.mock("sequenzy", () => ({
  SequenzyClient: class {
    transactional = { send: mocks.sequenzySend };
  },
}));
vi.mock("otel", () => ({ log: mocks.log }));

import { codeEmail, createCodeSender, createEmailSender } from "./email.js";

const request = { email: "alex@example.com", otp: "123456", type: "sign-in" };
const email = {
  to: "alex@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi",
};
let print: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
  mocks.sendMail.mockResolvedValue(undefined);
  for (const name of [
    "SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_REQUIRE_TLS", "SMTP_USER", "SMTP_PASSWORD",
    "EMAIL_FROM", "SEQUENZY_API_KEY", "APP_NAME", "NODE_ENV",
  ]) vi.stubEnv(name, "");
  print = vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("createEmailSender", () => {
  it("prefers SMTP over Sequenzy", async () => {
    vi.stubEnv("SMTP_HOST", "smtp.example.com");
    vi.stubEnv("SMTP_USER", "user");
    vi.stubEnv("SMTP_PASSWORD", "pass");
    vi.stubEnv("EMAIL_FROM", "Tab <tab@example.com>");
    vi.stubEnv("SEQUENZY_API_KEY", "key");
    await createEmailSender()!(email);
    expect(mocks.createTransport).toHaveBeenCalledWith({
      host: "smtp.example.com",
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: "user", pass: "pass" },
    });
    expect(mocks.sendMail).toHaveBeenCalledWith({
      from: "Tab <tab@example.com>", to: email.to, subject: "Hi", html: "<p>Hi</p>", text: "Hi",
    });
    expect(mocks.sequenzySend).not.toHaveBeenCalled();
  });

  it("uses TLS from the start on port 465, and no login without a user", () => {
    vi.stubEnv("SMTP_HOST", "smtp.example.com");
    vi.stubEnv("SMTP_PORT", "465");
    vi.stubEnv("EMAIL_FROM", "tab@example.com");
    createEmailSender();
    expect(mocks.createTransport).toHaveBeenCalledWith({
      host: "smtp.example.com", port: 465, secure: true, requireTLS: false,
    });
  });

  it("allows an unencrypted login only when told to", () => {
    vi.stubEnv("SMTP_HOST", "relay.local");
    vi.stubEnv("SMTP_USER", "user");
    vi.stubEnv("SMTP_REQUIRE_TLS", "false");
    vi.stubEnv("EMAIL_FROM", "tab@example.com");
    createEmailSender();
    expect(mocks.createTransport).toHaveBeenCalledWith(expect.objectContaining({ requireTLS: false }));
  });

  it("needs EMAIL_FROM with SMTP", () => {
    vi.stubEnv("SMTP_HOST", "smtp.example.com");
    expect(() => createEmailSender()).toThrow("EMAIL_FROM");
  });

  it("sends through Sequenzy, untracked, when only its key is set", async () => {
    vi.stubEnv("SEQUENZY_API_KEY", "key");
    await createEmailSender()!(email);
    expect(mocks.sequenzySend).toHaveBeenCalledWith(
      expect.objectContaining({
        to: email.to,
        subject: "Hi",
        body: "<p>Hi</p>",
        trackingSettings: { openTracking: false, clickTracking: false },
      }),
    );
    // It would save a snapshot of the email, with the code, in Sequenzy.
    expect(mocks.sequenzySend.mock.calls[0]![0]).not.toHaveProperty("trackAs");
  });

  it("returns null without a provider", () => {
    expect(createEmailSender()).toBeNull();
  });
});

describe("createCodeSender", () => {
  it("prints the code without a provider, and never sends it to otel", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await createCodeSender(null)(request);
    expect(print).toHaveBeenCalledWith("[auth] sign-in code for *@example.com: 123456");
    expect(mocks.log).not.toHaveBeenCalled();
  });

  it("keeps the code and address out of every log when sending fails in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await createCodeSender(async () => {
      throw new Error("550 5.1.1 <alex@example.com> User unknown: Sign in to Tab: 123456");
    })(request);
    expect(mocks.log.mock.calls[0]![2].error).toBe(
      "550 5.1.1 <[email]> User unknown: Sign in to Tab: [code]",
    );
    expect(print).not.toHaveBeenCalled();
    expect(mocks.log).toHaveBeenCalledOnce();
    expect(JSON.stringify(mocks.log.mock.calls)).not.toMatch(/123456|alex/);
  });

  it("prints the code when sending fails in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    await createCodeSender(async () => { throw new Error("refused"); })(request);
    expect(print).toHaveBeenCalledOnce();
  });

  it("names the app from APP_NAME", async () => {
    vi.stubEnv("APP_NAME", "House Tab");
    const send = vi.fn().mockResolvedValue(undefined);
    await createCodeSender(send)(request);
    expect(send).toHaveBeenCalledWith(await codeEmail(request, "House Tab"));
    expect(send.mock.calls[0]![0].subject).toBe("Sign in to House Tab: 123456");
  });

  it.each([
    ["email-verification", "Change your email for Tab: 123456"],
    ["change-email", "Verify your new email for Tab: 123456"],
  ])("sends a %s code", async (type, subject) => {
    const send = vi.fn().mockResolvedValue(undefined);
    await createCodeSender(send)({ ...request, type });
    expect(send.mock.calls[0]![0].subject).toBe(subject);
  });

  it("sends nothing for a password reset, which Tab doesn't have", async () => {
    const send = vi.fn();
    await createCodeSender(send)({ ...request, type: "forget-password" });
    expect(send).not.toHaveBeenCalled();
    expect(JSON.stringify(mocks.log.mock.calls)).not.toMatch(/123456|alex/);
  });
});
