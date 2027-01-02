import { describe, test, expect, vi, beforeEach } from "vitest";
import { userService } from "./user.js";
import { announcement as announcementData, user as userData, preference as preferenceData } from "data";

describe("userService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("updateProfile", () => {
    test("returns error if name too long", async () => {
      const longName = "a".repeat(65);

      const result = await userService.updateProfile("user1", { name: longName });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Name must be at most 64 characters");
      }
    });

    test("returns error if invalid currency", async () => {
      const result = await userService.updateProfile("user1", {
        defaultCurrency: "INVALID",
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Invalid currency code");
      }
    });

    test("success path: update profile", async () => {
      const result = await userService.updateProfile("user1", {
        name: "New Name",
        defaultCurrency: "EUR",
      });

      expect(result.success).toBe(true);
      expect(userData.updateProfile).toHaveBeenCalledWith("user1", {
        name: "New Name",
        defaultCurrency: "EUR",
      });
    });
  });

  describe("updateProfile with a username", () => {
    test("saves nothing when another field is refused", async () => {
      vi.mocked(userData.getByUsernameForId).mockResolvedValue(null);

      const result = await userService.updateProfile("user1", { username: "newuser", name: "a".repeat(65) });

      expect(result.success).toBe(false);
      expect(userData.updateProfile).not.toHaveBeenCalled();
      expect(userData.updateUsername).not.toHaveBeenCalled();
    });

    test("saves nothing when the username is taken", async () => {
      vi.mocked(userData.getByUsernameForId).mockResolvedValue("other-user");

      const result = await userService.updateProfile("user1", { username: "takenuser", name: "Alex" });

      expect(result).toMatchObject({ success: false, error: "Username is already taken" });
      expect(userData.updateProfile).not.toHaveBeenCalled();
    });

    test("saves everything in one go", async () => {
      vi.mocked(userData.getByUsernameForId).mockResolvedValue(null);

      expect((await userService.updateProfile("user1", { username: "NewUser", name: "Alex" })).success).toBe(true);
      expect(userData.updateProfile).toHaveBeenCalledWith("user1", { username: "newuser", name: "Alex" });
    });
  });

  describe("checkUsernameAvailable", () => {
    test("returns false if username too short", async () => {
      const result = await userService.checkUsernameAvailable("user1", "ab");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(false);
      }
    });

    test("returns false if username too long", async () => {
      const result = await userService.checkUsernameAvailable("user1", "a".repeat(13));

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(false);
      }
    });

    test("returns false if invalid characters", async () => {
      const result = await userService.checkUsernameAvailable("user1", "user-name");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(false);
      }
    });

    test("returns true if available", async () => {
      vi.mocked(userData.getUsername).mockResolvedValue("current");
      vi.mocked(userData.getByUsernameForId).mockResolvedValue(null);

      const result = await userService.checkUsernameAvailable("user1", "available");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(true);
      }
    });
  });

  describe("updateUsername", () => {
    test("returns error if username empty", async () => {
      const result = await userService.updateUsername("user1", "   ");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Username is required");
      }
    });

    test("returns error if username too short", async () => {
      const result = await userService.updateUsername("user1", "ab");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Username must be at least 5 characters");
      }
    });

    test("returns error if username too long", async () => {
      const result = await userService.updateUsername("user1", "a".repeat(13));

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Username must be at most 12 characters");
      }
    });

    test("returns error if username taken", async () => {
      vi.mocked(userData.getByUsernameForId).mockResolvedValue("other-user");

      const result = await userService.updateUsername("user1", "takenuser");

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe("Username is already taken");
      }
    });

    test("success path: update username", async () => {
      vi.mocked(userData.getByUsernameForId).mockResolvedValue(null);

      const result = await userService.updateUsername("user1", "newuser");

      expect(result.success).toBe(true);
      expect(userData.updateUsername).toHaveBeenCalledWith("user1", "newuser");
    });
  });

  describe("getPreferences", () => {
    test("returns preferences", async () => {
      vi.mocked(preferenceData.getByUserId).mockResolvedValue([]);
      vi.mocked(announcementData.latest).mockResolvedValue({ changeId: "new-look", name: "a new look" });
      vi.mocked(userData.getById).mockResolvedValue({
        id: "user1",
        name: null,
        username: null,
        email: "u@test.com",
        defaultCurrency: null,
        timezone: null,
      });

      const result = await userService.getPreferences("user1");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual({
          timezone: null,
          onboarding: null,
          changelogSeen: null,
          changelogPush: true,
          announcement: { changeId: "new-look", name: "a new look" },
        });
      }
    });

    test("remembers the last change someone saw", async () => {
      await userService.updatePreferences("user1", { changelogSeen: "profile-pictures" });
      expect(preferenceData.upsert).toHaveBeenCalledWith(
        "user1",
        "changelog_seen",
        "profile-pictures",
      );

      vi.mocked(userData.getById).mockResolvedValue(null);
      vi.mocked(preferenceData.getByUserId).mockResolvedValue([
        { key: "changelog_seen", value: "profile-pictures" },
      ]);
      expect((await userService.getPreferences("user1")).data.changelogSeen).toBe(
        "profile-pictures",
      );
    });

    test("notifies about new features unless that was turned off", async () => {
      await userService.updatePreferences("user1", { changelogPush: false });
      expect(preferenceData.upsert).toHaveBeenCalledWith("user1", "changelog_push", "off");

      vi.mocked(userData.getById).mockResolvedValue(null);
      vi.mocked(preferenceData.getByUserId).mockResolvedValue([
        { key: "changelog_push", value: "off" },
      ]);
      expect((await userService.getPreferences("user1")).data.changelogPush).toBe(false);

      await userService.updatePreferences("user1", { changelogPush: true });
      expect(preferenceData.delete).toHaveBeenCalledWith("user1", "changelog_push");
    });

    test("returns stored onboarding state and ignores malformed values", async () => {
      vi.mocked(userData.getById).mockResolvedValue(null);
      vi.mocked(preferenceData.getByUserId).mockResolvedValue([
        { key: "onboarding", value: '{"v":1,"intent":"trip"}' },
      ]);
      expect((await userService.getPreferences("user1")).data.onboarding).toEqual({
        v: 1,
        intent: "trip",
      });

      for (const value of ["not json", '{"v":2}', '{"v":1,"intent":"nope"}']) {
        vi.mocked(preferenceData.getByUserId).mockResolvedValue([
          { key: "onboarding", value },
        ]);
        expect((await userService.getPreferences("user1")).data.onboarding).toBeNull();
      }
    });
  });
});
