/**
 * Vibration on Android. iPhones offer websites none (iOS 26.5 closed the last
 * workaround), so nothing may be told by vibration alone.
 */
export function vibrate(ms: number): void {
  if (typeof navigator.vibrate === "function") navigator.vibrate(ms);
}

const TAP_MS = 15;
const TAPPABLE =
  'button:not(:disabled), a[href], [role="button"], [role="switch"], input[type="checkbox"], input[type="radio"], summary';

/** A short tick for every tap on something that does something. */
export function registerTapVibration(): () => void {
  const onClick = (event: MouseEvent) => {
    if (event.isTrusted && event.target instanceof Element && event.target.closest(TAPPABLE)) {
      vibrate(TAP_MS);
    }
  };
  window.addEventListener("click", onClick, { capture: true, passive: true });
  return () => window.removeEventListener("click", onClick, { capture: true });
}
