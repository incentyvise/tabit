import { picture as pictureData } from "data";
import { log } from "otel";
import { publishRealtime } from "queue";
import { ok, err, type Result } from "./types.js";

/** The app sends a square JPEG of at most 512 px that it resized itself, usually under 100 KB. */
const MAX_BYTES = 500_000;
const MAX_SIDE = 1024;

/** Width and height from a JPEG's frame header, or null if it isn't a JPEG. */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 2;
  while (at + 9 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1]!;
    // SOF0 to SOF15 hold the size, except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
    }
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

/** Shows the change right away in every open app. The picture is saved by now, so this never fails the request. */
async function announce(userId: string): Promise<void> {
  try {
    await publishRealtime(await pictureData.getViewerIds(userId), { type: "picture_changed", userId });
  } catch (error) {
    log("warn", "Couldn't announce a new profile picture", { userId, error: String(error) });
  }
}

export const pictureService = {
  getIds: (userIds: string[]) => pictureData.getIds(userIds),

  getData: (id: string) => pictureData.getData(id),

  set: async (userId: string, file: Blob): Promise<Result<string>> => {
    if (file.size > MAX_BYTES) return err("This picture is too large", 400);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const size = jpegSize(bytes);
    if (!size || !size.width || !size.height) return err("This picture can’t be used", 400);
    if (size.width > MAX_SIDE || size.height > MAX_SIDE) {
      return err("This picture is too large", 400);
    }
    const id = await pictureData.set(userId, bytes);
    log("info", `Profile picture updated ${userId}`, { event: "user.picture.updated", userId });
    await announce(userId);
    return ok(id);
  },

  remove: async (userId: string): Promise<Result<void>> => {
    await pictureData.remove(userId);
    log("info", `Profile picture removed ${userId}`, { event: "user.picture.removed", userId });
    await announce(userId);
    return ok(undefined);
  },
};
