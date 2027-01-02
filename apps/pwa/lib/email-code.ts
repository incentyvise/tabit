import { z } from "zod";
import { OFFLINE_MESSAGE } from "@/lib/network-error";

/** How long to wait before asking for another code. */
export const RESEND_MS = 30_000;

export const emailSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
});

type AuthError = { code?: string; message?: string };

/** The auth client throws when offline; turn that into an ordinary error. */
export async function answered<T extends { data: unknown; error: unknown }>(
  request: () => Promise<T>,
): Promise<T | { data: null; error: { code?: string; message: string } }> {
  try {
    return await request();
  } catch {
    return { data: null, error: { message: OFFLINE_MESSAGE } };
  }
}

/** The code can't be tried again; only a new one will do. */
export function isCodeUsedUp(error: AuthError): boolean {
  return error.code === "OTP_EXPIRED" || error.code === "TOO_MANY_ATTEMPTS";
}

export function codeErrorMessage(error: AuthError): string {
  switch (error.code) {
    case "INVALID_OTP":
      return "That code isn’t right. Check the latest email and try again.";
    case "OTP_EXPIRED":
      return "That code has expired. Send a new one below.";
    case "TOO_MANY_ATTEMPTS":
      return "Too many wrong codes. Send a new one below.";
    default:
      return error.message ?? "Couldn’t check the code. Try again.";
  }
}
