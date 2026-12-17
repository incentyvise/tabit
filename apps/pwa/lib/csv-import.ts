import Papa from "papaparse";
import { parse, isValid, format } from "date-fns";
import { isDateOnly, localNoon, toEntryDate } from "./format-date";

/**
 * Splitwise CSV export format. Columns (order may vary, matched by name):
 * - Date, Description, Category, Cost, Currency
 * - One column per person (header = person name, or "Net balance (Person Name)")
 * - Per-person net balance = Paid - Owe: positive = paid (gets back), negative = owes
 * - Dates are in user's local timezone
 */
const SPLITWISE_FIXED_COLUMNS = [
  "date",
  "description",
  "category",
  "cost",
  "currency",
];

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase();
}

function findColumnIndex(headers: unknown[], name: string): number {
  const normalized = name.toLowerCase();
  return headers.findIndex(
    (h) => normalizeHeader(String(h ?? "")) === normalized,
  );
}

function parseNumber(value: string): number | null {
  const cleaned = value.trim().replace(/,/g, "");
  const num = parseFloat(cleaned);
  return isNaN(num) ? null : num;
}

const DATE_FORMATS = [
  "yyyy-MM-dd",
  "MM/dd/yyyy",
  "dd-MM-yyyy",
  "dd/MM/yyyy",
  "M/d/yyyy",
  "d/M/yyyy",
];

/**
 * Parse date string. Splitwise dates are in user's local timezone (e.g. 2024-04-15).
 * date-fns parse() returns a Date at local midnight.
 */
function parseDate(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  for (const fmt of DATE_FORMATS) {
    const d = parse(trimmed, fmt, new Date());
    if (isValid(d)) return d;
  }
  return null;
}

/**
 * Format date as YYYY-MM-DD in local timezone. Do NOT use toISOString() which
 * converts to UTC and can shift the date (e.g. 2024-04-15 local -> 2024-04-14 UTC).
 */
