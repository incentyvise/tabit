// Fills the dev database with a year of data for alex@example.test, through the
// real API so balances and history are right, and moves the timestamps back.
// Safe to run again, also after it was interrupted: it only adds what is missing.
// Run it with seed.sh.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

const { DATABASE_URL, JOURNAL, API = "http://localhost:3001", ORIGIN = "http://localhost:3003" } = process.env;
const sql = (q) => execFileSync("psql", [DATABASE_URL, "-v", "ON_ERROR_STOP=1", "-qAt"], { input: q }).toString().trim();
const quote = (s) => `'${String(s).replaceAll("'", "''")}'`;

async function post(path, body, cookie) {
  const res = await fetch(API + path, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, ...(cookie && { cookie }) },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path} ${JSON.stringify(body).slice(0, 300)}: ${res.status} ${text.slice(0, 300)}`);
  return { res, json: text ? JSON.parse(text) : null };
}

// The same "random" data every time.
let state = 20261225;
const rnd = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(rnd() * list.length)];
const between = (a, b) => a + rnd() * (b - a);
const DAY = 86_400_000;
const START = Date.now();
/** That many days ago at a daytime hour, never in the future. */
const ago = (days) => {
  const d = new Date(START - days * DAY);
  d.setHours(8 + Math.floor(rnd() * 13), Math.floor(rnd() * 60), 0, 0);
  return new Date(Math.min(d.getTime(), START - 60_000));
};

/* ---------- people ---------- */

const PEOPLE = {
  alex: "Alex Morgan", priya: "Priya Nair", sam: "Sam Okafor", jonas: "Jonas Weber", lena: "Lena Fischer",
  marco: "Marco Rossi", nina: "Nina Kovac", omar: "Omar Haddad", tess: "Tess Doyle", yuki: "Yuki Tanaka",
  ravi: "Ravi Menon", chloe: "Chloe Martin", diego: "Diego Santos", hana: "Hana Lind",
  freya: "Freya Holm", kofi: "Kofi Mensah", isabel: "Isabel Moreno", tomasz: "Tomasz Zielinski",
  aisha: "Aisha Rahman", ben: "Ben Carter", sofia: "Sofia Almeida", liam: "Liam O’Connor",
  max: "Maximiliano Fernández-Oliveira", viktor: "Viktor Petrov",
};
/** Not Alex's friends: they have requests waiting instead. */
const STRANGERS = ["diego", "hana", "aisha", "viktor", "ben"];

const U = {};
for (const [key, name] of Object.entries(PEOPLE)) {
  const email = `${key}@example.test`;
  await post("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
  const otp = sql(`select split_part(value, ':', 1) from verification
    where identifier = 'sign-in-otp-${email}' order by "createdAt" desc limit 1`);
  const { res, json } = await post("/api/auth/sign-in/email-otp", { email, otp });
  const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const rpc = async (path, input = {}) => (await post(`/api/rpc/${path}`, { json: input }, cookie)).json.json;
  U[key] = { key, id: json.user.id, rpc };
  if (!json.user.username) {
    await rpc("username/update", { username: `${key}_demo` });
    await rpc("profile/update", { name, defaultCurrency: "EUR", timezone: "Europe/Berlin" });
  }
}
const A = U.alex;

const direct = {};
for (const key of Object.keys(PEOPLE).filter((k) => k !== "alex" && !STRANGERS.includes(k))) {
  const { token } = await U[key].rpc("friends/getToken");
  direct[key] = (await A.rpc("friends/addByToken", { token })).friendTabId;
}

/* ---------- filling a tab ---------- */

const count = { expenses: 0, payments: 0, tabs: 0 };

const balances = async (tabId) =>
  new Map((await A.rpc("tabs/getBalances", { tabId })).balances.map((b) => [b.participantId, Number(b.amount)]));

/*
 * The API stamps everything with the time of this run; these move it to when it
 * "happened".
 */
const at = (d, hours) =>
  quote(new Date(Math.min(d.getTime() + hours * 3_600_000, START)).toISOString().replace("Z", ""));
function backdateExpense(id, d, source) {
  const via = source ? `, source = 'mcp', "sourceClientName" = ${quote(source)}` : "";
  sql(`begin;
    update expense set "createdAt" = ${at(d, 0.2)}${via} where id = ${quote(id)};
    update expense_audit_log set "performedAt" = case action when 'create' then ${at(d, 0.2)}::timestamp else ${at(d, 5)}::timestamp end${via} where "expenseId" = ${quote(id)};
    update expense set "deletedAt" = ${at(d, 5)} where id = ${quote(id)} and "deletedAt" is not null;
    update expense_reaction set "createdAt" = ${at(d, 2)} where "expenseId" = ${quote(id)};
    commit;`);
}
function backdateSettlement(id, d) {
  sql(`begin;
    update settlement set "createdAt" = ${at(d, 0.1)} where id = ${quote(id)};
    update settlement_audit_log set "performedAt" = ${at(d, 0.1)} where "settlementId" = ${quote(id)};
    commit;`);
}

/* How far the tab being filled got, so an interrupted run goes on from there. */
const readJournal = (tabId) => {
  if (!JOURNAL || !existsSync(JOURNAL)) return null;
  const journal = JSON.parse(readFileSync(JOURNAL, "utf8"));
  return journal.tabId === tabId ? journal : null;
};
const writeJournal = (journal) => {
  if (!JOURNAL) return;
  // Renamed into place, so it is never half written.
  writeFileSync(`${JOURNAL}.tmp`, JSON.stringify(journal));
  renameSync(`${JOURNAL}.tmp`, JOURNAL);
};

/**
 * Plays a list of events in order of time. An event is an expense
 * { by, amount, what, days, ...extra } or a payment round { settle: 0..1, days }.
 */
async function fill(tabId, events) {
  const plan = events.sort((a, b) => b.days - a.days);
  // Also for a tab that's skipped: the random numbers after it must stay the same.
  const dates = plan.map((e) => ago(e.days));
  const resumed = readJournal(tabId);
  const already = Number(sql(`select count(*) from expense where "tabId" = ${quote(tabId)}`));
  if (!resumed && already >= plan.filter((e) => !e.settle).length) return;
  // What was there before the run isn't paid back by the payments below.
  const before = new Map(resumed?.before ?? (await balances(tabId)));

  for (let i = resumed?.done ?? 0; i < plan.length; i++) {
    const e = plan[i];
    const date = dates[i];
    // The one event that may have been cut off halfway.
    const since = i === resumed?.done ? resumed.since : null;
    const entry = { tabId, before: [...before], done: i, since: since ?? new Date().toISOString().replace("Z", "") };
    const begun = since ? resumed.expenseId : undefined;
    writeJournal({ ...entry, expenseId: begun });
    if (e.settle) {
      // Recorded just before the run was cut off, so not moved back yet.
      const cutOff = since && sql(`select id from settlement where "tabId" = ${quote(tabId)} and "createdAt" >= ${quote(since)}`);
      if (cutOff) backdateSettlement(cutOff, date);
      const now = await balances(tabId);
      const net = [...now].map(([id, v]) => ({ id, v: v - (before.get(id) ?? 0) }));
      const owed = net.filter((n) => n.v > 0.01).sort((a, b) => b.v - a.v);
      const owes = net.filter((n) => n.v < -0.01).sort((a, b) => a.v - b.v);
      for (const from of owes) {
        for (const to of owed) {
          const whole = Math.min(-from.v, to.v);
          if (whole < 0.01) continue;
          from.v += whole;
          to.v -= whole;
          const amount = Math.round(whole * e.settle * (e.whole ? 1 : 100)) / (e.whole ? 1 : 100);
          if (amount <= 0) continue;
          await A.rpc("tabs/recordSettlement", {
            tabId,
            body: { tabId, fromParticipantId: from.id, toParticipantId: to.id, amount, settlementDate: date.toISOString() },
          });
          backdateSettlement(
            sql(`select id from settlement where "tabId" = ${quote(tabId)} order by "createdAt" desc limit 1`),
            date,
          );
          count.payments++;
        }
      }
      continue;
    }
    const { by, amount, what, days: _days, with: withKeys, edit, remove, react, source, payer, ...extra } = e;
    const actor = U[by] ?? A;
    const body = {
      amount, description: what, expenseDate: date.toISOString(), splitType: "equal",
      ...(payer ? { paidByParticipantId: payer } : { paidById: actor.id }),
      ...(withKeys && { participantIds: withKeys.map((k) => U[k].id) }),
      ...extra,
    };
    const first = edit ? { ...body, ...edit } : body;
    // Cut off before its id was kept: then it isn't backdated yet either.
    let expenseId = begun ?? (since && sql(`select id from expense where "tabId" = ${quote(tabId)}
      and description in (${quote(first.description)}, ${quote(what)}) and "createdAt" >= ${quote(since)} limit 1`));
    if (!expenseId) {
      ({ expenseId } = await actor.rpc("expenses/create", { tabId, body: first }));
      count.expenses++;
    }
    writeJournal({ ...entry, expenseId });
    const has = (table, where) => since && sql(`select 1 from ${table} where ${where} limit 1`);
    const deleted = has("expense", `id = ${quote(expenseId)} and "deletedAt" is not null`);
    if (!deleted) {
      if (edit) await actor.rpc("expenses/update", { tabId, expenseId, body });
      for (const [who, emoji] of react ?? []) {
        if (has("expense_reaction", `"expenseId" = ${quote(expenseId)} and "userId" = ${quote(U[who].id)}`)) continue;
        await U[who].rpc("expenses/addReaction", { tabId, expenseId, emoji });
      }
      if (remove) await actor.rpc("expenses/delete", { tabId, expenseId });
    }
    backdateExpense(expenseId, date, source);
  }
  if (JOURNAL) rmSync(JOURNAL, { force: true });
}

const existing = new Map((await A.rpc("tabs/list")).tabs.filter((t) => !t.isDirect).map((t) => [t.name, t.id]));
async function group(name, currency, members) {
  let tabId = existing.get(name);
  if (!tabId) {
    ({ tabId } = await A.rpc("tabs/create", { name, currency }));
    existing.set(name, tabId);
    count.tabs++;
  }
  const { url } = await A.rpc("tabInvites/getToken", { tabId });
  const token = new URL(url).searchParams.get("token");
  const inside = sql(`select "userId" from tab_member where "tabId" = ${quote(tabId)}`).split("\n");
  for (const m of members) if (!inside.includes(U[m].id)) await U[m].rpc("tabInvites/joinByToken", { token });
  return tabId;
}
async function placeholder(tabId, displayName) {
  const id = () => sql(`select id from tab_participant where "tabId" = ${quote(tabId)} and "displayName" = ${quote(displayName)} limit 1`);
  if (!id()) await A.rpc("tabs/createPlaceholder", { tabId, body: { displayName } });
  return id();
}
const eur = (a, b) => Math.round(between(a, b) * 100) / 100;
const EMOJI = ["👍", "❤️", "😂", "🎉", "🙏", "😮"];
const reactions = (members, n) =>
  [...members].sort(() => rnd() - 0.5).slice(0, n).map((m) => [m, pick(EMOJI)]);

/* ---------- Flat 3B: a year of a shared flat ---------- */

{
  const mates = ["alex", "jonas", "tess"];
  const flat = await group("Flat 3B", "EUR", ["jonas", "tess"]);
  const events = [];
  for (let m = 1; m <= 12; m++) {
    const d = m * 30;
    events.push(
      { by: "jonas", amount: 1450, what: "Rent", days: d + 20, with: mates },
      { by: "alex", amount: eur(48, 96), what: "Electricity", days: d + 14, with: mates },
      { by: "alex", amount: 39.99, what: "Internet", days: d + 19, with: mates },
      { by: "tess", amount: eur(28, 75), what: "Groceries", days: d + 11, with: mates },
      { by: pick(mates), amount: eur(18, 62), what: pick(["Groceries", "Weekly shop", "Farmers’ market"]), days: d + 4, with: mates },
      { by: pick(mates), amount: eur(6, 32), what: pick(["Cleaning supplies", "Light bulbs", "Toilet paper", "Dishwasher tablets", "Coffee beans"]), days: d + 8, with: mates },
      { by: pick(mates), amount: eur(22, 58), what: pick(["Pizza night", "Thai takeaway", "Film night snacks", "Sunday brunch"]), days: d + 2, with: mates, react: reactions(mates, 2) },
      { settle: 1, days: d },
    );
  }
  events.push(
    { by: "tess", amount: 349, what: "New washing machine", days: 214, with: mates, react: [["alex", "🎉"], ["jonas", "🙏"]] },
    { by: "alex", amount: 129.5, what: "Living room rug", days: 158, with: mates, edit: { amount: 119.5 } },
    { by: "jonas", amount: 84, what: "Plumber, kitchen sink", days: 97, with: mates },
  );
  await fill(flat, events);
}

/* ---------- trips that are over and paid back ---------- */

const TRIPS = [
  ["Barcelona long weekend", "EUR", ["priya", "marco", "chloe"], 296, 4, [
    [412, "Apartment in Gràcia"], [38.4, "Airport bus"], [96.5, "Tapas at El Xampanyet"], [104, "Sagrada Família tickets"],
    [27.8, "Churros and coffee"], [64, "Beach club"], [142.3, "Paella dinner"], [33, "Metro cards"], [58.9, "Vermouth and olives"], [21.5, "Sunscreen and water"]]],
  ["Edinburgh Fringe", "GBP", ["tess", "liam", "freya"], 131, 5, [
    [520, "Flat on Leith Walk"], [84, "Comedy tickets"], [46.5, "Fish and chips"], [72, "Whisky tasting"], [31.2, "Breakfast rolls"],
    [58, "Late show tickets"], [24.6, "Taxi in the rain"], [93.4, "Sunday roast"], [18, "Haggis bonbons"]]],
  ["Dolomites hut to hut", "EUR", ["jonas", "lena", "tomasz"], 172, 6, [
    [288, "Rifugio, first night"], [264, "Rifugio, second night"], [306, "Rifugio, third night"], [98, "Cable car"], [71.4, "Trail snacks"],
    [148.2, "Polenta and speck"], [42, "Parking in Ortisei"], [187, "Car hire"], [76.3, "Petrol"], [54, "Via ferrata gear"]]],
  ["New York, Alex’s 30th", "USD", ["priya", "sam", "kofi", "max"], 238, 7, [
    [1680, "Hotel in Brooklyn"], [142, "Birthday dinner"], [318, "Broadway tickets"], [87.5, "Bagels, several times"], [64, "Subway cards"],
    [212.4, "Rooftop bar"], [96, "Ellis Island ferry"], [178, "Knicks game"], [58.25, "Pancakes"], [44, "Taxi to JFK"], [129, "Jazz club"]]],
];
for (const [name, currency, members, end, nights, items] of TRIPS) {
  const all = ["alex", ...members];
  const tabId = await group(name, currency, members);
  await fill(tabId, [
    ...items.map(([amount, what], i) => ({
      by: all[i % all.length], amount, what, days: end + nights - Math.floor((i * nights) / items.length),
      react: i % 3 === 0 ? reactions(all, 2) : [],
    })),
    { settle: 1, days: end - 5 },
  ]);
}

/* ---------- tabs still open ---------- */

{
  const members = ["priya", "sam", "lena", "omar"];
  const all = ["alex", ...members];
  const lisbon = await group("Lisbon trip", "EUR", members);
  await fill(lisbon, [
    [38.5, "Ginjinha and snacks"], [112, "Belém tower and museum"], [22.4, "Ferry to Cacilhas"], [87.6, "Grilled fish in Almada"],
    [46, "LX Factory brunch"], [19.8, "Postcards and stamps"], [134.5, "Last dinner in Alfama"], [28, "Luggage lockers"],
    [61.2, "Wine bar"], [14.6, "Ice cream"], [52, "Tuk-tuk up the hill"], [33.9, "Supermarket"],
  ].map(([amount, what], i) => ({ by: all[(i + 2) % 5], amount, what, days: 19 - (i % 4), react: i % 2 ? reactions(all, 1 + (i % 3)) : [] })));
}
{
  const members = ["yuki", "nina"];
  const tokyo = await group("Tokyo 2027", "JPY", members);
  await fill(tokyo, [
    { by: "alex", amount: 84000, what: "Hotel deposit, Asakusa", days: 38 },
    { by: "nina", amount: 21600, what: "teamLab tickets", days: 24 },
    { by: "yuki", amount: 13200, what: "Pocket wifi", days: 15 },
    { by: "alex", amount: 36500, what: "Ryokan deposit, Hakone", days: 11, react: [["yuki", "❤️"], ["nina", "🎉"]] },
    { by: "nina", amount: 9400, what: "Guide books", days: 5 },
  ]);
}
{
  const members = ["marco", "chloe", "isabel", "liam"];
  const all = ["alex", ...members];
  const club = await group("Book club", "EUR", members);
  const events = [];
  for (let m = 0; m < 9; m++) {
    events.push(
      { by: all[m % 5], amount: eur(24, 58), what: pick(["Wine and cheese", "Snacks for book club", "Dinner after book club", "Tea and cake"]), days: m * 30 + 6, react: reactions(all, m % 3) },
      { by: all[(m + 2) % 5], amount: eur(45, 80), what: `${["Piranesi", "Stoner", "The Overstory", "Klara and the Sun", "Pachinko", "Beloved", "The Leopard", "Middlemarch", "Austerlitz"][m]}, five copies`, days: m * 30 + 21 },
    );
    if (m > 0 && m % 2 === 0) events.push({ settle: 1, days: m * 30 + 1 });
  }
  await fill(club, events);
}
{
  const members = ["ravi", "kofi", "sofia", "freya", "tomasz", "omar", "max"];
  const all = ["alex", ...members];
  const lunch = await group("Office lunches", "EUR", members);
  const events = [];
  for (let d = 1; d < 190; d += 3) {
    const eating = ["alex", ...[...members].sort(() => rnd() - 0.5).slice(0, 2 + Math.floor(rnd() * 4))];
    events.push({
      by: pick(eating), amount: eur(9 * eating.length, 16 * eating.length), days: d, with: eating,
      what: pick(["Banh mi", "Falafel place", "Sushi", "Canteen", "Ramen", "Burgers", "Poke bowls", "Pizza al taglio", "Soup and sandwiches", "Dosa corner", "Coffee round", "Friday pub lunch"]),
      react: rnd() > 0.8 ? reactions(all, 2) : [],
    });
  }
  for (const days of [150, 120, 90, 60, 30]) events.push({ settle: 1, days });
  await fill(lunch, events);
}
{
  const members = ["priya", "sam", "jonas", "nina", "chloe", "freya", "liam", "isabel", "sofia"];
  const all = ["alex", ...members];
  const nye = await group("New Year’s cabin", "EUR", members);
  const kids = await placeholder(nye, "Rosa (Sofia’s sister)");
  await fill(nye, [
    { by: "alex", amount: 1240, what: "Cabin, 3 nights", days: 41, react: reactions(all, 5) },
    { by: "liam", amount: 186.4, what: "Drinks", days: 9, react: reactions(all, 3) },
    { by: "sofia", amount: 74, what: "Fireworks", days: 8 },
    { by: "jonas", amount: 212, what: "Van hire", days: 6, splitType: "shares", splits: ["alex", "jonas", "priya", "sam", "nina"].map((k, i) => ({ userId: U[k].id, weight: i ? 1 : 2 })), with: ["alex", "jonas", "priya", "sam", "nina"] },
    { by: "freya", amount: 158.75, what: "Raclette and groceries", days: 3, edit: { amount: 138.75 } },
    { by: "alex", payer: kids, amount: 45, what: "Firewood", days: 2 },
    { by: "priya", amount: 96, what: "Sledges", days: 1, react: reactions(all, 4) },
    { by: "chloe", amount: 60, what: "Sauna slot", days: 1, remove: true },
  ]);
}
{
  const members = ["sam", "marco", "omar"];
  const five = await group("Five-a-side", "GBP", members);
  const all = ["alex", ...members];
  await fill(five, [
    ...Array.from({ length: 22 }, (_, i) => ({ by: all[i % 4], amount: i % 5 === 4 ? eur(18, 34) : 40, what: i % 5 === 4 ? "Pints after the match" : "Pitch hire", days: 2 + i * 7 })),
    { settle: 1, days: 95 },
    { settle: 1, days: 44 },
  ]);
}
{
  // One long, mixed tab: every way of splitting, and other currencies.
  const members = ["lena", "max"];
  const ids = (w) => ["alex", "lena", "max"].map((k, i) => ({ userId: U[k].id, ...w(i) }));
  const boat = await group("Sailing on the Baltic with a rather long name", "EUR", members);
  await fill(boat, [
    { by: "lena", amount: 2150, what: "Boat charter for the week, including final cleaning and bed linen", days: 74, splitType: "percent", splits: ids((i) => ({ weight: [50, 30, 20][i] })) },
    { by: "alex", amount: 183.6, what: "Diesel", days: 70, splitType: "shares", splits: ids((i) => ({ weight: [2, 1, 1][i] })) },
    { by: "max", amount: 97.5, what: "Harbour dinner", days: 69, splitType: "custom", splits: ids((i) => ({ amount: [42.5, 30, 25][i] })) },
    { by: "alex", amount: 640, what: "Harbour fee, Karlskrona", days: 68, currency: "SEK" },
    { by: "max", amount: 385, what: "Smoked fish on Bornholm", days: 67, currency: "DKK", react: [["alex", "😮"]] },
    { by: "lena", amount: 118, what: "Provisions", days: 71 },
    { by: "alex", amount: 24.9, what: "Rope", days: 66, source: "Claude" },
    { settle: 0.5, days: 50 },
  ]);
}
await group("Garden allotment", "EUR", ["tess"]); // nothing in it yet

/* ---------- friends, one to one ---------- */

const THINGS = [
  ["Coffee", 4, 12], ["Dinner", 24, 88], ["Cinema", 18, 30], ["Taxi home", 11, 34], ["Concert tickets", 48, 130], ["Groceries", 12, 48],
  ["Drinks", 14, 52], ["Birthday present for Mum", 25, 60], ["Train tickets", 22, 96], ["Museum", 16, 36], ["Climbing gym", 20, 34],
  ["Lunch", 14, 38], ["Bakery", 5, 14], ["Theatre", 40, 92], ["Petrol", 30, 70], ["Parking", 4, 16],
];
let n = 0;
for (const [key, tabId] of Object.entries(direct)) {
  const size = 4 + ((n * 7) % 17); // some friends have a lot of history, some little
  const events = [];
  for (let i = 0; i < size; i++) {
    const [what, lo, hi] = pick(THINGS);
    const days = Math.floor(8 + (i * 330) / size + rnd() * 6);
    events.push({ by: rnd() > 0.45 ? "alex" : key, amount: eur(lo, hi), what, days, source: i === 3 && n % 4 === 0 ? "Claude" : undefined, react: rnd() > 0.85 ? [[key, pick(EMOJI)]] : [] });
    if (i % 6 === 5) events.push({ settle: 1, days: days - 1 });
  }
  if (n % 5 === 4) events.push({ settle: 1, days: 7 }); // all square
  n++;
  await fill(tabId, events);
}

/* ---------- repeating expenses and requests ---------- */

const soon = (days) => new Date(START + days * DAY).toISOString().slice(0, 10);
async function repeat(tabId, description, amount, currency, schedule, startsOn, members) {
  const has = sql(`select 1 from recurring_expense_rule where "tabId" = ${quote(tabId)} and template->>'description' = ${quote(description)}`);
  if (has) return;
  await A.rpc("recurringExpenses/createForTab", {
    tabId,
    body: { schedule, startsOn, template: { amount, currency, description, paidById: A.id, splitType: "equal", participantIds: members.map((k) => U[k].id) } },
  });
}
const flatId = await group("Flat 3B", "EUR", []);
await repeat(flatId, "Cleaner", 45, "EUR", { type: "weekly", weekdays: [5] }, soon(2), ["alex", "jonas", "tess"]);
await repeat(direct.priya, "Netflix", 13.99, "EUR", { type: "monthly_nth", dayOfMonth: 12 }, soon(3), ["alex", "priya"]);
await repeat(await group("Five-a-side", "GBP", []), "Pitch hire", 40, "GBP", { type: "interval_days", intervalDays: 7, anchorDate: soon(4) }, soon(4), ["alex", "sam", "marco", "omar"]);

/** Already asked, or already friends: nothing to add. */
const ask = (promise) => promise.catch((e) => { if (!/: 4\d\d /.test(e.message)) throw e; });
for (const k of ["diego", "aisha", "viktor"]) await ask(U[k].rpc("friends/sendRequest", { username: "alex_demo" }));
await ask(A.rpc("friends/sendRequest", { username: "ben_demo" }));
for (const [host, name] of [["hana", "Hiking weekend"], ["aisha", "Pottery class"]]) {
  let tabId = (await U[host].rpc("tabs/list")).tabs.find((t) => t.name === name)?.id;
  tabId ??= (await U[host].rpc("tabs/create", { name, currency: "EUR" })).tabId;
  await ask(U[host].rpc("tabInvites/sendRequest", { tabId, username: "alex_demo" }));
}

console.log(`Added ${count.expenses} expenses, ${count.payments} payments and ${count.tabs} tabs for alex@example.test.`);
