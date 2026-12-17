import type { TabPeople } from "data";
import type {
  AiMention,
  AiParsedExpense,
  DraftExpenseResult,
  DraftQuestion,
  ExpenseDraft,
  ExpenseDraftSplit,
} from "models";
import { CURRENCY_CODES, getCurrency } from "shared";
import { dateKeyIn, isDateKey } from "./dates.js";
import { normName as norm, personKey, words } from "./extract.js";

/** Questions per expense before the rest is left to the form. Only the tab is always asked: a draft needs one. */
const MAX_QUESTIONS = 2;
/** Answer for "none of these people". */
const SOMEONE_ELSE = "other";

export type ResolveContext = {
  userId: string;
  tabs: TabPeople[];
  defaultTabId?: string;
  timeZone: string;
  now: Date;
  answers: Record<string, string>;
};

type Person = TabPeople["people"][number];

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Words that don't tell one group from another: "Lisbon trip" isn't the Goa Trip. */
const PLAIN_TAB_WORDS = new Set(["the", "our", "my", "trip", "group", "tab", "in", "for"]);

const SELF_WORDS = new Set(["me", "i", "myself", "mine", "my"]);

class NeedsAnswer extends Error {
  constructor(readonly question: DraftQuestion) {
    super(question.text);
  }
}

class Resolver {
  private readonly everyone = new Map<string, Person>();
  private readonly canAsk: boolean;

  constructor(
    private readonly ctx: ResolveContext,
    expenseCount: number,
  ) {
    for (const t of ctx.tabs) for (const p of t.people) this.everyone.set(personKey(p), p);
    this.canAsk = Object.keys(ctx.answers).length < MAX_QUESTIONS * expenseCount;
  }

  private personAnswerKey(m: AiMention) {
    return `person:${norm(m.name)}`;
  }

  /** Everyone a name could mean. An exact name match beats the model's opinion. */
  private candidates(m: AiMention): string[] {
    const self = this.ctx.userId;
    const name = norm(m.name);
    if (SELF_WORDS.has(name)) return [self];
    const answer = this.ctx.answers[this.personAnswerKey(m)];
    if (answer === SOMEONE_ELSE) return [];
    if (answer && this.everyone.has(answer)) return [answer];

    const byName = [...this.everyone]
      .filter(([key, p]) => {
        if (key === self || !name) return false;
        const full = norm(p.name);
        return full === name || full.split(" ")[0] === name || (p.username != null && norm(p.username) === name);
      })
      .map(([key]) => key);
    if (byName.length > 0) return byName;
    return m.ids.filter((id) => this.everyone.has(id));
  }

  private personLabel(key: string): string {
    const p = this.everyone.get(key)!;
    if (p.username) return `${p.name} (@${p.username})`;
    const tab = this.ctx.tabs.find((t) => !t.isDirect && t.people.some((x) => personKey(x) === key));
    return tab ? `${p.name} in ${tab.name}` : p.name;
  }

  private tabLabel(t: TabPeople): string {
    if (!t.isDirect) return t.name;
    return t.people.find((p) => personKey(p) !== this.ctx.userId)?.name ?? t.name;
  }

  private askPerson(m: AiMention, keys: string[], field: "payer" | "people", unknown = false): never {
    throw new NeedsAnswer({
      key: this.personAnswerKey(m),
      field,
      text: unknown ? `Who is ${m.name}?` : `Which ${m.name} do you mean?`,
      options: [
        ...keys.map((id) => ({ id, label: this.personLabel(id) })),
        ...(unknown ? [{ id: SOMEONE_ELSE, label: "Someone else" }] : []),
      ],
    });
  }

  /** Expenses that name the same tab and people share one answer. */
  private tabAnswerKey(e: AiParsedExpense): string {
    const names = [...e.people, ...e.lines.map((l) => l.person), ...(e.payer ? [e.payer] : [])].map((m) => norm(m.name));
    return `tab:${norm(e.tab?.name ?? "")}|${[...new Set(names)].sort().join(",")}`.slice(0, 300);
  }

  private askTab(tabs: TabPeople[], text: string, e: AiParsedExpense): never {
    throw new NeedsAnswer({
      key: this.tabAnswerKey(e),
      field: "tab",
      text,
      options: tabs.map((t) => ({ id: t.id, label: this.tabLabel(t) })),
    });
  }

  private namedTabs(m: AiMention): TabPeople[] {
    const name = norm(m.name);
    const groups = this.ctx.tabs.filter((t) => !t.isDirect);
    const exact = groups.filter((t) => norm(t.name) === name);
    if (exact.length > 0) return exact;
    const telling = words(m.name).filter((w) => !PLAIN_TAB_WORDS.has(w));
    return groups.filter(
      (t) =>
        (m.ids.includes(t.id) && (telling.length === 0 || telling.some((w) => words(t.name).includes(w)))) ||
        (name.length >= 3 && norm(t.name).includes(name)),
    );
  }

