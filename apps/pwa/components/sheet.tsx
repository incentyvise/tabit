import { useCallback, useState, type ReactNode } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { IconButton, ScreenHeader } from "@/components/screen";
import { cn } from "@/lib/utils";

/**
 * Sheets live in the browser history: opening one adds an entry with its id, so
 * going back (button, Android back, iPhone edge swipe) closes only the sheet.
 * Links and `useNavigate` replace that entry when used from inside a sheet.
 */
export type SheetControl = {
  open: boolean;
  show: () => void;
  /** Opens in place of the sheet that is open now, or like `show` when none is. */
  swap: () => void;
  close: () => void;
};

/** The browser goes back a moment later; a second close until then would leave the page. */
let closing = false;

export function useSheet(id: string): SheetControl {
  const router = useRouter();
  const open = useRouterState({
    select: (s) => s.location.state.sheets?.includes(id) ?? false,
  });

  const show = useCallback(() => {
    const { href, state } = router.latestLocation;
    const sheets = state.sheets ?? [];
    if (sheets.includes(id)) return;
    void router.navigate({
      href,
      state: (prev) => ({ ...prev, sheets: [...sheets, id] }),
      resetScroll: false,
      viewTransition: false,
    });
  }, [router, id]);

  const swap = useCallback(() => {
    void router.navigate({
      href: router.latestLocation.href,
      // Without a sheet, the entry is the page's own: closing would then leave the page.
      replace: !!router.latestLocation.state.sheets?.length,
      state: (prev) => ({ ...prev, sheets: [id] }),
      resetScroll: false,
      viewTransition: false,
    });
  }, [router, id]);

  const close = useCallback(() => {
    if (closing || !router.latestLocation.state.sheets?.includes(id)) return;
    closing = true;
    const done = () => {
      closing = false;
      unsubscribe();
      clearTimeout(timer);
    };
    const unsubscribe = router.history.subscribe(done);
    const timer = setTimeout(done, 1000);
    router.history.back();
  }, [router, id]);

  return { open, show, swap, close };
}

/** Goes up each time a sheet opens. As a `key` it gives the sheet fresh state. */
export function useOpenCount(open: boolean): number {
  const [last, setLast] = useState({ open, count: 0 });
  if (last.open !== open) setLast({ open, count: last.count + (open ? 1 : 0) });
  return last.count;
}

type SheetProps = {
  sheet: SheetControl;
  title: ReactNode;
  children: ReactNode;
  className?: string;
};

const overlayClass =
  "fixed inset-0 z-50 bg-black/70 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0";

/** Follows the visible part of the page while the keyboard is open. */
const frameClass =
  "pointer-events-none fixed inset-x-0 top-[var(--app-top,0px)] z-50 mx-auto flex h-[var(--app-height,100dvh)] max-w-xl flex-col";

/** Slides up from the bottom. For choices without typing. */
export function Sheet({ sheet, title, children, className }: SheetProps) {
  return (
    <DialogPrimitive.Root open={sheet.open} onOpenChange={(o) => !o && sheet.close()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={overlayClass} />
        <div className={cn(frameClass, "justify-end")}>
          <DialogPrimitive.Content
            aria-describedby={undefined}
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="pointer-events-auto flex max-h-[calc(100%-var(--safe-top)-1.5rem)] flex-col rounded-t-[28px] bg-sheet duration-200 focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom"
          >
            <div className="flex shrink-0 items-center gap-2 pb-1 pl-5 pr-2 pt-3">
              <DialogPrimitive.Title className="min-w-0 flex-1 font-display text-[23px] font-semibold leading-tight">
                {title}
              </DialogPrimitive.Title>
              <DialogPrimitive.Close asChild>
                <IconButton label="Close" className="text-soft">
                  <X />
                </IconButton>
              </DialogPrimitive.Close>
            </div>
            <div
              className={cn(
                "app-scroll-hide min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 pb-[max(1.25rem,var(--safe-bottom))]",
                className,
              )}
            >
              {children}
            </div>
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/**
 * Covers the whole app. For a step with typing inside a form, so the keyboard
 * never pushes a small sheet around and the form underneath keeps its values.
 */
export function PageSheet({
  sheet,
  title,
  subtitle,
  footer,
  children,
  className,
}: SheetProps & { subtitle?: ReactNode; footer?: ReactNode }) {
  return (
    <DialogPrimitive.Root open={sheet.open} onOpenChange={(o) => !o && sheet.close()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={cn(overlayClass, "bg-background")} />
        <div className={frameClass}>
          <DialogPrimitive.Content
            aria-describedby={undefined}
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="pointer-events-auto flex min-h-0 flex-1 flex-col bg-background pt-[var(--safe-top)] duration-200 focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:slide-out-to-bottom-8 data-[state=open]:slide-in-from-bottom-8"
          >
            <ScreenHeader
              left={
                <DialogPrimitive.Close asChild>
                  <IconButton label="Close">
                    <X />
                  </IconButton>
                </DialogPrimitive.Close>
              }
            >
              <div className="min-w-0 flex-1 pr-4">
                <DialogPrimitive.Title className="truncate text-lg font-semibold leading-snug">
                  {title}
                </DialogPrimitive.Title>
                {subtitle && (
                  <p className="truncate text-sm leading-snug text-muted-foreground">
                    {subtitle}
                  </p>
                )}
              </div>
            </ScreenHeader>
            <div
              className={cn(
                "app-scroll-hide min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 pb-6",
                className,
              )}
            >
              {children}
            </div>
            {footer}
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
