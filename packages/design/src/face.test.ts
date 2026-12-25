import { expect, test } from "vitest";
import { faceUrl } from "./face";

test("a seed always gives the same face, and another seed a different one", () => {
  expect(faceUrl("maya")).toBe(faceUrl("maya"));
  expect(faceUrl("maya")).not.toBe(faceUrl("jonas"));
});
