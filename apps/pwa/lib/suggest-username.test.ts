import { usernameSchema } from "models";
import { describe, expect, test } from "vitest";
import { usernameCandidates } from "./suggest-username";

describe("usernameCandidates", () => {
  test("prefers the first name, then adds the last name", () => {
    expect(usernameCandidates("Priya Kapoor", () => 0).slice(0, 3)).toEqual([
      "priya",
      "priya_k",
      "priya_kapoor",
    ]);
  });

  test("every candidate is a valid username", () => {
    for (const name of ["Jo", "Sam Li", "José Ñandú", "प्रिया", "Maximiliana Featherstonehaugh", "   "]) {
      const candidates = usernameCandidates(name);
      expect(candidates.length).toBeGreaterThan(0);
      for (const c of candidates) expect(usernameSchema.safeParse(c).success).toBe(true);
    }
  });
});