export function formatDateLocal(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

/**
 * Splitwise member columns may be "Net balance (Person Name)" or just "Person Name".
 * Strip prefix for cleaner display. Returns cleaned name or original if no match.
 */
export function getMemberColumnDisplayName(header: string): string {
  const match = header.match(/^Net balance\s*[,(]\s*(.+?)\s*\)?\s*$/i);
  return match ? match[1].trim() : header;
}

function normalizeForMatch(s: string): string {
  return (s ?? "").trim().toLowerCase().replace(/\s+/g, " ").replace(/\s/g, "");
}

/** Someone a CSV column can be mapped to. */
export type ImportPerson = {
  /** User id for members; participant id for placeholders, who have no account. */
  key: string;
  label: string;
  isPlaceholder: boolean;
};

const NEW_PLACEHOLDER_PREFIX = "new:";

/** Mapping value meaning "add this column's person to the tab as a placeholder". */
export function newPlaceholderKey(columnHeader: string): string {
  return `${NEW_PLACEHOLDER_PREFIX}${columnHeader}`;
}

export function isNewPlaceholderKey(key: string): boolean {
  return key.startsWith(NEW_PLACEHOLDER_PREFIX);
}

/** Map every column: matched people first, a new placeholder for the rest. */
export function defaultColumnMapping(
  memberColumns: string[],
  people: Parameters<typeof autoMatchMemberColumns>[1],
): Record<string, string> {
  const matched = autoMatchMemberColumns(memberColumns, people);
  return Object.fromEntries(
    memberColumns.map((col) => [col, matched[col] ?? newPlaceholderKey(col)]),
  );
}

/**
 * Auto-match CSV member column headers to people in the tab by name and username.
 * Returns columnHeader -> userId mapping for columns that match. Placeholders
 * are passed with their participant id as `userId`.
 */
export function autoMatchMemberColumns(
  memberColumns: string[],
  members: Array<{
    userId: string;
    user: { name?: string | null; username?: string | null };
  }>,
): Record<string, string> {
  const result: Record<string, string> = {};
  const matchedMemberIds = new Set<string>();

  for (const col of memberColumns) {
    const displayName = getMemberColumnDisplayName(col);
    const colNorm = normalizeForMatch(displayName);
    if (!colNorm) continue;

    for (const m of members) {
      if (matchedMemberIds.has(m.userId)) continue;

      const nameNorm = normalizeForMatch(m.user.name ?? "");
      const usernameNorm = normalizeForMatch(m.user.username ?? "").replace(
        /^@/,
        "",
      );

      const matches =
        (nameNorm && colNorm === nameNorm) ||
        (usernameNorm && colNorm === usernameNorm);

      if (matches) {
        result[col] = m.userId;
        matchedMemberIds.add(m.userId);
        break;
      }
    }
  }

  return result;
}

export type ParsedCsvRow = {
  date: Date | null;
  description: string;
  cost: number;
  /** ISO code from Splitwise "Currency" column when present. */
  currency?: string;
  memberAmounts: Record<string, number>;
  rowIndex: number;
};

export type ParsedCsv = {
  memberColumns: string[];
  rows: ParsedCsvRow[];
  errors: string[];
};

export function parseCsvFile(content: string): ParsedCsv {
  const result = Papa.parse<string[]>(content, { skipEmptyLines: true });
  const errors: string[] = [];

  if (result.errors.length > 0) {
    errors.push(
      ...result.errors.map(
        (e: { message?: string }) => e.message ?? "Parse error",
      ),
    );
  }

  const rows = result.data;
  if (rows.length < 2) {
    return {
      memberColumns: [],
      rows: [],
      errors: ["CSV must have a header row and at least one data row"],
    };
  }

  const rawHeaders = rows[0] ?? [];
  if (!Array.isArray(rawHeaders)) {
    return { memberColumns: [], rows: [], errors: ["Invalid CSV format"] };
  }

  const dateIdx = findColumnIndex(rawHeaders, "date");
  const descIdx = findColumnIndex(rawHeaders, "description");
  const costIdx = findColumnIndex(rawHeaders, "cost");
  const currencyIdx = findColumnIndex(rawHeaders, "currency");

  if (dateIdx < 0) errors.push("Missing 'Date' column");
  if (descIdx < 0) errors.push("Missing 'Description' column");
  if (costIdx < 0) errors.push("Missing 'Cost' column");

  const memberColumnIndices: { index: number; header: string }[] = [];
  for (let i = 0; i < rawHeaders.length; i++) {
    const raw = String(rawHeaders[i] ?? "").trim();
    const h = normalizeHeader(raw);
    if (!SPLITWISE_FIXED_COLUMNS.includes(h)) {
      memberColumnIndices.push({ index: i, header: raw || `Column ${i + 1}` });
    }
  }

  const memberColumns = memberColumnIndices.map((c) => c.header);
  const parsedRows: ParsedCsvRow[] = [];

  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    if (!cells || cells.every((c: unknown) => !String(c ?? "").trim()))
      continue;

    const dateVal = dateIdx >= 0 ? cells[dateIdx] : "";
    const descVal = descIdx >= 0 ? String(cells[descIdx] ?? "").trim() : "";
    const costVal =
      costIdx >= 0 ? parseNumber(String(cells[costIdx] ?? "")) : null;
    const currencyVal =
      currencyIdx >= 0
        ? String(cells[currencyIdx] ?? "").trim() || undefined
        : undefined;

    if (descVal.toLowerCase() === "total balance") continue;

    const memberAmounts: Record<string, number> = {};
    for (const { index, header } of memberColumnIndices) {
      const val =
        index < cells.length ? parseNumber(String(cells[index] ?? "")) : null;
      memberAmounts[header] = val ?? 0;
    }

    parsedRows.push({
      date: parseDate(dateVal),
      description: descVal,
      cost: costVal ?? 0,
      currency: currencyVal,
      memberAmounts,
      rowIndex: r + 1,
    });
  }

  return { memberColumns, rows: parsedRows, errors };
}

export type RowValidation = {
  valid: boolean;
  error?: string;
  payerUserId?: string;
  splits?: { userId: string; amount: number }[];
};

