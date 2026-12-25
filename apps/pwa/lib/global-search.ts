import type { HomeItem } from "@/lib/home-balances";

/** Without capitals, accents or curly apostrophes, so "pasteis" finds "Pastéis". */
export function searchable(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’‘]/g, "'")
    .toLowerCase();
}

export function toWords(query: string): string[] {
  return searchable(query)
    .split(/\s+/)
    .map((w) => w.replace(/^@/, ""))
    .filter(Boolean);
}

/**
 * Items whose texts contain every word. Names that start with the search come
 * first, then ones with a word starting with it; otherwise the order stays.
 */
export function searchItems<T>(
  items: readonly T[],
  query: string,
  texts: (item: T) => ReadonlyArray<string | null | undefined>,
): T[] {
  const words = toWords(query);
  if (words.length === 0) return [];
  const whole = words.join(" ");
  return items
    .flatMap((item) => {
      const all = texts(item).filter((t): t is string => !!t).map(searchable);
      if (!words.every((w) => all.some((t) => t.includes(w)))) return [];
      const name = all[0] ?? "";
      const rank = name.startsWith(whole)
        ? 0
        : name.split(/\s+/).some((part) => part.startsWith(words[0]!))
          ? 1
          : 2;
      return [{ item, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}

export function searchTabs(items: readonly HomeItem[], query: string): HomeItem[] {
  return searchItems(items, query, (i) => [i.name, i.username]);
}

/*
 * Kept while the app is open, so going back from a result shows the results
 * again. Not in the URL: every letter would count as a page view.
 */
let lastQuery = "";
export const rememberedQuery = {
  get: () => lastQuery,
  set: (query: string) => void (lastQuery = query),
};

export const SEARCH_INPUT_ID = "global-search";

/**
 * iOS only opens the keyboard for a field focused during the tap itself, and
 * the search page isn't there yet. So a stand-in takes the focus, and hands it
 * over once the real field is on screen (`takeOverFocus`).
 */
export function openSearchKeyboard(): void {
  const field = document.getElementById(SEARCH_INPUT_ID);
  if (field) {
    field.focus();
    return;
  }
  const standIn = document.createElement("input");
  standIn.type = "search";
  standIn.setAttribute("aria-hidden", "true");
  standIn.dataset.searchStandIn = "";
  // 16px or more, or iOS zooms in.
  standIn.style.cssText =
    "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;pointer-events:none";
  document.body.append(standIn);
  standIn.focus({ preventScroll: true });
  window.setTimeout(() => standIn.remove(), 2000);
}

/** Focuses the real field if the page was opened with the search button. */
export function takeOverFocus(field: HTMLInputElement): void {
  const standIn = document.querySelector("[data-search-stand-in]");
  if (!standIn) return;
  field.focus({ preventScroll: true });
  standIn.remove();
}
