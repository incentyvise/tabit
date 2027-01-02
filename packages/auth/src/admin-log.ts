import { adminAction, db } from "db";
import { log } from "otel";

/** Carries why an admin opened someone's account. URI-encoded, as headers only hold ASCII. */
export const ADMIN_REASON_HEADER = "x-admin-reason";
const REASON_MAX = 500;

/** Better Auth's admin endpoints that change something, by the name they get in the admin log. */
const LOGGED: Record<string, string> = {
  "/admin/ban-user": "ban",
  "/admin/unban-user": "unban",
  "/admin/impersonate-user": "impersonate",
  "/admin/stop-impersonating": "stop_impersonating",
  "/admin/set-role": "set_role",
  "/admin/create-user": "create_user",
  "/admin/update-user": "update_user",
  "/admin/remove-user": "remove_user",
  "/admin/set-user-password": "set_password",
  "/admin/revoke-user-session": "revoke_session",
  "/admin/revoke-user-sessions": "revoke_all_sessions",
};

/** The reason in the header, or null when there is none to speak of. */
export function decodeReason(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let reason = raw;
  try {
    reason = decodeURIComponent(raw);
  } catch {
    // not encoded: keep it as it came
  }
  return reason.trim().slice(0, REASON_MAX) || null;
}

/** What to log for a call, or null when the endpoint only reads. */
export function describeAdminCall(
  path: string,
  body: unknown,
  reasonHeader?: string | null,
): { action: string; details: Record<string, unknown> | null } | null {
  const action = LOGGED[path];
  if (!action) return null;
  const b = (body ?? {}) as Record<string, unknown>;
  const details: Record<string, unknown> = {};
  const reason =
    path === "/admin/ban-user" && typeof b.banReason === "string" ? b.banReason.trim() : decodeReason(reasonHeader);
  if (reason) details.reason = reason;
  if (typeof b.banExpiresIn === "number") details.days = Math.round((b.banExpiresIn / 86_400) * 10) / 10;
  if (typeof b.role === "string") details.role = b.role;
  return {
    action,
    details: Object.keys(details).length > 0 ? details : null,
  };
}

export type AdminTarget = { id: string; email: string | null };

/**
 * Whose account a call is about. Ask before it runs: afterwards the account or
 * the session that says so can be gone.
 */
export async function findAdminTarget(path: string, body: unknown): Promise<AdminTarget | null> {
  if (!LOGGED[path]) return null;
  const { userId, sessionToken } = (body ?? {}) as Record<string, unknown>;
  try {
    let id = typeof userId === "string" ? userId : null;
    if (!id && typeof sessionToken === "string") {
      const session = await db.query.session.findFirst({
        columns: { userId: true },
        where: (s, { eq }) => eq(s.token, sessionToken),
      });
      id = session?.userId ?? null;
    }
    return id ? { id, email: await emailOf(id) } : null;
  } catch (e) {
    log("error", "Could not look up who an admin action is about", { path, error: String(e) });
    return null;
  }
}

async function emailOf(id: string): Promise<string | null> {
  const row = await db.query.user.findFirst({ columns: { email: true }, where: (u, { eq }) => eq(u.id, id) });
  return row?.email ?? null;
}

/** Never fails the call it describes: that already happened. */
export async function recordAdminCall(input: {
  adminUserId: string;
  /** Looked up when unknown. */
  adminEmail?: string;
  action: string;
  target: AdminTarget | null;
  details: Record<string, unknown> | null;
}): Promise<void> {
  try {
    await db.insert(adminAction).values({
      adminUserId: input.adminUserId,
      adminEmail: input.adminEmail ?? (await emailOf(input.adminUserId)) ?? input.adminUserId,
      action: input.action,
      targetType: input.target ? "user" : null,
      targetId: input.target?.id ?? null,
      targetLabel: input.target?.email ?? null,
      details: input.details,
    });
  } catch (e) {
    log("error", "Admin action was not logged", { action: input.action, error: String(e) });
  }
}
