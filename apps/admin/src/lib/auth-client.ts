import { createAuthClient } from "better-auth/react";
import { adminClient, emailOTPClient } from "better-auth/client/plugins";
import { toast } from "sonner";

export const authClient = createAuthClient({
  baseURL: window.location.origin,
  fetchOptions: {
    credentials: "include",
  },
  plugins: [emailOTPClient(), adminClient()],
});

/** Better Auth client calls return { error } instead of throwing. */
export async function authCall(promise: Promise<{ error: { message?: string } | null }>, success: string) {
  const { error } = await promise;
  if (error) throw new Error(error.message ?? "Request failed");
  toast.success(success);
}
