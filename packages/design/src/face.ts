import { thumbs } from "@dicebear/collection";
import { createAvatar } from "@dicebear/core";

/** Someone's face as a data URL. The same seed (a user id) always gives the same face. */
export function faceUrl(seed: string): string {
  const svg = createAvatar(thumbs, {
    seed,
    backgroundType: ["gradientLinear"],
    scale: 90,
    backgroundColor: ["919bff", "133a94"],
    shapeColor: ["ffbe0b", "fb5607", "ff006e", "8338ec", "3a86ff"],
    flip: seed.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0) % 2 === 0,
  }).toString();
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
