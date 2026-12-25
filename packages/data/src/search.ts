import {
  db,
  expense,
  recurringExpenseRule,
  settlement,
  tab as tabTable,
  tabEvent,
  tabMember,
  tabParticipant,
  user,
} from "db";
import { and, eq, exists, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

const MAX_WORDS = 8;

/** Search text as lower-case words; every one of them has to match. */
export function searchWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/^@/, ""))
    .filter(Boolean)
    .slice(0, MAX_WORDS);
}

/** "64", "€64.50", "64,50" and "1,200" as an amount; null for other words. */
export function wordAmount(word: string): { value: string; whole: boolean } | null {
  const digits = word.replace(/^[a-z]{0,2}\p{Sc}|\p{Sc}$/gu, "");
  if (/^\d{1,9}$/.test(digits)) return { value: digits, whole: true };
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(digits)) {
    return { value: digits.replace(/,/g, ""), whole: !digits.includes(".") };
  }
  if (/^\d{1,9}[.,]\d{1,2}$/.test(digits)) {
    return { value: digits.replace(",", "."), whole: false };
  }
  return null;
}

/** ILIKE pattern; straight and curly apostrophes match each other. */
export function wordPattern(word: string): string {
  const escaped = word
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_")
    .replace(/['’‘]/g, "_");
  return `%${escaped}%`;
}

const has = (column: PgColumn | SQL, word: string): SQL =>
  sql`${column} ILIKE ${wordPattern(word)} ESCAPE '\\'`;

function hasAmount(column: PgColumn, word: string): SQL | undefined {
  const amount = wordAmount(word);
  if (!amount) return undefined;
  return amount.whole
    ? sql`trunc(${column}) = ${amount.value}::numeric`
    : sql`${column} = ${amount.value}::numeric`;
}

const userHas = (idColumn: PgColumn, word: string): SQL =>
  exists(
    db
      .select({ one: sql`1` })
      .from(user)
      .where(and(eq(user.id, idColumn), or(has(user.name, word), has(user.username, word)))),
  );

const participantHas = (idColumn: PgColumn, word: string): SQL =>
  exists(
    db
      .select({ one: sql`1` })
      .from(tabParticipant)
      .where(and(eq(tabParticipant.id, idColumn), has(tabParticipant.displayName, word))),
  );

export type SearchableTab = {
  id: string;
  /** Group name, or the friend's name and username for a tab with one friend. */
  text: string;
};

/**
 * Conditions for expenses, payments and merges whose own text, people, amount,
 * currency or tab match every word.
 */
export function entrySearchConditions(words: string[], tabs: SearchableTab[]) {
  const every = (match: (word: string, inTab: (column: PgColumn) => SQL | undefined) => SQL | undefined) =>
    and(
      ...words.map((word) => {
        const plain = word.replace(/[’‘]/g, "'");
        const ids = tabs
          .filter((t) => t.text.toLowerCase().replace(/[’‘]/g, "'").includes(plain))
          .map((t) => t.id);
        return match(word, (column) => (ids.length > 0 ? inArray(column, ids) : undefined));
      }),
    );
  return {
    expense: every((word, inTab) =>
      or(
        has(expense.description, word),
        hasAmount(expense.amount, word),
        hasAmount(expense.originalAmount, word),
        sql`lower(${expense.currency}) = ${word}`,
        userHas(expense.paidById, word),
        participantHas(expense.paidByParticipantId, word),
        inTab(expense.tabId),
      ),
    ),
    settlement: every((word, inTab) =>
      or(
        // What a payment is called in the app.
        has(sql`'payment settled'`, word),
        hasAmount(settlement.amount, word),
        hasAmount(settlement.originalAmount, word),
        sql`lower(${settlement.currency}) = ${word}`,
        userHas(settlement.fromUserId, word),
        userHas(settlement.toUserId, word),
        participantHas(settlement.fromParticipantId, word),
        participantHas(settlement.toParticipantId, word),
        inTab(settlement.tabId),
      ),
    ),
    event: every((word, inTab) =>
      or(
        has(sql`${tabEvent.payload}->>'placeholderDisplayName'`, word),
        has(sql`${tabEvent.payload}->>'targetDisplayName'`, word),
        inTab(tabEvent.tabId),
      ),
    ),
  };
}

export type SearchPerson = {
  participantId: string;
  /** Null for someone without an account. */
  userId: string | null;
  name: string;
  username: string | null;
  tabId: string;
  tabName: string;
};

export type SearchRepeating = {
  id: string;
  tabId: string;
  tabName: string;
  status: string;
  description: string;
  amount: number;
  currency: string;
  schedule: unknown;
};

const DIRECTORY_LIMIT = 50;

/** People in the user's group tabs, and repeating expenses in any of their tabs. */
export async function searchDirectory(
  userId: string,
  text: string,
): Promise<{ people: SearchPerson[]; repeating: SearchRepeating[] }> {
  const words = searchWords(text);
  if (words.length === 0) return { people: [], repeating: [] };

  const mine = db
    .select({ tabId: tabMember.tabId })
    .from(tabMember)
    .where(eq(tabMember.userId, userId));
  const stillMember = exists(
    db
      .select({ one: sql`1` })
      .from(tabMember)
      .where(
        and(
          eq(tabMember.tabId, tabParticipant.tabId),
          eq(tabMember.userId, tabParticipant.userId),
        ),
      ),
  );
  const otherMemberHas = (word: string) =>
    exists(
      db
        .select({ one: sql`1` })
        .from(tabMember)
        .innerJoin(user, eq(user.id, tabMember.userId))
        .where(
          and(
            eq(tabMember.tabId, recurringExpenseRule.tabId),
            ne(tabMember.userId, userId),
            eq(tabTable.isDirect, true),
            or(has(user.name, word), has(user.username, word)),
          ),
        ),
    );
  const description = sql<string>`${recurringExpenseRule.template}->>'description'`;

  const [people, rules] = await Promise.all([
    db
      .select({
        participantId: tabParticipant.id,
        userId: tabParticipant.userId,
        name: sql<string>`coalesce(${user.name}, ${tabParticipant.displayName})`,
        username: user.username,
        tabId: tabTable.id,
        tabName: tabTable.name,
      })
      .from(tabParticipant)
      .innerJoin(tabTable, eq(tabTable.id, tabParticipant.tabId))
      .leftJoin(user, eq(user.id, tabParticipant.userId))
      .where(
        and(
          inArray(tabParticipant.tabId, mine),
          eq(tabTable.isDirect, false),
          isNull(tabParticipant.mergedAt),
          or(
            isNull(tabParticipant.userId),
            and(ne(tabParticipant.userId, userId), stillMember),
          ),
          ...words.map((word) =>
            or(
              has(sql`coalesce(${user.name}, ${tabParticipant.displayName})`, word),
              has(user.username, word),
            ),
          ),
        ),
      )
      .orderBy(sql`3`, tabTable.name)
      .limit(DIRECTORY_LIMIT),
    db
      .select({
        id: recurringExpenseRule.id,
        tabId: tabTable.id,
        tabName: tabTable.name,
        isDirect: tabTable.isDirect,
        status: recurringExpenseRule.status,
        description,
        amount: sql<string>`${recurringExpenseRule.template}->>'amount'`,
        currency: sql<string>`${recurringExpenseRule.template}->>'currency'`,
        schedule: recurringExpenseRule.schedule,
      })
      .from(recurringExpenseRule)
      .innerJoin(tabTable, eq(tabTable.id, recurringExpenseRule.tabId))
      .where(
        and(
          inArray(recurringExpenseRule.tabId, mine),
          ...words.map((word) =>
            or(
              has(description, word),
              // What the app calls them.
              has(sql`'repeating recurring'`, word),
              and(eq(tabTable.isDirect, false), has(tabTable.name, word)),
              otherMemberHas(word),
            ),
          ),
        ),
      )
      .orderBy(description)
      .limit(DIRECTORY_LIMIT),
  ]);

  return {
    people,
    repeating: rules.map(({ isDirect, amount, ...rule }) => ({
      ...rule,
      tabName: isDirect ? "" : rule.tabName,
      amount: Number(amount),
    })),
  };
}