  private resolveTab(e: AiParsedExpense): TabPeople {
    const { tabs, answers, defaultTabId, userId } = this.ctx;
    const answered = tabs.find((t) => t.id === answers[this.tabAnswerKey(e)]);
    if (answered) return answered;

    const mentions = [...e.people, ...e.lines.map((l) => l.person), ...(e.payer ? [e.payer] : [])];
    const others = new Map<string, { mention: AiMention; keys: string[] }>();
    let unknownName: string | null = null;
    for (const mention of mentions) {
      const keys = this.candidates(mention);
      if (keys.length === 0) unknownName ??= mention.name;
      else if (!keys.includes(userId)) others.set(norm(mention.name), { mention, keys });
    }
    const hasAll = (t: TabPeople) => {
      const inTab = new Set(t.people.map(personKey));
      return [...others.values()].every((o) => o.keys.some((k) => inTab.has(k)));
    };

    const named = e.tab ? this.namedTabs(e.tab) : [];
    if (named.length > 0) {
      const fits = named.filter(hasAll);
      const pool = fits.length > 0 ? fits : named;
      return pool.length === 1 ? pool[0]! : this.askTab(pool, `Which ${e.tab!.name} tab is this for?`, e);
    }
    if (e.tab) this.askTab(tabs, `I couldn't find a tab called ${e.tab.name}. Which one is this for?`, e);

    const current = tabs.find((t) => t.id === defaultTabId);
    if (current && !unknownName && hasAll(current)) return current;
    if (tabs.length === 1) return tabs[0]!;

    for (const o of others.values()) {
      if (o.keys.length > 1 && this.canAsk) this.askPerson(o.mention, o.keys, "people");
    }
    const hinted = tabs.filter((t) => e.tabHints?.includes(t.id) && hasAll(t));
    if (unknownName) {
      if (hinted.length === 1) return hinted[0]!;
      this.askTab(
        current ? [current, ...tabs.filter((t) => t !== current)] : tabs,
        `I couldn't find ${unknownName}. Which tab is this for?`,
        e,
      );
    }

    const fits = others.size > 0 ? tabs.filter(hasAll) : tabs;
    const keys = new Set([...others.values()].flatMap((o) => o.keys));
    if (keys.size === 1) {
      // One other person: your tab with them, not a group you happen to share.
      const direct = fits.find((t) => t.isDirect);
      if (direct) return direct;
    }
    if (fits.length === 1) return fits[0]!;
    if (hinted.length === 1) return hinted[0]!;
    if (hinted.length > 1) return this.askTab(hinted, "Which tab is this for?", e);
    return this.askTab(
      fits.length > 0 ? fits : tabs,
      fits.length > 0 ? "Which tab is this for?" : "Those people don't share a tab. Which one is this for?",
      e,
    );
  }