export function validateRow(
  row: ParsedCsvRow,
  columnToUserId: Record<string, string>,
): RowValidation {
  if (row.cost <= 0) {
    return { valid: false, error: "Cost must be positive" };
  }

  if (!row.description) {
    return { valid: false, error: "Description is required" };
  }

  if (!row.date) {
    return { valid: false, error: "Date is missing or not recognised" };
  }

  // Leaving one person out would change what everyone else owes.
  const skipped = Object.entries(row.memberAmounts).find(
    ([col, amount]) => amount !== 0 && !columnToUserId[col],
  );
  if (skipped) {
    return {
      valid: false,
      error: `Includes ${getMemberColumnDisplayName(skipped[0])}, who is set to Skip`,
    };
  }

  const aggregatedByUser: Record<string, number> = {};
  for (const [colHeader, amount] of Object.entries(row.memberAmounts)) {
    const userId = columnToUserId[colHeader];
    if (!userId || amount === 0) continue;
    aggregatedByUser[userId] = (aggregatedByUser[userId] ?? 0) + amount;
  }

  // Splitwise net = Paid - Owe: positive = paid (gets back), negative = owes
  const payers = Object.entries(aggregatedByUser).filter(([, amt]) => amt > 0);

  if (payers.length === 0) {
    return {
      valid: false,
      error: "No payer (need at least one positive amount)",
    };
  }

  if (payers.length > 1) {
    return {
      valid: false,
      error: "Multiple payers not supported (only one positive amount allowed)",
    };
  }

  const payerId = payers[0][0];
  const payerNet = payers[0][1];
  const payerShare = Math.round((row.cost - payerNet) * 100) / 100;
  const splits: { userId: string; amount: number }[] = [];

  for (const [userId, amount] of Object.entries(aggregatedByUser)) {
    if (amount > 0) {
      // A payment, or a bill covered entirely for others: the payer owes nothing.
      if (payerShare > 0) splits.push({ userId, amount: payerShare });
    } else if (amount < 0) {
      splits.push({
        userId,
        amount: Math.round(Math.abs(amount) * 100) / 100,
      });
    }
  }

  const sumSplits = splits.reduce((s, x) => s + x.amount, 0);
  const diff = Math.abs(sumSplits - row.cost);
  if (diff > 0.01) {
    return {
      valid: false,
      error: `Split sum (${sumSplits.toFixed(2)}) does not match cost (${row.cost.toFixed(2)})`,
    };
  }

  if (!splits.some((s) => s.userId !== payerId)) {
    return { valid: false, error: "Payer cannot be the only participant" };
  }

  return { valid: true, payerUserId: payerId, splits };
}

export function buildExpensePayload(
  row: ParsedCsvRow,
  validation: RowValidation,
  /** Participant ids of placeholders, who are sent as such when they paid. */
  placeholderIds: ReadonlySet<string> = new Set(),
): {
  amount: number;
  currency?: string;
  description: string;
  paidById?: string;
  paidByParticipantId?: string;
  splitType: "custom";
  splits: { userId: string; amount: number }[];
  splitsInExpenseCurrency: true;
  participantIds: string[];
  expenseDate: string;
} {
  const payerId = validation.payerUserId ?? "";
  const splits = validation.splits ?? [];

  return {
    amount: Math.round(row.cost * 100) / 100,
    ...(row.currency
      ? { currency: row.currency.toUpperCase() }
      : {}),
    description: row.description,
    ...(placeholderIds.has(payerId)
      ? { paidByParticipantId: payerId }
      : { paidById: payerId }),
    splitType: "custom",
    splits,
    // Splitwise lists shares in the expense's own currency.
    splitsInExpenseCurrency: true,
    participantIds: splits.map((s) => s.userId),
    expenseDate: localNoon(row.date ?? new Date()).toISOString(),
  };
}

type ExistingExpense = {
  description?: string | null;
  amount: number | string;
  originalAmount?: number | string | null;
  currency?: string | null;
  splitType?: string;
  expenseDate: Date | string;
  deletedAt?: Date | string | null;
};

function duplicateKey(
  date: Date,
  description: string,
  amount: number,
  currency: string,
): string {
  return [
    formatDateLocal(date),
    description.trim(),
    (Math.round(amount * 100) / 100).toFixed(2),
    currency.toUpperCase(),
  ].join("|");
}

const ANY_CURRENCY = "*";

/** Keys of what's already in the tab, for {@link isDuplicateRow}. */
export function existingExpenseKeys(
  expenses: ExistingExpense[],
  tabCurrency: string,
): Set<string> {
  const keys = new Set<string>();
  for (const e of expenses) {
    if (e.deletedAt) continue;
    const currency = e.currency || tabCurrency;
    // Old imports dropped the row's currency, so they can match any of them.
    const isOldImport =
      e.splitType === "custom" &&
      isDateOnly(e.expenseDate) &&
      currency.toUpperCase() === tabCurrency.toUpperCase();
    keys.add(
      duplicateKey(
        toEntryDate(e.expenseDate),
        e.description ?? "",
        // What was typed in, like the CSV's Cost, before any conversion.
        Number(e.originalAmount ?? e.amount),
        isOldImport ? ANY_CURRENCY : currency,
      ),
    );
  }
  return keys;
}

export function isDuplicateRow(
  row: ParsedCsvRow,
  existingKeys: ReadonlySet<string>,
  tabCurrency: string,
): boolean {
  const { date } = row;
  if (!date) return false;
  return [row.currency || tabCurrency, ANY_CURRENCY].some((currency) =>
    existingKeys.has(duplicateKey(date, row.description ?? "", row.cost, currency)),
  );
}
