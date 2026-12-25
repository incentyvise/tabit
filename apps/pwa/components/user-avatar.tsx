"use client";

import { useMemo } from "react";
import { faceUrl } from "design/face";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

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
  const dataUrl = useMemo(() => faceUrl(seed), [seed]);

  const sizeClasses = {
    xs: "h-5 w-5",
    sm: "h-6 w-6",
    default: "h-8 w-8",
    lg: "h-10 w-10",
    xl: "h-12 w-12",
  };

  return (
    <Avatar className={cn(sizeClasses[size], className)} style={style}>
      <AvatarImage src={dataUrl} alt="" />
      <AvatarFallback className="text-xs">?</AvatarFallback>
    </Avatar>
  );
}
