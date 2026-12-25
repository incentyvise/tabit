import { useEffect, useSyncExternalStore } from "react";

/** Browser toolbars collapse by less than this; on-screen keyboards are taller. */
const MIN_KEYBOARD_HEIGHT = 150;

/** Focus is briefly lost when moving between fields or tapping a button. */
const BLUR_DELAY_MS = 300;

/**
 * iOS sends its last event before the keyboard and Safari's bar are in their
 * final place, so the size is read again for as long as the keyboard is up.
 */
const REMEASURE_MS = 200;

let keyboardOpen = false;
const listeners = new Set<() => void>();

function setKeyboardOpen(open: boolean) {
  if (open === keyboardOpen) return;
  keyboardOpen = open;
  document.documentElement.toggleAttribute("data-keyboard", open);
  for (const listener of listeners) listener();
}

function isTextFieldFocused(): boolean {
  return !!document.activeElement?.matches(
    "input, textarea, [contenteditable]:not([contenteditable='false'])",
  );
}

/** The app just got shorter: keep the field being typed in above the buttons. */
function showFocusedField() {
  document.activeElement?.scrollIntoView({ block: "nearest" });
}

/**
 * Keeps the app the size of what's visible while the on-screen keyboard is up,
 * so bottom buttons sit right above it. There is no cross-browser API for "is
 * the keyboard open", so compare the visible height with the tallest seen at
 * this width. (The layout viewport is no reference: `interactive-widget=
 * resizes-content` shrinks it too.) Mount once, at the root.
 */
export function useAppViewport(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !window.matchMedia("(pointer: coarse)").matches) return;

    const root = document.documentElement;
    let width = 0;
    let fullHeight = 0;
    let blurTimer: number | undefined;
    let measureTimer: number | undefined;
    let applied = "";

    const cancelBlur = () => {
      window.clearTimeout(blurTimer);
      blurTimer = undefined;
    };

    const apply = (open: boolean) => {
      const next = open ? `${viewport.height} ${viewport.offsetTop}` : "";
      if (next === applied) return;
      const resized = open && next.split(" ")[0] !== applied.split(" ")[0];
      applied = next;
      setKeyboardOpen(open);
      window.clearInterval(measureTimer);
      if (open) {
        measureTimer = window.setInterval(update, REMEASURE_MS);
        root.style.setProperty("--app-height", `${viewport.height}px`);
        root.style.setProperty("--app-top", `${viewport.offsetTop}px`);
        // After React has taken away what doesn't fit next to a keyboard.
        if (resized && isTextFieldFocused()) requestAnimationFrame(showFocusedField);
      } else {
        root.style.removeProperty("--app-height");
        root.style.removeProperty("--app-top");
      }
    };

    function update() {
      if (!viewport) return;
      // Undo pinch-zoom, which also shrinks the visual viewport.
      const currentWidth = Math.round(viewport.width * viewport.scale);
      const height = viewport.height * viewport.scale;
      // Allow for rounding while zoomed; a real change here is a rotation.
      if (Math.abs(currentWidth - width) > 2) {
        width = currentWidth;
        fullHeight = height;
      }
      fullHeight = Math.max(fullHeight, height);

      // Zoomed in, the page has to stay put for panning to work.
      if (fullHeight - height < MIN_KEYBOARD_HEIGHT || viewport.scale > 1.05) {
        cancelBlur();
        apply(false);
      } else if (isTextFieldFocused()) {
        cancelBlur();
        apply(true);
      } else {
        // Asked again while waiting, it keeps the first deadline.
        blurTimer ??= window.setTimeout(() => {
          blurTimer = undefined;
          apply(false);
        }, BLUR_DELAY_MS);
      }
    }

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    return () => {
      cancelBlur();
      apply(false);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
    };
  }, []);
}

/** Whether the on-screen keyboard is up. */
export function useKeyboardOpen(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => void listeners.delete(onChange);
    },
    () => keyboardOpen,
  );
}
