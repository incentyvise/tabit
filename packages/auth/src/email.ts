import { createTransport, type Transporter } from "nodemailer";
import { SequenzyClient } from "sequenzy";
import { log } from "otel";
import { envValue } from "shared";

export type Email = { to: string; subject: string; text: string };
type Send = (email: Email) => Promise<void>;
export type CodeRequest = { email: string; otp: string; type: string };

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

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
    return async ({ to, subject, text }) => {
      await transport.sendMail({ from, to, subject, text });
    };
  }

  const apiKey = envValue("SEQUENZY_API_KEY");
  if (apiKey) {
    const client = new SequenzyClient({ apiKey });
    return async ({ to, subject, text }) => {
      await client.transactional.send({
        to,
        subject,
        body: escapeHtml(text).replace(/\n/g, "<br>"),
        idempotencyKey: crypto.randomUUID(),
      });
    };
  }

  return null;
}

export function codeEmail({ email, otp, type }: CodeRequest, appName: string): Email {
  const expiry = "This code expires in 5 minutes.";
  if (type === "sign-in") {
    return {
      to: email,
      subject: `Sign in to ${appName}: ${otp}`,
      text: `Your sign-in code for ${appName} is: ${otp}\n\n${expiry}`,
    };
  }
  if (type === "email-verification") {
    return {
      to: email,
      subject: `Verify your email for ${appName}: ${otp}`,
      text: `Your verification code for ${appName} is: ${otp}\n\n${expiry}`,
    };
  }
  return {
    to: email,
    subject: `Reset your password for ${appName}`,
    text: `Your password reset code for ${appName} is: ${otp}\n\n${expiry}`,
  };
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
      await send(codeEmail(request, envValue("APP_NAME") ?? "Tab"));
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
