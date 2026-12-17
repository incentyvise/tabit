import { useEffect, useState } from "react";

/** Browser toolbars collapse by less than this; on-screen keyboards are taller. */
const MIN_KEYBOARD_HEIGHT = 150;

/** Focus is briefly lost when moving between fields or tapping a button. */
const BLUR_DELAY_MS = 300;

function isTextFieldFocused(): boolean {
  return !!document.activeElement?.matches(
    "input, textarea, [contenteditable]:not([contenteditable='false'])",
  );
}

/**
 * Whether the on-screen keyboard is up. There is no cross-browser API for this,
 * so compare the visible height with the tallest seen at this width. (The layout
 * viewport is no reference: `interactive-widget=resizes-content` shrinks it too.)
 */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !window.matchMedia("(pointer: coarse)").matches) return;

    let width = 0;
    let fullHeight = 0;
    let blurTimer: number | undefined;

    const update = () => {
      // Undo pinch-zoom, which also shrinks the visual viewport.
      const currentWidth = Math.round(viewport.width * viewport.scale);
      const height = viewport.height * viewport.scale;
      // Allow for rounding while zoomed; a real change here is a rotation.
      if (Math.abs(currentWidth - width) > 2) {
        width = currentWidth;
        fullHeight = height;
      }
      fullHeight = Math.max(fullHeight, height);

      window.clearTimeout(blurTimer);
      if (fullHeight - height < MIN_KEYBOARD_HEIGHT) setOpen(false);
      else if (isTextFieldFocused()) setOpen(true);
      else blurTimer = window.setTimeout(() => setOpen(false), BLUR_DELAY_MS);
    };

    update();
    viewport.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    return () => {
      window.clearTimeout(blurTimer);
      viewport.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
    };
  }, []);

  return open;
}
