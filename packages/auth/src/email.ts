import { renderCodeEmail, type CodeEmailProps } from "emails";
import { createTransport, type Transporter } from "nodemailer";
import { SequenzyClient } from "sequenzy";
import { log } from "otel";
import { envValue } from "shared";

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
};
type Send = (email: Email) => Promise<void>;
export type CodeRequest = { email: string; otp: string; type: string };

export const CODE_EXPIRES_IN_MINUTES = 5;

function smtpTransport(host: string): Transporter {
  const port = Number(envValue("SMTP_PORT") ?? 587);
  const secureSetting = envValue("SMTP_SECURE");
  // 465 is TLS from the start; other ports upgrade with STARTTLS.
  const secure = secureSetting ? secureSetting === "true" || secureSetting === "1" : port === 465;
  const user = envValue("SMTP_USER");
  const requireTLS = !secure && Boolean(user) && envValue("SMTP_REQUIRE_TLS") !== "false";
  return createTransport({
    host,
    port,
    secure,
    // Without this, nodemailer sends the password in the clear when STARTTLS isn't offered.
    requireTLS,
    ...(user && { auth: { user, pass: process.env.SMTP_PASSWORD ?? "" } }),
  });
}

/** SMTP when `SMTP_HOST` is set, else Sequenzy, else null: codes go to the server's log. */
export function createEmailSender(): Send | null {
  const host = envValue("SMTP_HOST");
  if (host) {
    const from = envValue("EMAIL_FROM");
    if (!from) throw new Error("EMAIL_FROM is required when SMTP_HOST is set");
    const transport = smtpTransport(host);
    return async ({ to, subject, html, text }) => {
      await transport.sendMail({ from, to, subject, html, text });
    };
  }

  const apiKey = envValue("SEQUENZY_API_KEY");
  if (apiKey) {
    const client = new SequenzyClient({ apiKey });
    return async ({ to, subject, html }) => {
      await client.transactional.send({
        to,
        subject,
        body: html,
        // No `trackAs`: Sequenzy would keep a snapshot of a recent send, code included.
        trackingSettings: { openTracking: false, clickTracking: false },
        idempotencyKey: crypto.randomUUID(),
      });
    };
  }

  return null;
}

/** Better Auth's kinds of code, as Tab uses them. */
const PURPOSES: Record<string, CodeEmailProps["purpose"]> = {
  "sign-in": "sign-in",
  // Only asked for to confirm the current address before changing it.
  "email-verification": "confirm-email-change",
  "change-email": "verify-new-email",
};

/** Null for a kind of code Tab doesn't use, such as a password reset. */
export async function codeEmail(
  { email, otp, type }: CodeRequest,
  appName: string,
): Promise<Email | null> {
  const purpose = PURPOSES[type];
  if (!purpose) return null;
  const rendered = await renderCodeEmail({
    appName,
    code: otp,
    purpose,
    expiresInMinutes: CODE_EXPIRES_IN_MINUTES,
  });
  return { to: email, ...rendered };
}

function emailDomain(email: string): string {
  const at = email.lastIndexOf("@");
  return at >= 0 ? email.slice(at + 1) : "unknown";
}

/** Mail servers quote the recipient, and sometimes the subject, when they refuse an email. */
function describeSendError(err: unknown, otp: string): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.split(otp).join("[code]").replace(/[^\s<>"'(),;:]+@[^\s<>"'(),;:]+/g, "[email]");
}

/** Straight to stdout, not `otel`: a code must never reach a log service. */
function printCode({ email, otp, type }: CodeRequest): void {
  console.log(`[auth] ${type} code for *@${emailDomain(email)}: ${otp}`);
}

export function createCodeSender(send: Send | null) {
  return async (request: CodeRequest): Promise<void> => {
    if (!send) return printCode(request);
    try {
      const email = await codeEmail(request, envValue("APP_NAME") ?? "Tab");
      if (!email) {
        log("warn", "No email for this kind of code", { authType: request.type });
        return;
      }
      await send(email);
    } catch (err) {
      log("error", "Failed to send OTP email", {
        authType: request.type,
        emailDomain: emailDomain(request.email),
        error: describeSendError(err, request.otp),
      });
      if (process.env.NODE_ENV !== "production") printCode(request);
    }
  };
}

const sender = createEmailSender();

/** False when codes only go to the server's log. */
export const sendsEmail = sender !== null;

export const sendSignInCode = createCodeSender(sender);
