import { useLayoutEffect, useRef, type RefObject } from "react";
import { lastExpenseMode } from "@/lib/expense-mode";
import { isSpeechRecognitionSupported } from "@/lib/use-speech-recognition";
import { readSpeechSettings } from "@/lib/use-speech-recognition-settings";

/** Long enough for a page that still has to load. */
const PAGE_MS = 3000;
/** For a step that waits for the server first. */
export const SERVER_MS = 20_000;

let standIn: HTMLInputElement | null = null;
let timer: number | undefined;

/**
 * Call during a tap that leads to a field. iOS only opens the keyboard for a
 * field focused during the tap itself, and the real one often isn't on screen
 * yet. So a stand-in takes the focus and hands it over (`useTypingField`, or a
 * plain `autoFocus`).
 */
export function openKeyboard(waitMs = PAGE_MS): void {
  const previous = standIn;
  const field = document.createElement("input");
  field.type = "text";
  field.autocomplete = "off";
  field.setAttribute("aria-hidden", "true");
  field.tabIndex = -1;
  // 16px or more, or iOS zooms in.
  field.style.cssText =
    "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;pointer-events:none";
  // Another field has it now, or the keyboard was put away.
  field.addEventListener("blur", () => standIn === field && cancelKeyboard());
  document.body.append(field);
  standIn = field;
  field.focus({ preventScroll: true });
  previous?.remove();
  window.clearTimeout(timer);
  timer = window.setTimeout(cancelKeyboard, waitMs);
}

/** There turned out to be nothing to type. */
export function cancelKeyboard(): void {
  window.clearTimeout(timer);
  const field = standIn;
  standIn = null;
  field?.remove();
}

/** Focuses the field if the tap that led to it asked for the keyboard. */
export function takeOverFocus(field: HTMLElement): void {
  if (!standIn) return;
  field.focus({ preventScroll: true });
  // Hidden for now, so another field is the one.
  if (document.activeElement !== field) return;
  cancelKeyboard();
  field.scrollIntoView?.({ block: "nearest" });
}

/** For the first field of a page or step. `shown`: when it's hidden at first. */
export function useTypingField<T extends HTMLElement = HTMLInputElement>(
  shown = true,
): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    if (shown && ref.current) takeOverFocus(ref.current);
  }, [shown]);
  return ref;
}

/** Whether typing is the next thing to do on this page. */
export function startsWithTyping(href: string): boolean {
  const { pathname, searchParams } = new URL(href, "https://app.invalid");
  const path = pathname.replace(/\/$/, "");
  switch (path) {
    case "/search":
    case "/login":
    case "/signup":
    case "/me/profile":
    case "/me/email":
      return true;
    case "/tabs/new":
      return searchParams.get("mode") !== "link";
    case "/friends/addFriend":
      return !searchParams.has("share");
    case "/expense/new":
      // The form has its own number keys, and voice starts by itself.
      return (
        (searchParams.get("mode") ?? lastExpenseMode() ?? "write") === "write" &&
        !(readSpeechSettings().autoStart && isSpeechRecognitionSupported())
      );
  }
  if (/^\/tabs\/[^/]+\/search$/.test(path)) return true;
  return /^\/tabs\/[^/]+\/members$/.test(path) && searchParams.has("add");
}

/** For every link: opens the keyboard along with a page that starts with typing. */
export function openKeyboardFor(href: string): void {
  if (startsWithTyping(href)) openKeyboard();
}
