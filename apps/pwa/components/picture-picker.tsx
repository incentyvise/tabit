import { useEffect, useRef, useState } from "react";
import { Camera, ImageUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PhotoCropper } from "@/components/photo-cropper";
import { RowCard, SettingRow } from "@/components/rows";
import { Sheet, useSheet } from "@/components/sheet";
import { buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { UserAvatar } from "@/components/user-avatar";
import type { Crop } from "@/lib/crop";
import { cropPhoto, openPhoto } from "@/lib/photo";
import { usePictureId, useSavePicture } from "@/lib/use-picture";
import { cn } from "@/lib/utils";

/** Your own picture; tap to change it. Saved right away, apart from the form around it. */
export function PicturePicker({
  userId,
  withLabel = false,
  className,
}: {
  userId: string;
  /** Says "Add a photo" under the picture, instead of a small camera on it. */
  withLabel?: boolean;
  className?: string;
}) {
  const hasPicture = !!usePictureId(userId);
  const label = hasPicture ? "Change photo" : "Add a photo";
  const savePicture = useSavePicture(userId);
  const menu = useSheet("picture");
  const cropper = useSheet("crop-picture");
  const inputRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [saving, setSaving] = useState(false);

  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Frees the original when another photo replaces it, or on leaving the page.
  useEffect(() => {
    if (photo) return () => URL.revokeObjectURL(photo.src);
  }, [photo]);

  // The browser remembers the open sheet over a reload, but not the photo.
  const { open: cropperOpen, close: closeCropper } = cropper;
  useEffect(() => {
    if (cropperOpen && !photo) closeCropper();
  }, [cropperOpen, photo, closeCropper]);

  async function choose(file: File) {
    try {
      const next = await openPhoto(file);
      // A big photo takes a moment; they may have left by now.
      if (!mounted.current) {
        URL.revokeObjectURL(next.src);
        return;
      }
      setPhoto(next);
      cropper.swap();
    } catch {
      toast.error("Couldn’t read this photo. Try another.");
    }
  }

  /** Null removes the picture. */
  async function save(crop: Crop | null) {
    setSaving(true);
    try {
      const error = await savePicture(crop && photo ? await cropPhoto(photo, crop) : null);
      if (error) {
        toast.error(error);
        return;
      }
      toast.success(crop ? "Picture saved" : "Picture removed");
      cropper.close();
    } catch {
      toast.error("Couldn’t save this photo. Try another.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label={label}
        disabled={saving}
        onClick={() => (hasPicture ? menu.show() : inputRef.current?.click())}
        className={cn(
          "group block rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link",
          className,
        )}
      >
        <span className="relative mx-auto block w-fit">
          <UserAvatar userId={userId} className={cn("size-[92px]", saving && "opacity-50")} />
          {!withLabel && (
            <span className="absolute -bottom-0.5 -right-0.5 grid size-8 place-items-center rounded-full bg-primary text-white ring-4 ring-background">
              {saving ? <Spinner size="sm" /> : <Camera size={16} />}
            </span>
          )}
        </span>
        {withLabel && (
          <span
            className={cn(
              buttonVariants({ variant: "quiet", size: "sm" }),
              "mt-3 group-active:scale-[0.97]",
            )}
          >
            {saving ? <Spinner size="sm" /> : <Camera />}
            {label}
          </span>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          // So choosing the same photo again counts as a change.
          e.target.value = "";
          if (file) void choose(file);
        }}
      />
      <Sheet sheet={menu} title="Your picture">
        <RowCard>
          <SettingRow
            icon={ImageUp}
            label="Choose another photo"
            chevron={false}
            onClick={() => inputRef.current?.click()}
          />
          <SettingRow
            icon={Trash2}
            label="Remove picture"
            chevron={false}
            onClick={() => {
              menu.close();
              void save(null);
            }}
          />
        </RowCard>
      </Sheet>
      {photo && (
        <Sheet sheet={cropper} title="Move and zoom">
          <PhotoCropper photo={photo} saving={saving} onSave={(crop) => void save(crop)} />
        </Sheet>
      )}
    </>
  );
}
