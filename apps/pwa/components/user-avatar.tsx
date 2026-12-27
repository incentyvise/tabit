"use client";

import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { faceUrl } from "design/face";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { queryKeys } from "@/lib/queries";
import { pictureUrl, usePictureId } from "@/lib/use-picture";
import { cn } from "@/lib/utils";

/** Someone's profile picture, or the face drawn from their id when they have none. */
export function UserAvatar({
  userId,
  className,
  style,
  size = "default",
}: {
  userId: string | null;
  className?: string;
  /** Exact size, instead of `size`. */
  style?: React.CSSProperties;
  size?: "xs" | "sm" | "default" | "lg" | "xl";
}) {
  const seed = userId && userId.length > 0 ? userId : "unknown";
  const face = useMemo(() => faceUrl(seed), [seed]);
  const pictureId = usePictureId(userId);

  const sizeClasses = {
    xs: "h-5 w-5",
    sm: "h-6 w-6",
    default: "h-8 w-8",
    lg: "h-10 w-10",
    xl: "h-12 w-12",
  };

  return (
    <Avatar className={cn(sizeClasses[size], className)} style={style}>
      {pictureId && userId ? (
        <Picture key={pictureId} pictureId={pictureId} userId={userId} />
      ) : (
        <AvatarImage src={face} alt="" />
      )}
      {/* Only when the picture is slow or can't be loaded, such as offline. */}
      <AvatarFallback delayMs={400}>
        <img src={face} alt="" className="size-full" />
      </AvatarFallback>
    </Avatar>
  );
}

const MAX_RETRY_MS = 60_000;

/** Tries again after a failure: when back online, and now and then until it works. */
function Picture({ pictureId, userId }: { pictureId: string; userId: string }) {
  const queryClient = useQueryClient();
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!failed) return;
    // Usually replaced since the id was saved here: ask for the new one.
    if (attempt === 0) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.picture(userId) });
    }
    const retry = () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    };
    const timer = window.setTimeout(retry, Math.min(2_000 * 2 ** attempt, MAX_RETRY_MS));
    window.addEventListener("online", retry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", retry);
    };
  }, [failed, attempt, queryClient, userId]);

  return (
    <AvatarImage
      key={attempt}
      src={pictureUrl(pictureId)}
      alt=""
      className="object-cover"
      onLoadingStatusChange={(status) => {
        if (status === "error") setFailed(true);
      }}
    />
  );
}
