import { cropSide, type Crop } from "@/lib/crop";

/** The biggest face in the app is 104 px, so 312 on a 3x screen. This leaves room to spare. */
const MAX_SIDE = 512;
const QUALITY = 0.9;

/** A photo ready to show and draw. Call `URL.revokeObjectURL(photo.src)` when done with it. */
export async function openPhoto(file: Blob): Promise<HTMLImageElement> {
  // An <img> turns the photo the right way up, and reads HEIC on an iPhone.
  const photo = new Image();
  photo.src = URL.createObjectURL(file);
  try {
    await photo.decode();
    if (!photo.width || !photo.height) throw new Error("Empty photo");
    return photo;
  } catch (error) {
    URL.revokeObjectURL(photo.src);
    throw error;
  }
}

/**
 * The chosen square as a JPEG. Drawing it again also drops what the camera stored in
 * the file, such as where it was taken.
 */
export async function cropPhoto(photo: HTMLImageElement, crop: Crop): Promise<Blob> {
  const side = cropSide(photo, crop.zoom);
  // A smaller square keeps its size: enlarging it only blurs it.
  const size = Math.max(1, Math.round(Math.min(side, MAX_SIDE)));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  // JPEG has no transparency; without this it turns black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, size, size);
  context.imageSmoothingQuality = "high";
  context.drawImage(photo, crop.x - side / 2, crop.y - side / 2, side, side, 0, 0, size, size);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", QUALITY),
  );
  if (!blob) throw new Error("Couldn’t make a JPEG");
  return blob;
}
