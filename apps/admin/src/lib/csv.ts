export type CsvValue = string | number | boolean | Date | null | undefined;

/** Spreadsheets run a cell that starts like a formula, and these cells hold what people typed. */
const FORMULA = /^[=+\-@\t\r]/;

export function toCsv(header: string[], rows: CsvValue[][]): string {
  const cell = (v: CsvValue): string => {
    if (v === null || v === undefined) return "";
    if (v instanceof Date) return v.toISOString();
    if (typeof v !== "string") return String(v);
    const text = FORMULA.test(v) ? `'${v}` : v;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

export const EXPORT_LIMIT = 5000;
const PAGE = 200;

/** Reads a list page by page, up to `EXPORT_LIMIT` rows. */
export async function fetchAll<T>(
  fetchPage: (page: { limit: number; offset: number }) => Promise<{ items: T[]; total: number }>,
): Promise<{ items: T[]; total: number }> {
  const items: T[] = [];
  let total = 0;
  while (items.length < EXPORT_LIMIT) {
    const page = await fetchPage({ limit: Math.min(PAGE, EXPORT_LIMIT - items.length), offset: items.length });
    items.push(...page.items);
    total = page.total;
    if (page.items.length === 0 || items.length >= total) break;
  }
  return { items, total };
}

export function downloadCsv(name: string, csv: string): void {
  // The mark at the start makes Excel read it as UTF-8.
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `tab-${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
