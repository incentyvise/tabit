import { splitType } from "./labels";
import { fmtDate, fmtMoney } from "./format";

export type Change = { field: string; from: string; to: string };

const FIELDS: Record<string, string> = {
  amount: "Total",
  originalAmount: "Entered amount",
  currency: "Currency",
  description: "Description",
  expenseDate: "Date",
  settlementDate: "Date",
  paidById: "Paid by",
  paidByParticipantId: "Paid by",
  participants: "People",
  splits: "Shares",
  splitType: "Split",
  fromUserId: "From",
  fromParticipantId: "From",
  toUserId: "To",
  toParticipantId: "To",
  name: "Name",
  username: "Username",
  defaultCurrency: "Currency",
  timezone: "Timezone",
};

const PEOPLE = new Set([
  "paidById",
  "paidByParticipantId",
  "fromUserId",
  "fromParticipantId",
  "toUserId",
  "toParticipantId",
]);

const isPair = (v: unknown): v is { from: unknown; to: unknown } =>
  typeof v === "object" && v !== null && !Array.isArray(v) && "from" in v && "to" in v;

/**
 * Reads an audit row's `{ field: { from, to } }` into lines of text. `people`
 * turns participant and user ids into names. Null when it has another shape.
 */
export function readChanges(details: unknown, people: Record<string, string>, currency?: string | null): Change[] | null {
  if (typeof details !== "object" || details === null || Array.isArray(details)) return null;
  const entries = Object.entries(details);
  if (entries.length === 0 || !entries.every(([, v]) => isPair(v))) return null;

  const name = (id: string) => people[id] ?? id;
  const show = (field: string, v: unknown): string => {
    if (v === null || v === undefined || v === "") return "None";
    if (PEOPLE.has(field)) return name(String(v));
    if (field === "amount") return fmtMoney(Number(v), currency);
    if (field === "originalAmount") return String(v);
    if (field.endsWith("Date")) return fmtDate(String(v));
    if (field === "splitType") return splitType(String(v));
    if (Array.isArray(v)) return v.map((x) => name(String(x))).join(", ") || "None";
    if (typeof v === "object") {
      return (
        Object.entries(v)
          .map(([id, amount]) => `${name(id)} ${typeof amount === "number" ? fmtMoney(amount, currency) : String(amount)}`)
          .join(", ") || "None"
      );
    }
    return String(v);
  };

  const out: Change[] = [];
  for (const [field, v] of entries) {
    const pair = v as { from: unknown; to: unknown };
    const change = { field: FIELDS[field] ?? field, from: show(field, pair.from), to: show(field, pair.to) };
    // The payer is stored by user and by participant: say it once.
    if (out.some((c) => c.field === change.field && c.from === change.from && c.to === change.to)) continue;
    out.push(change);
  }
  return out;
}
