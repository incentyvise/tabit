import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { centredCrop, cropSide, MAX_ZOOM, moveCrop, type Crop, type Point } from "@/lib/crop";

const MIDDLE: Point = { x: 0, y: 0 };
/** How far an arrow key moves the photo, as part of the square. */
const KEY_STEP = 0.05;
const KEYS: Record<string, Point> = {
  ArrowLeft: { x: -KEY_STEP, y: 0 },
  ArrowRight: { x: KEY_STEP, y: 0 },
  ArrowUp: { x: 0, y: -KEY_STEP },
  ArrowDown: { x: 0, y: KEY_STEP },
};

/** Drag to move, pinch or use the slider to zoom. The circle is what others see. */
export function PhotoCropper({
  photo,
  saving,
  onSave,
}: {
  photo: HTMLImageElement;
  saving: boolean;
  onSave: (crop: Crop) => void;
}) {
  const [crop, setCrop] = useState(() => centredCrop(photo));
  const fingers = useRef(new Map<number, Point>());
  const side = cropSide(photo, crop.zoom);

  /** Where the (at most two) fingers are together, and how far apart. */
  function grip() {
    const [a, b = a] = [...fingers.current.values()];
    return {
      at: { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 },
      spread: Math.hypot(a!.x - b!.x, a!.y - b!.y),
    };
  }

  function track(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    fingers.current.set(e.pointerId, {
      x: (e.clientX - box.left) / box.width - 0.5,
      y: (e.clientY - box.top) / box.height - 0.5,
    });
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (saving || fingers.current.size >= 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    track(e);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (saving || !fingers.current.has(e.pointerId)) return;
    const from = grip();
    track(e);
    const to = grip();
    const ratio = from.spread && to.spread ? to.spread / from.spread : 1;
    setCrop((c) => moveCrop(photo, c, from.at, to.at, c.zoom * ratio));
  }

  function onKeyDown(e: KeyboardEvent) {
    const step = KEYS[e.key];
    if (!step || saving) return;
    e.preventDefault();
    setCrop((c) => moveCrop(photo, c, MIDDLE, step));
  }

  const release = (e: PointerEvent) => fingers.current.delete(e.pointerId);

  return (
    <>
      <div
        role="group"
        aria-label="Your photo. Drag it or use the arrow keys to move it."
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onKeyDown={onKeyDown}
        className="relative mx-auto mt-2 aspect-square w-full max-w-[min(360px,50vh)] cursor-grab touch-none select-none overflow-hidden rounded-3xl bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link active:cursor-grabbing"
      >
        <img
          src={photo.src}
          alt=""
          draggable={false}
          className="pointer-events-none absolute left-0 top-0 h-auto max-w-none will-change-transform"
          style={{
            width: `${(photo.width / side) * 100}%`,
            transform: `translate(${((side / 2 - crop.x) / photo.width) * 100}%, ${((side / 2 - crop.y) / photo.height) * 100}%)`,
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgb(0_0_0/0.6)]"
        />
      </div>
      <div className="mx-auto flex max-w-[360px] items-center gap-3 py-4 text-soft">
        <ZoomOut size={20} aria-hidden />
        <input
          type="range"
          aria-label="Zoom"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={crop.zoom}
          disabled={saving}
          onChange={(e) => {
            const zoom = Number(e.target.value);
            setCrop((c) => moveCrop(photo, c, MIDDLE, MIDDLE, zoom));
          }}
          className="h-11 min-w-0 flex-1 accent-primary"
        />
        <ZoomIn size={20} aria-hidden />
      </div>
      <Button size="lg" className="w-full" disabled={saving} onClick={() => onSave(crop)}>
        {saving ? "Saving…" : "Save picture"}
      </Button>
    </>
  );
}
