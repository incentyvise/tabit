import { expect, test } from "vitest";
import { centredCrop, cropSide, MAX_ZOOM, moveCrop } from "./crop";

const photo = { width: 1000, height: 600 };
const middle = { x: 0, y: 0 };
const start = centredCrop(photo);

test("starts with the biggest square in the middle", () => {
  expect(start).toEqual({ x: 500, y: 300, zoom: 1 });
  expect(cropSide(photo, 1)).toBe(600);
});

test("dragging the photo right shows more of its left side", () => {
  expect(moveCrop(photo, start, middle, { x: 0.1, y: 0 })).toEqual({ x: 440, y: 300, zoom: 1 });
});

test("the square never leaves the photo", () => {
  expect(moveCrop(photo, start, middle, { x: 5, y: 5 })).toEqual({ x: 300, y: 300, zoom: 1 });
  expect(moveCrop(photo, start, middle, { x: -5, y: -5 })).toEqual({ x: 700, y: 300, zoom: 1 });
  // Zooming out next to an edge moves it back in.
  const corner = { x: 150, y: 150, zoom: 2 };
  expect(moveCrop(photo, corner, middle, middle, 1)).toEqual({ x: 300, y: 300, zoom: 1 });
});

test("pinching keeps what is under the fingers in place", () => {
  const at = { x: 0.25, y: -0.25 };
  const next = moveCrop(photo, start, at, at, 2);
  const under = (c: typeof start) => c.x + at.x * cropSide(photo, c.zoom);
  expect(under(next)).toBe(under(start));
});

test("zoom has limits", () => {
  expect(moveCrop(photo, start, middle, middle, 0.2).zoom).toBe(1);
  expect(moveCrop(photo, start, middle, middle, 99).zoom).toBe(MAX_ZOOM);
});