  resolve(e: AiParsedExpense, index: number): ExpenseDraft {
    const { userId, answers, now, timeZone } = this.ctx;
    const tab = this.resolveTab(e);
    const warnings: string[] = [];
    const warn = (w: string) => {
      if (!warnings.includes(w)) warnings.push(w);
    };
    const tabKeys = tab.people.map(personKey);
    const participantId = (key: string) => tab.people.find((p) => personKey(p) === key)!.participantId;

    /** The person in this tab, or null when it isn't clear who that is. */
    const person = (m: AiMention, field: "payer" | "people"): string | null => {
      const keys = this.candidates(m);
      const inTab = keys.filter((k) => tabKeys.includes(k));
      if (inTab.length === 1) return inTab[0]!;
      const rest = tabKeys.filter((k) => k !== userId);
      // They picked your tab with one friend after a name nobody has: it's that friend.
      if (keys.length === 0 && tab.isDirect && rest.length === 1 && tab.id === answers[this.tabAnswerKey(e)]) {
        return rest[0]!;
      }
      const declined = answers[this.personAnswerKey(m)] === SOMEONE_ELSE;
      if (keys.length === 0 && !declined) {
        if (this.canAsk && rest.length > 0) this.askPerson(m, rest, field, true);
      } else if (inTab.length > 1 && this.canAsk) {
        this.askPerson(m, inTab, field);
      }
      warn(
        inTab.length === 0
          ? `${m.name} isn't in this tab.`
          : `It isn't clear which ${m.name} you mean.`,
      );
      return null;
    };

    let payer = userId;
    if (e.payer) {
      const key = person(e.payer, "payer");
      if (key) payer = key;
      else warn("Check who paid.");
    }

    let amount = e.amount != null && Number.isFinite(e.amount) && e.amount >= 0.01 ? round2(e.amount) : null;
    if (amount == null && e.splitType === "custom" && e.lines.length > 1 && e.lines.every((l) => l.value != null)) {
      const sum = round2(e.lines.reduce((a, l) => a + l.value!, 0));
      if (sum >= 0.01) amount = sum;
    }
    if (amount == null) {
      const key = `amount:${index}`;
      const answer = Number(answers[key]);
      if (Number.isFinite(answer) && answer >= 0.01) amount = round2(answer);
      else if (this.canAsk && !(key in answers)) {
        throw new NeedsAnswer({
          key,
          field: "amount",
          text: e.description ? `How much was "${e.description.trim()}"?` : "How much was it?",
          options: [],
        });
      } else warn("Add the amount.");
    }

    const people = this.keysOf(e.people, (m) => person(m, "people"));
    const excluded = new Set(this.keysOf(e.excluded, (m) => person(m, "people")).keys);
    const { split, keys } = this.resolveSplit(e, {
      amount,
      tabKeys,
      people: people.keys.filter((k) => !excluded.has(k)),
      everyone: tabKeys.filter((k) => !excluded.has(k)),
      payer,
      person: (m) => person(m, "people"),
      participantId,
      warn,
    });
    if (keys.length === 1) {
      const name = keys[0] === userId ? "You owe" : `${tab.people.find((p) => personKey(p) === keys[0])!.name} owes`;
      warn(`${name} the full amount. Check that's right.`);
    }

    const today = dateKeyIn(timeZone, now);
    let date = today;
    if (e.date) {
      if (isDateKey(e.date) && (e.date <= today || e.futureDate)) date = e.date;
      else warn("Check the date.");
    }

    return {
      tabId: tab.id,
      tabName: this.tabLabel(tab),
      amount,
      currency: resolveCurrency(e, tab.currency, warn),
      description: tidyDescription(e.description),
      date,
      payerParticipantId: participantId(payer),
      participantIds: keys.map(participantId),
      split,
      warnings,
    };
  }

  private keysOf(mentions: AiMention[], person: (m: AiMention) => string | null) {
    const keys = mentions.map(person);
    return {
      keys: [...new Set(keys.filter((k): k is string => k != null))],
      allKnown: keys.every((k) => k != null),
    };
  }

  private resolveSplit(
    e: AiParsedExpense,
    o: {
      amount: number | null;
      tabKeys: string[];
      people: string[];
      everyone: string[];
      payer: string;
      person: (m: AiMention) => string | null;
      participantId: (key: string) => string;
      warn: (w: string) => void;
    },
  ): { split: ExpenseDraftSplit; keys: string[] } {
    // Keep the tab's order, so the form and the split list people the same way.
    const inOrder = (keys: Iterable<string>) => {
      const set = new Set(keys);
      return o.tabKeys.filter((k) => set.has(k));
    };
    const usable = (keys: string[]) => keys.length > 0 && !(keys.length === 1 && keys[0] === o.payer);
    const equal = (wanted: string[]) => {
      const keys = [wanted, o.everyone, o.tabKeys].find(usable) ?? o.tabKeys;
      if (wanted.length > 0 && keys !== wanted) o.warn("Check who's in the split.");
      return { split: { splitType: "equal" } as const, keys: inOrder(keys) };
    };
    if (e.splitType === "equal" || e.lines.length === 0) {
      return equal(o.people.length > 0 ? o.people : o.everyone);
    }

    const fallback = (why: string) => {
      o.warn(`${why} It's split equally for now, so check the split.`);
      return equal(o.people.length > 0 ? o.people : o.everyone);
    };
    const values = new Map<string, number | null>();
    for (const line of e.lines) {
      const key = o.person(line.person);
      if (!key || values.has(key)) return fallback("I couldn't work out each share.");
      if (line.value != null && (!Number.isFinite(line.value) || line.value < 0)) {
        return fallback("I couldn't work out each share.");
      }
      values.set(key, line.value);
    }
    if (e.orderUnclear) o.warn("Check who gets which share.");

    if (e.splitType === "shares") {
      for (const key of o.people.length > 0 ? o.people : o.everyone) {
        if (!values.has(key)) values.set(key, 1);
      }
      const sizes = [...values].map(([key, v]) => [key, v ?? 1] as const).filter(([, v]) => v > 0);
      // "One and a half" becomes whole shares: 3 to 2.
      const scale = [1, 2, 3, 4, 5, 10, 20, 100].find((s) =>
        sizes.every(([, v]) => Math.abs(v * s - Math.round(v * s)) < 1e-6),
      );
      if (!scale) return fallback("I couldn't work out each share.");
      const weights = new Map(sizes.map(([key, v]) => [key, Math.round(v * scale)]));
      const keys = inOrder(weights.keys());
      if (keys.length < 2) return equal(keys);
      return {
        split: {
          splitType: "shares",
          splits: keys.map((k) => ({ participantId: o.participantId(k), weight: weights.get(k)! })),
        },
        keys,
      };
    }

    const total = e.splitType === "percent" ? 100 : o.amount;
    if (total == null) return fallback("The total is missing.");
    let left = round2(total - [...values.values()].reduce<number>((a, v) => a + (v ?? 0), 0));
    if (left > 0.01 && ![...values.values()].includes(null)) {
      // "I had 40 of the 100": the rest is for the others named, or the only other person here.
      const others = (o.people.length > 0 ? o.people : o.tabKeys.length === 2 ? o.tabKeys : []).filter(
        (k) => !values.has(k),
      );
      for (const k of others) values.set(k, null);
    }
    const open = [...values].filter(([, v]) => v == null).map(([k]) => k);
    if (open.length > 0 && left > 0) {
      const each = Math.floor((left / open.length) * 100) / 100;
      open.forEach((k, i) => {
        const share = i === open.length - 1 ? round2(left) : each;
        values.set(k, share);
        left = round2(left - share);
      });
    }
    if (Math.abs(left) > 0.01 || [...values.values()].includes(null)) {
      return fallback(
        e.splitType === "percent" ? "The percentages don't add up to 100." : "The shares don't add up to the total.",
      );
    }
    const keys = inOrder([...values].filter(([, v]) => v! > 0).map(([k]) => k));
    // A stray cent (33.33 three times) goes to the largest share.
    const largest = keys.reduce((a, b) => (values.get(b)! > values.get(a)! ? b : a), keys[0]!);
    if (left !== 0 && largest) values.set(largest, round2(values.get(largest)! + left));
    if (keys.length < 2) return equal(keys);
    const splits = keys.map((k) => ({ participantId: o.participantId(k), value: round2(values.get(k)!) }));
    return {
      split:
        e.splitType === "percent"
          ? { splitType: "percent", splits: splits.map((s) => ({ participantId: s.participantId, weight: s.value })) }
          : { splitType: "custom", splits: splits.map((s) => ({ participantId: s.participantId, amount: s.value })) },
      keys,
    };
  }
}

