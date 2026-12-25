import type { ReactNode } from "react";
import { Wordmark } from "@/components/wordmark";
import { ArrowLeft } from "lucide-react";
import { IconButton, ScreenFooter } from "@/components/screen";
import { cn } from "@/lib/utils";

/**
 * Frame for sign-in, invites and onboarding. On phones the buttons stay at the
 * bottom, above the keyboard; on wider screens they follow the text.
 */
export function FlowShell({
  title,
  intro,
  children,
  footer,
  progress,
  onBack,
  center = false,
}: {
  title: ReactNode;
  intro?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /** 0 to 1. Omit for screens that aren't part of the sequence. */
  progress?: number;
  onBack?: () => void;
  center?: boolean;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col md:justify-center">
      <header className="flex min-h-[54px] shrink-0 items-center gap-1 px-1.5">
        <span className="size-[46px] shrink-0">
          {onBack && (
            <IconButton label="Back" onClick={onBack}>
              <ArrowLeft />
            </IconButton>
          )}
        </span>
        {progress != null && (
          <div
            role="progressbar"
            aria-label="Setup progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            className="mx-2.5 h-[5px] flex-1 overflow-hidden rounded-full bg-border"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        )}
        <span className="size-[46px] shrink-0" />
      </header>
      <div
        className={cn(
          "app-scroll-hide flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain px-5 pb-6 md:flex-initial",
          center && "text-center",
        )}
      >
        <div className={cn(center && "my-auto")}>
          <h1 className="text-balance pt-3.5 font-display text-[33px] font-semibold leading-[1.12] wrap-anywhere">
            {title}
          </h1>
          {intro && <p className="text-pretty pt-2 text-[17px] text-soft wrap-anywhere">{intro}</p>}
          {children}
        </div>
      </div>
      {footer && <ScreenFooter className="px-5">{footer}</ScreenFooter>}
    </div>
  );
}

/** Colour and faces on top, for the first thing someone sees. */
export function FlowPoster({
  faces,
  title,
  children,
  footer,
}: {
  faces: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="app-scroll-hide flex min-h-0 flex-1 flex-col overflow-y-auto rounded-[32px] bg-primary px-6 pb-9 pt-5 text-center">
        <Wordmark className="h-7 w-auto shrink-0 self-start text-white [&_path:last-child]:fill-white" />
        <div className="my-auto pt-5">
          {faces}
          <h1 className="text-balance pt-6 font-display text-[clamp(30px,10.5vw,42px)] font-semibold leading-[1.05] wrap-anywhere">
            {title}
          </h1>
          {children && (
            <div className="mx-auto max-w-sm text-pretty pt-2.5 text-lg text-[#eceeff]">
              {children}
            </div>
          )}
        </div>
      </div>
      <ScreenFooter>{footer}</ScreenFooter>
    </div>
  );
}

/** What went wrong with the last tap, near the button that caused it. */
export function FlowError({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" className="px-1 pt-3 text-danger-text">
      {children}
    </p>
  ) : null;
}
