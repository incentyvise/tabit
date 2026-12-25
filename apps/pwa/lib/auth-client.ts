import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
import { emailOTPClient } from "better-auth/client/plugins";
import { oauthFlowClient } from "./oauth-flow";

/** Better Auth runs on the app's own origin, at /api/auth. */
export function getAuthBaseUrl(): string {
  if (typeof window !== "undefined") return window.location.origin;
  return import.meta.env.VITE_PWA_URL ?? "http://localhost:3003";
}

export const authClient = createAuthClient({
  baseURL: getAuthBaseUrl(),
  fetchOptions: {
    credentials: "include",
  },
  plugins: [
    emailOTPClient(),
    oauthFlowClient(),
    inferAdditionalFields({
      user: {
        username: { type: "string", required: false },
      },
    }),
  ],
});
