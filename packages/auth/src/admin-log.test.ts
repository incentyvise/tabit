import { describe, expect, it } from "vitest";
import { describeAdminCall } from "./admin-log.js";

describe("describeAdminCall", () => {
  it("ignores endpoints that only read", () => {
    expect(describeAdminCall("/admin/list-users", {})).toBeNull();
    expect(describeAdminCall("/sign-in/email-otp", { email: "a@example.com" })).toBeNull();
  });

  it("keeps why and for how long someone was banned", () => {
    expect(describeAdminCall("/admin/ban-user", { userId: "u1", banReason: " Spam ", banExpiresIn: 604_800 })).toEqual({
      action: "ban",
      targetId: "u1",
      details: { reason: "Spam", days: 7 },
    });
  });

  it("reads the reason for opening an account from the header", () => {
    const reason = "They asked, “balance” is off";
    expect(describeAdminCall("/admin/impersonate-user", { userId: "u1" }, encodeURIComponent(reason))?.details).toEqual({
      reason,
    });
    expect(describeAdminCall("/admin/impersonate-user", { userId: "u1" }, "100% sure")?.details).toEqual({
      reason: "100% sure",
    });
  });

  it("never copies other fields, like a new password", () => {
    const call = describeAdminCall("/admin/set-user-password", { userId: "u1", newPassword: "hunter2" });
    expect(call).toEqual({ action: "set_password", targetId: "u1", details: null });
  });
});
