import { expect, test } from "vitest";
import { describeDraft } from "./describe-draft";

const me = { participantId: "p1", userId: "u1", name: "You", isMe: true };
const maya = { participantId: "p2", userId: "u2", name: "Maya", isMe: false };
const edits = {
  amount: "86.40",
  currency: "EUR",
  description: "Dinner",
  date: new Date(2026, 11, 13),
  participantIds: null,
  payerId: "p2",
  split: null,
  repeat: null,
};

test("says who paid, when, and who shares it", () => {
  expect(describeDraft(edits, [me, maya], maya)).toBe(
    "86.40 EUR for Dinner, paid by Maya on 2026-12-13, split equally between me, Maya.",
  );
  const split = { splitType: "shares" as const, splits: [{ userId: "u1", weight: 1 }, { userId: "u2", weight: 2 }] };
  expect(describeDraft({ ...edits, split }, [me, maya], me)).toContain(
    "paid by me on 2026-12-13, split unequally between me 1 share, Maya 2 shares.",
  );
});
