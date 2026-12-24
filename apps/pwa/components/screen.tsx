import type { ComponentProps, ReactNode } from "react";
import { ArrowLeft, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGoBack } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * A page: header on top, one scrolling body, footer at the bottom. Everything is
 * in the layout (nothing fixed), so the footer stays above the keyboard.
 */
export function Screen({
  header,
  footer,
  children,
  className,
  bodyRef,
  bodyProps,
}: {
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  /** Classes of the scrolling body. */
  className?: string;
  bodyRef?: React.Ref<HTMLDivElement>;
  bodyProps?: ComponentProps<"div">;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {header}
      <div
        ref={bodyRef}
        data-scroll-restoration-id="app-main"
        {...bodyProps}
        className={cn(
          "app-scroll-hide relative min-h-0 flex-1 overflow-y-auto overscroll-y-contain",
          className,
        )}
      >
        {children}
      </div>
      {footer}
    </div>
  );
}

/** Room for reading and forms; lists that run edge to edge leave it out. */
export const SCREEN_PADDING = "px-4 pb-6";

type IconButtonProps = Omit<ComponentProps<typeof Button>, "size"> & {
  label: string;
};

export function IconButton({ label, className, ...props }: IconButtonProps) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      className={cn("text-foreground [&_svg]:size-[22px]", className)}
      {...props}
    />
  );
}

/** Goes back, or to `href` when the app was opened on this page. */
export function BackButton({
  href,
  close = false,
}: {
  href: string;
  close?: boolean;
}) {
  const goBack = useGoBack();
  return (
    <IconButton label={close ? "Close" : "Back"} onClick={() => goBack(href)}>
      {close ? <X /> : <ArrowLeft />}
    </IconButton>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  left,
  icon,
  right,
  children,
  className,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  /** Usually a BackButton. */
  left?: ReactNode;
  icon?: ReactNode;
  right?: ReactNode;
  /** Replaces title and subtitle. */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "flex min-h-[54px] shrink-0 items-center gap-1 px-1.5",
        !left && "pl-5",
        className,
      )}
    >
      {left}
      {icon && <span className="mr-2 shrink-0">{icon}</span>}
      {children ?? (
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold leading-snug">{title}</h1>
          {subtitle && (
            <p className="truncate text-sm leading-snug text-muted-foreground">
              {subtitle}
            </p>
          )}
        </div>
      )}
      {right}
    </header>
  );
}

/** Main buttons of a page. Sits on the page colour, above keyboard and home bar. */
export function ScreenFooter({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <footer
      className={cn(
        "grid shrink-0 gap-2 px-4 pb-[max(0.75rem,calc(var(--safe-bottom)-0.25rem))] pt-2.5",
        className,
      )}
    >
      {children}
    </footer>
  );
}

export function SectionTitle({
  children,
  right,
  className,
}: {
  children: ReactNode;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-3 px-1 pb-1.5 pt-[18px] text-[15px] font-semibold text-soft",
        className,
      )}
    >
      <h2>{children}</h2>
      {right}
    </div>
  );
}
