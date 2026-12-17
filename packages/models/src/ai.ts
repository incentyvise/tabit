import { z } from "zod";

/** Longest expense text sent to the model. */
export const AI_TEXT_MAX = 2000;
/** Most expenses read from one text. */
export const AI_MAX_EXPENSES = 10;

/** A person or tab as the user wrote it, with every id it could mean. */
const mentionSchema = z.object({
  name: z.string().max(200),
  ids: z.array(z.string().max(100)).max(100),
});
export type AiMention = z.infer<typeof mentionSchema>;

/**
 * One expense as the model read it. The app sends it back with the answer to a
 * question, so answering costs no second AI call. Treat it as untrusted: every
 * id is checked against the user's own tabs each time.
 */
export const aiParsedExpenseSchema = z.object({
  amount: z.number().nullable(),
  currency: z.string().max(10).nullable(),
  /** The currency as written: "$", "yen". */
  currencyText: z.string().max(40).nullable(),
  description: z.string().max(AI_TEXT_MAX).nullable(),
  /** YYYY-MM-DD; null means today. */
  date: z.string().max(20).nullable(),
  futureDate: z.boolean(),
  tab: mentionSchema.nullable(),
  /** Groups sharing a word with the text. Only used where we'd otherwise ask which tab. */
  tabHints: z.array(z.string().max(100)).max(100).optional(),
  /** Null when nobody is named: the user paid. */
  payer: mentionSchema.nullable(),
  /** Everyone sharing the cost; empty means everyone in the tab. */
  people: z.array(mentionSchema).max(50),
  excluded: z.array(mentionSchema).max(50),
  splitType: z.enum(["equal", "custom", "percent", "shares"]),
  /** A null value means "the rest". */
  lines: z.array(z.object({ person: mentionSchema, value: z.number().nullable() })).max(50),
  orderUnclear: z.boolean(),
});
export type AiParsedExpense = z.infer<typeof aiParsedExpenseSchema>;

export const draftExpenseInputSchema = z.object({
  text: z.string().trim().min(1).max(AI_TEXT_MAX, "That's too long. Keep it under 2,000 characters."),
  /** The tab the user came from; used when the text names no tab. */
  tabId: z.string().optional(),
  timeZone: z.string().max(100).optional(),
  /** From an earlier question, with the answers so far. Skips the AI call. */
  parsed: z.array(aiParsedExpenseSchema).min(1).max(AI_MAX_EXPENSES).optional(),
  answers: z.record(z.string().max(300), z.string().max(100)).optional(),
});

export type ExpenseDraftSplit =
  | { splitType: "equal" }
  /** Amounts are in the draft's currency, not the tab's. */
  | { splitType: "custom"; splits: Array<{ participantId: string; amount: number }> }
  | { splitType: "percent" | "shares"; splits: Array<{ participantId: string; weight: number }> };

export type ExpenseDraft = {
  tabId: string;
  tabName: string;
  /** Null when the user still has to fill it in. */
  amount: number | null;
  currency: string;
  description: string;
  /** YYYY-MM-DD in the user's timezone. */
  date: string;
  payerParticipantId: string;
  participantIds: string[];
  split: ExpenseDraftSplit;
  /** Things the user should look at before saving. */
  warnings: string[];
};

export type DraftQuestion = {
  /** Send the answer back as `answers[key]`. */
  key: string;
  field: "tab" | "payer" | "people" | "amount";
  text: string;
  /** Empty when the answer is an amount to type. */
  options: Array<{ id: string; label: string }>;
};

export type DraftExpenseResult =
  | { kind: "draft"; drafts: ExpenseDraft[] }
  | { kind: "question"; question: DraftQuestion; parsed: AiParsedExpense[] };
