import { useEffect, useRef } from "react";
import { useHoldUpdates } from "@/lib/update-guard";

/**
 * Keeps a half-filled form across a page that dies: iOS killing the app in the
 * background, or a push notification reloading it. Leaving the form inside the
 * app unmounts it, which drops the draft, so a cancelled form starts empty.
 */
const PREFIX = "tabit:draft:";
const MAX_AGE_MS = 24 * 60 * 60_000;

/** Drafts that outlive their form once, see `keepDraft`. */
const kept = new Set<string>();

/** Leaving to make a tab or add a friend first: the draft is there on return. */
export function keepDraft(key: string): void {
  kept.add(key);
}

/** Returns null for a missing, expired or unreadable draft. */
export function readDraft<T>(key: string): T | null {
  try {
    const stored = JSON.parse(localStorage.getItem(PREFIX + key) ?? "null") as {
      savedAt: number;
      value: T;
    } | null;
    if (!stored || Date.now() - stored.savedAt > MAX_AGE_MS) return null;
    return stored.value;
  } catch {
    return null;
  }
}

function writeDraft(key: string, json: string): void {
  try {
    localStorage.setItem(PREFIX + key, `{"savedAt":${Date.now()},"value":${json}}`);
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

/**
 * Saves `value` (plain JSON) while the form is `dirty`, and holds back app
 * updates meanwhile. Pass a null key for a form whose draft isn't kept.
 */
export function useFormDraft(key: string | null, value: unknown, dirty: boolean): void {
  useHoldUpdates(dirty);
  const json = dirty ? JSON.stringify(value) : null;
  const jsonRef = useRef(json);
  jsonRef.current = json;

  useEffect(() => {
    if (!key) return;
    if (json === null) removeDraft(key);
    else writeDraft(key, json);
  }, [key, json]);

  useEffect(() => {
    if (!key) return;
    // React remounts effects in development; put back what the cleanup removed.
    if (jsonRef.current !== null) writeDraft(key, jsonRef.current);
    return () => {
      if (!kept.delete(key)) removeDraft(key);
    };
  }, [key]);
}

/** On sign-out: the next person on this device must not see them. */
export function clearDrafts(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // storage unavailable
  }
}
