import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "@/lib/navigation";

/** How long a just-added expense stays highlighted. */
export const ADDED_HIGHLIGHT_MS = 2500;

const NONE: ReadonlySet<string> = new Set();

/** Pages to load looking for an older expense before giving up. */
export const ADDED_MAX_EXTRA_PAGES = 20;

/**
 * Reads `?added=<expenseId>[,<expenseId>…]` (set after saving), scrolls the
 * first of those expenses into view and highlights them briefly, then drops
 * the parameter so a reload or Back doesn't do it again.
 *
 * `loadedIds` are the expense ids on screen; `settled` is false while the list
 * may still be (re)fetching (it can show the cached list without the new one).
 * An expense dated further back than the loaded pages is found by loading more
 * with `loadMore` while `hasMore`. Rows mark themselves with `data-expense-id`.
 */
export function useAddedExpenseHighlight(
  loadedIds: readonly string[] | undefined,
  settled: boolean,
  { hasMore, loadMore }: { hasMore: boolean; loadMore: () => void },
): ReadonlySet<string> {
  const [searchParams, setSearchParams] = useSearchParams();
  const added = searchParams.get("added");
  const [highlighted, setHighlighted] = useState(NONE);
  const extraPages = useRef<{ added: string | null; count: number }>({
    added: null,
    count: 0,
  });

  useEffect(() => {
    if (!added || !loadedIds) return;
    if (extraPages.current.added !== added) {
      extraPages.current = { added, count: 0 };
    }
    const found = added
      .split(",")
      .filter((id) => id && loadedIds.includes(id));
    if (found.length === 0) {
      // Wait for the refetch, then look further back.
      if (!settled) return;
      if (hasMore && extraPages.current.count < ADDED_MAX_EXTRA_PAGES) {
        extraPages.current.count += 1;
        loadMore();
        return;
      }
      // Not in this list after all (deleted, or very old): just drop the parameter.
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("added");
        return next;
      },
      // Keep the scroll position we're about to set.
      { replace: true, resetScroll: false },
    );
    if (found.length > 0) setHighlighted(new Set(found));
    // setSearchParams is a new function each render; `added` gates re-runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [added, loadedIds, settled, hasMore]);

  useEffect(() => {
    if (highlighted.size === 0) return;
    const frame = requestAnimationFrame(() => {
      const row = Array.from(
        document.querySelectorAll<HTMLElement>("[data-expense-id]"),
      ).find((el) => highlighted.has(el.dataset.expenseId ?? ""));
      const reduceMotion = window.matchMedia?.(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      // Rows carry scroll margins for the top and bottom bars.
      row?.scrollIntoView({
        block: "center",
        behavior: reduceMotion ? "auto" : "smooth",
      });
    });
    const timer = window.setTimeout(
      () => setHighlighted(NONE),
      ADDED_HIGHLIGHT_MS,
    );
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [highlighted]);

  return highlighted;
}
