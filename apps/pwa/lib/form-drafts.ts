import { useEffect, useRef } from "react";
import { create } from "zustand";
import { useHoldUpdates } from "@/lib/update-guard";

/**
 * Keeps a half-filled form across a page that dies: iOS killing the app in the
 * background, or a push notification reloading it. Leaving the form inside the
 * app unmounts it, which drops the draft, so a cancelled form starts empty.
 */
const PREFIX = "tabit:draft:";
const MAX_AGE_MS = 24 * 60 * 60_000;

/** How to offer an unfinished form on other pages. */
export type Resume = {
  /** What it is, for "… isn’t added yet". */
  label: string;
  href: string;
};

type Stored = { savedAt: number; value: unknown; resume?: Resume };

/** Drafts that outlive their form once, see `keepDraft`. */
const kept = new Set<string>();
/** Drafts of the forms on screen that can be resumed. */
const open = new Map<string, Resume>();

/** The unfinished form to offer, while it isn't on screen itself. */
export const useUnfinishedForm = create<{ form: (Resume & { key: string }) | null }>(() => ({
  form: null,
}));

/** Leaving to make a tab or add a friend first: the draft is there on return. */
export function keepDraft(key: string): void {
  const resume = open.get(key);
  // Nothing typed, or not on screen: the mark would stick to the next form.
  if (!resume) return;
  kept.add(key);
  useUnfinishedForm.setState({ form: { key, ...resume } });
}

/** Leaving for a notification: nothing on this screen may be lost. */
export function keepOpenDrafts(): void {
  for (const key of [...open.keys()]) keepDraft(key);
}

function readStored(key: string): Stored | null {
  try {
    const stored = JSON.parse(localStorage.getItem(PREFIX + key) ?? "null") as Stored | null;
    return stored && Date.now() - stored.savedAt <= MAX_AGE_MS ? stored : null;
  } catch {
    return null;
  }
}

/** Returns null for a missing, expired or unreadable draft. */
export function readDraft<T>(key: string): T | null {
  return (readStored(key)?.value as T | undefined) ?? null;
}

function writeDraft(key: string, value: unknown, resume: Resume | undefined): void {
  try {
    const stored: Stored = { savedAt: Date.now(), value, resume };
    localStorage.setItem(PREFIX + key, JSON.stringify(stored));
  } catch {
    // storage full or unavailable: the form still works, it just isn't kept
  }
}

function removeDraft(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    // storage unavailable
  }
}

/** The app was closed with a form open: offer it again. For this user only. */
export function offerKeptDraft(userId: string): void {
  try {
    for (const name of Object.keys(localStorage)) {
      const key = name.slice(PREFIX.length);
      if (!name.startsWith(PREFIX) || open.has(key) || !key.split(":").includes(userId)) continue;
      const resume = readStored(key)?.resume;
      if (resume) useUnfinishedForm.setState({ form: { key, ...resume } });
    }
  } catch {
    // storage unavailable
  }
}

/** Stops offering it. The form itself still has it when opened. */
export function dismissUnfinishedForm(): void {
  const { form } = useUnfinishedForm.getState();
  if (!form) return;
  const stored = readStored(form.key);
  if (stored) writeDraft(form.key, stored.value, undefined);
  useUnfinishedForm.setState({ form: null });
}

/**
 * Saves `value` (plain JSON) while the form is `dirty`, and holds back app
 * updates meanwhile. Pass a null key for a form whose draft isn't kept, and
 * `resume` for one that can be offered on other pages.
 */
export function useFormDraft(
  key: string | null,
  value: unknown,
  dirty: boolean,
  resume?: Resume,
): void {
  useHoldUpdates(dirty, key !== null && resume !== undefined);
  const json = dirty ? JSON.stringify({ value, resume }) : null;
  const jsonRef = useRef(json);
  jsonRef.current = json;

  useEffect(() => {
    if (!key) return;
    save(key, json);
  }, [key, json]);

  useEffect(() => {
    if (!key) return;
    kept.delete(key);
    if (useUnfinishedForm.getState().form?.key === key) {
      useUnfinishedForm.setState({ form: null });
    }
    // React remounts effects in development; put back what the cleanup removed.
    if (jsonRef.current !== null) save(key, jsonRef.current);
    return () => {
      open.delete(key);
      if (!kept.delete(key)) removeDraft(key);
    };
  }, [key]);
}

function save(key: string, json: string | null): void {
  if (json === null) {
    open.delete(key);
    removeDraft(key);
    return;
  }
  const { value, resume } = JSON.parse(json) as { value: unknown; resume?: Resume };
  if (resume) open.set(key, resume);
  writeDraft(key, value, resume);
}

/** On sign-out: the next person on this device must not see them. */
export function clearDrafts(): void {
  useUnfinishedForm.setState({ form: null });
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // storage unavailable
  }
}