const CURRENCY_SLANG: Record<string, string> = { rs: "rupee", bucks: "dollar", buck: "dollar", quid: "pound" };

/** "$" and "dollars" mean the tab's own dollars, when it has some. */
function resolveCurrency(e: AiParsedExpense, tabCurrency: string, warn: (w: string) => void): string {
  // The model sometimes keeps the number: "R10" is "R".
  const written = e.currencyText?.replace(/[\d.,\s]+$|^[\d.,\s]+/g, "").toLowerCase();
  const tab = getCurrency(tabCurrency);
  if (written && tab) {
    const plain = written.replace(/\.$/, "");
    const word = CURRENCY_SLANG[plain] ?? plain.replace(/s$/, "");
    const symbols = [tab.symbol, tab.symbol_native].map((s) => s.toLowerCase());
    if (/^\p{Sc}$/u.test(written) && symbols.some((s) => s.includes(written))) return tabCurrency;
    if (plain && symbols.some((s) => s.replace(/\.$/, "") === plain)) return tabCurrency;
    if (word.length >= 3 && tab.name_plural.toLowerCase().split(" ").some((w) => w.replace(/s$/, "") === word)) {
      return tabCurrency;
    }
  }
  // Only one currency is written this way: "R" is rand, whatever code the model gave.
  const bySymbol = written ? CURRENCY_CODES.filter((c) => getCurrency(c)!.symbol.toLowerCase() === written) : [];
  if (bySymbol.length === 1) return bySymbol[0]!;
  if (written === "quid") return "GBP";
  const code = e.currency?.trim().toUpperCase();
  if (code && getCurrency(code)) return code;
  if (code || written) warn("Check the currency.");
  return tabCurrency;
}

/** First letter capital, the rest as written: "BBQ" stays "BBQ". */
export function tidyDescription(raw: string | null): string {
  const s = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Checks what the model read against the user's own tabs and people, and turns
 * it into drafts for the form, or the next question to ask. Pure: no AI, no writes.
 */
export function resolveDrafts(parsed: AiParsedExpense[], ctx: ResolveContext): DraftExpenseResult {
  const resolver = new Resolver(ctx, parsed.length);
  try {
    return { kind: "draft", drafts: parsed.map((e, i) => resolver.resolve(e, i)) };
  } catch (err) {
    if (err instanceof NeedsAnswer) return { kind: "question", question: err.question, parsed };
    throw err;
  }
}
