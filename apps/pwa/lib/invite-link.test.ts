import { describe, expect, it } from "vitest";
import { invitePath, parseInviteLink } from "./invite-link";

describe("parseInviteLink", () => {
  it("reads tab and friend links", () => {
    expect(parseInviteLink("https://x.test/invite?type=tab&token=abc")).toEqual({
      kind: "tab",
      token: "abc",
    });
    expect(parseInviteLink("https://x.test/invite?user=1&qr=def")).toEqual({
      kind: "friend",
      token: "def",
    });
  });
  it("finds the link inside a message", () => {
    expect(
      parseInviteLink('Join "Goa"\nhttps://x.test/invite?type=tab&token=abc thanks'),
    ).toEqual({ kind: "tab", token: "abc" });
  });
  it("ignores punctuation after the link", () => {
    for (const end of [".", ").", "!", "”"]) {
      expect(parseInviteLink(`(https://x.test/invite?type=tab&token=abc-_${end}`)?.token).toBe("abc-_");
    }
  });
  it("rejects anything else", () => {
    expect(parseInviteLink("hello")).toBeNull();
    expect(parseInviteLink("https://x.test/tabs/1?token=abc")).toBeNull();
  });
  it("round-trips", () => {
    const target = { kind: "tab", token: "a+b/c" } as const;
    expect(parseInviteLink(`https://x.test${invitePath(target)}`)).toEqual(target);
  });
});
