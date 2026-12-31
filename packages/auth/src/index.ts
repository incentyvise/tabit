import { betterAuth } from "better-auth";
import { createFullId, resolveTrustedOrigins, sendDiscordWebhook } from "shared";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP, admin, jwt } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import {
  db,
  user,
  session,
  account,
  verification,
  jwks,
  oauthClient,
  oauthAccessToken,
  oauthRefreshToken,
  oauthConsent,
  oauthClientAssertion,
  oauthResource,
  oauthClientResource,
} from "db";
import {
  getApiBaseUrl,
  getLegacyMcpResource,
  getMcpResource,
  getPwaUrl,
  OAUTH_SCOPES,
} from "./mcp-config.js";

export * from "./mcp-config.js";
export { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { CODE_EXPIRES_IN_MINUTES, sendSignInCode } from "./email.js";
export { sendsEmail } from "./email.js";
import {
  ADMIN_REASON_HEADER,
  decodeReason,
  describeAdminCall,
  findAdminTarget,
  recordAdminCall,
  type AdminTarget,
} from "./admin-log.js";

/** Emails allowed to hold the admin role (ADMIN_EMAILS, comma-separated). */
export function getAdminEmails(): Set<string> {
  return new Set(
    (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isAllowlistedAdmin(email: string | null | undefined): boolean {
  return !!email && getAdminEmails().has(email.toLowerCase());
}

const MCP_SCOPES = OAUTH_SCOPES;

/** Who an admin request is about, found before it runs and logged after. */
const adminTargets = new WeakMap<Request, AdminTarget>();

export const auth = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET,
  // The JWT plugin's session-token endpoint shares the access-token signing key;
  // disable it so a session JWT can never be replayed as an MCP access token.
  disabledPaths: ["/token"],
  session: {
    expiresIn: 60 * 60 * 24 * 365,
  },
  user: {
    additionalFields: {
      username: {
        type: "string",
        required: false,
        defaultValue: null,
        input: true,
      },
      defaultCurrency: {
        type: "string",
        required: false,
        defaultValue: null,
        input: true,
      },
    },
  },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user,
      session,
      account,
      verification,
      jwks,
      oauthClient,
      oauthAccessToken,
      oauthRefreshToken,
      oauthConsent,
      oauthClientAssertion,
      oauthResource,
      oauthClientResource,
    },
  }),
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          const content = [`New user: ${user.email}`].join("\n");
          sendDiscordWebhook(content);
        },
      },
    },
    session: {
      create: {
        // Tab doesn't keep IP addresses. Better Auth still reads them from the request to
        // limit sign-in attempts, in memory only, so `disableIpTracking` would be too much.
        before: async (session) => ({ data: { ...session, ipAddress: null } }),
      },
    },
  },
  advanced: {
    database: {
      generateId: () => createFullId(),
    },
    ...(process.env.BETTER_AUTH_COOKIE_DOMAIN && {
      crossSubDomainCookies: {
        enabled: true,
        domain: process.env.BETTER_AUTH_COOKIE_DOMAIN,
      },
    }),
  },
  hooks: {
    // Better Auth admin endpoints (ban, impersonate, revoke) require an allowlisted admin,
    // not just role=admin on the user row.
    before: createAuthMiddleware(async (ctx) => {
      if (!ctx.path.startsWith("/admin/")) return;
      if (ctx.path === "/admin/stop-impersonating") {
        // Logged here: afterwards the impersonated session is gone.
        const current = await getSessionFromCtx(ctx);
        const adminId = (current?.session as { impersonatedBy?: string | null } | undefined)?.impersonatedBy;
        if (current && adminId) {
          await recordAdminCall({
            adminUserId: adminId,
            action: "stop_impersonating",
            target: { id: current.user.id, email: current.user.email },
            details: null,
          });
        }
        return;
      }
      const session = await getSessionFromCtx(ctx);
      const sessionWithImpersonation = session?.session as
        | { impersonatedBy?: string | null }
        | undefined;
      if (
        !session ||
        sessionWithImpersonation?.impersonatedBy ||
        !isAllowlistedAdmin(session.user.email)
      ) {
        throw new APIError("FORBIDDEN", { message: "Admin access required" });
      }
      if (ctx.path === "/admin/impersonate-user" && !decodeReason(ctx.headers?.get(ADMIN_REASON_HEADER))) {
        throw new APIError("BAD_REQUEST", { message: "Say why you are opening this account" });
      }
      const target = ctx.request && (await findAdminTarget(ctx.path, ctx.body));
      if (ctx.request && target) adminTargets.set(ctx.request, target);
    }),
    // Keeps a record of what admins do through these endpoints. Calls from our own
    // server code have no request; those callers write their own entry.
    after: createAuthMiddleware(async (ctx) => {
      if (!ctx.path.startsWith("/admin/") || ctx.path === "/admin/stop-impersonating" || !ctx.request) return;
      const call = describeAdminCall(ctx.path, ctx.body, ctx.headers?.get(ADMIN_REASON_HEADER));
      if (!call || isAPIError(ctx.context.returned)) return;
      const session = await getSessionFromCtx(ctx);
      if (!session) return;
      // A new account has no target until it is made.
      const created = (ctx.context.returned as { user?: AdminTarget } | undefined)?.user;
      const target =
        adminTargets.get(ctx.request) ??
        (ctx.path === "/admin/create-user" && created ? { id: created.id, email: created.email } : null);
      await recordAdminCall({ adminUserId: session.user.id, adminEmail: session.user.email, ...call, target });
    }),
  },
  emailAndPassword: {
    enabled: false,
  },
  plugins: [
    admin({
      defaultRole: "user",
      adminRoles: ["admin"],
      impersonationSessionDuration: 60 * 60,
    }),
    emailOTP({
      sendVerificationOTP: sendSignInCode,
      expiresIn: 60 * CODE_EXPIRES_IN_MINUTES,
      // The email is the only way to sign in, so a borrowed phone or stolen session
      // must not be enough to change it: the current address confirms first.
      changeEmail: { enabled: true, verifyCurrentEmail: true },
    }),
    // OAuth 2.1 authorization server for MCP clients (Claude, ChatGPT, Cursor…).
    // Login and consent screens live in the PWA; the session cookie is shared
    // via crossSubDomainCookies so /oauth2/authorize sees the PWA session.
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      resource: getMcpResource(),
      // Keeps tokens for the old endpoint (https://api.tabit.in/mcp) refreshable,
      // and lets clients that connect to it during the transition get tokens for it.
      ...(getLegacyMcpResource() && {
        resources: [getLegacyMcpResource()!],
        clientRegistrationDefaultResources: [getLegacyMcpResource()!],
      }),
      loginPage: `${getPwaUrl()}/login`,
      consentPage: `${getPwaUrl()}/oauth/consent`,
      scopes: MCP_SCOPES,
      // Clients that predate CIMD (most MCP clients today) register via DCR.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationDefaultApplicationType: "infer",
      clientRegistrationDefaultScopes: MCP_SCOPES,
      allowPublicClientPrelogin: true,
      // Public clients have no secret; don't let a stolen refresh token be
      // replayed inside a grace window.
      refreshTokenReuseInterval: 0,
    }),
    cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
  ],
  baseURL: getApiBaseUrl(),
  trustedOrigins: resolveTrustedOrigins(),
});
