import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { appConfig } from "@/src/config";

/**
 * Frame for everything before the app proper: welcome, sign-in, invites and
 * onboarding. Phones get a full screen with the action pinned to the bottom;
 * wider screens get a card with a live preview beside the form.
 */
export function FlowShell({
  children,
  footer,
  aside,
  progress,
  onBack,
}: {
  children: ReactNode;
  footer?: ReactNode;
  /** Shown beside the form from `md` up. */
  aside?: ReactNode;
  /** 0 to 1. Omit for screens that aren't part of the sequence. */
  progress?: number;
  onBack?: () => void;
}) {
  return (
    <div className="h-full overflow-y-auto pl-(--safe-left) pr-(--safe-right) bg-linear-to-b from-primary/5 via-background to-background">
      <div className="flex min-h-full flex-col md:items-center md:justify-center md:p-8">
        <div className="flex min-h-0 w-full flex-1 flex-col md:min-h-[min(600px,calc(100dvh-4rem))] md:max-w-4xl md:flex-none md:flex-row md:overflow-hidden md:rounded-2xl md:border md:border-border md:bg-card md:shadow-lg">
          <aside
            aria-hidden
            className="hidden w-[42%] shrink-0 flex-col border-r border-border bg-linear-to-br from-primary/15 via-primary/5 to-transparent p-5 md:flex lg:p-8"
          >
            <Brand />
            <div className="flex flex-1 flex-col justify-center">{aside}</div>
          </aside>
          <div className="top-nav-safe flex min-w-0 flex-1 flex-col">
            <div className="flex h-14 shrink-0 items-center gap-3 px-4 md:px-8">
              {onBack ? (
                <Button
                  variant="ghost"
                  size="icon"
                  className="-ml-2 size-11"
                  onClick={onBack}
                  aria-label="Back"
                >
                  <ArrowLeft className="size-5!" />
                </Button>
              ) : (
                <div className={cn("md:hidden", progress != null && "hidden")}>
                  <Brand />
                </div>
              )}
              {progress != null && (
                <div
                  role="progressbar"
                  aria-label="Setup progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress * 100)}
                  className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/10"
                >
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-300"
                    style={{ width: `${progress * 100}%` }}
                  />
                </div>
              )}
            </div>
            <div className="flex flex-1 flex-col px-6 pb-6 pt-4 md:justify-center md:px-10">
              {children}
            </div>
            {footer && (
              // Pinned on phones, except sideways, where it would cover half the
              // form. Buttons grow and wrap with large text settings.
              <div className="space-y-2 bg-background px-6 pb-[calc(1rem+var(--safe-bottom))] pt-3 *:h-auto *:min-h-12 *:whitespace-normal *:ring-offset-background *:focus-visible:ring-2 *:focus-visible:ring-offset-2 max-md:[@media(min-height:400px)]:sticky max-md:[@media(min-height:400px)]:bottom-0 md:bg-transparent md:px-10 md:pb-8">
                {footer}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2">
      <img
        src={appConfig.icons.sm.src}
        alt={appConfig.name}
        className="size-10 rounded-lg"
      />
    </div>
  );
}

export function FlowHeading({
  title,
  children,
}: {
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="mb-6 space-y-2">
      <h1 className="text-2xl font-semibold tracking-tight text-balance wrap-anywhere">
        {title}
      </h1>
      {children && (
        <p className="text-sm leading-relaxed text-muted-foreground text-pretty wrap-anywhere">
          {children}
        </p>
      )}
    </div>
  );
}
