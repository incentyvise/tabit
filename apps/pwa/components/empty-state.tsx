import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { IconBubble } from "@/components/rows";
import { cn } from "@/lib/utils";

/** Centred message with an icon and what to do next. */
export function EmptyState({
  icon,
  title,
  children,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto max-w-sm px-5 py-12 text-center", className)}>
      {icon && <IconBubble icon={icon} size={76} className="mx-auto mb-[18px]" />}
      <h2 className="text-balance font-display text-[26px] font-semibold leading-tight">
        {title}
      </h2>
      {children && <p className="mt-2 text-soft">{children}</p>}
      {action && <div className="mt-6 grid gap-2">{action}</div>}
    </div>
  );
}
