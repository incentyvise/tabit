export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
/** The middle of the square in photo pixels. Zoom 1 is the biggest square that fits. */
export type Crop = Point & { zoom: number };

export const MAX_ZOOM = 4;

/** Side of the square in photo pixels. */
export const cropSide = (photo: Size, zoom: number) =>
  Math.min(photo.width, photo.height) / zoom;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export const centredCrop = (photo: Size): Crop => ({
  x: photo.width / 2,
  y: photo.height / 2,
  zoom: 1,
});

/**
 * Drags and zooms so what was under `from` ends up under `to`, without leaving the
 * photo. Points are measured from the middle of the square, as parts of its side.
 */
export function moveCrop(photo: Size, crop: Crop, from: Point, to: Point, zoom = crop.zoom): Crop {
  const next = clamp(zoom, 1, MAX_ZOOM);
  const before = cropSide(photo, crop.zoom);
  const after = cropSide(photo, next);
  return {
    x: clamp(crop.x + from.x * before - to.x * after, after / 2, photo.width - after / 2),
    y: clamp(crop.y + from.y * before - to.y * after, after / 2, photo.height - after / 2),
    zoom: next,
  };
}
