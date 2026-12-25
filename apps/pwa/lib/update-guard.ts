import { useEffect } from "react";

/**
 * Decides whether the page can be reloaded without the user losing anything.
 * App updates are applied by reloading (src/lib/sw-update.ts), and nobody asks
 * the user first, so anything a reload would throw away has to show up here:
 *
 * - holds: work the code knows about (a save in flight, a multi-step flow)
 * - text fields the user typed in, tracked for the whole document so a new form
 *   is protected without having to opt in
 * - open dialogs and file pickers
 */

/** Each with whether what it protects is kept as a draft, see lib/form-drafts.ts. */
const holds = new Map<symbol, boolean>();
const editedFields = new Set<HTMLInputElement | HTMLTextAreaElement>();
let filePickerOpen = false;

/** Losing a search query costs nothing; toggles have a value even when off. */
const UNTRACKED_TYPES = new Set(["search", "checkbox", "radio"]);

/** Block reloads until the returned function is called. */
export function holdUpdates(keptAsDraft = false): () => void {
  const hold = Symbol();
  holds.set(hold, keptAsDraft);
  return () => void holds.delete(hold);
}

/** Block reloads for as long as the component is mounted and `active`. */
export function useHoldUpdates(active: boolean, keptAsDraft = false): void {
  useEffect(
    () => (active ? holdUpdates(keptAsDraft) : undefined),
    [active, keptAsDraft],
  );
}

/** Start tracking what the user types. Returns a function that stops it. */
export function trackUserInput(): () => void {
  const onInput = (event: Event) => {
    const el = event.target;
    const isField =
      el instanceof HTMLTextAreaElement ||
      (el instanceof HTMLInputElement && !UNTRACKED_TYPES.has(el.type));
    if (isField) editedFields.add(el);
  };
  // Opening a file picker hides the page on Android; the choice comes back to it.
  const onClick = (event: Event) => {
    filePickerOpen =
      event.target instanceof HTMLInputElement && event.target.type === "file";
  };
  const onPickerClosed = (event: Event) => {
    if (event.target instanceof HTMLInputElement && event.target.type === "file") {
      filePickerOpen = false;
    }
  };
  document.addEventListener("input", onInput, true);
  document.addEventListener("click", onClick, true);
  document.addEventListener("change", onPickerClosed, true);
  document.addEventListener("cancel", onPickerClosed, true);
  return () => {
    document.removeEventListener("input", onInput, true);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("change", onPickerClosed, true);
    document.removeEventListener("cancel", onPickerClosed, true);
    editedFields.clear();
    filePickerOpen = false;
  };
}

/** Whether a reload right now would throw away something the user is doing. */
export function hasUnsavedWork(): boolean {
  if (holds.size > 0 || filePickerOpen) return true;
  for (const field of editedFields) {
    if (!field.isConnected) editedFields.delete(field);
    else if (field.value !== "") return true;
  }
  return (
    document.querySelector(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
    ) !== null
  );
}

/** Whether everything unsaved on this screen is in a draft, so leaving loses nothing. */
export function isUnsavedWorkKept(): boolean {
  return holds.size > 0 && !filePickerOpen && [...holds.values()].every(Boolean);
}
