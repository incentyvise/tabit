import { describe, expect, it } from "vitest";
import {
  allocate,
  type BillState,
  decodeState,
  encodeState,
  parseNumber,
  type RentState,
  settleTrip,
  splitBill,
  splitRent,
  type TripState,
} from "./calculators";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const people = [
  { id: 1, name: "Alex" },
  { id: 2, name: "Mei" },
  { id: 3, name: "Sam" },
];

const bill: BillState = {
  currency: "USD",
  mode: "equal",
  amount: "100",
  count: "3",
  people,
  items: [],
  tax: "",
  tip: "",
  discount: "",
};

describe("parseNumber", () => {
  it.each([
    ["1,200.50", 1200.5],
    ["1,200", 1200],
    ["12,50", 12.5],
    ["$45", 45],
    ["", 0],
    ["abc", 0],
    ["1.2.3", 0],
  ])("reads %j as %d", (text, value) => expect(parseNumber(text)).toBe(value));
});

describe("allocate", () => {
  it("never loses a cent", () => {
    expect(allocate(10000, [1, 1, 1])).toEqual([3334, 3333, 3333]);
    expect(sum(allocate(99999, [0.1, 0.2, 0.7, 3.33]))).toBe(99999);
  });

  it("gives nothing to a weight of zero", () => {
    expect(allocate(100, [0, 1])).toEqual([0, 100]);
    expect(allocate(100, [0, 0])).toEqual([0, 0]);
  });
});

describe("splitBill", () => {
  it("adds tax, a tip on the bill before tax, and a discount", () => {
    const result = splitBill({ ...bill, tax: "8", tip: "20", discount: "10" });
    expect(result.tip).toBe(2000);
    expect(result.total).toBe(11800);
    expect(sum(result.shares)).toBe(11800);
  });

  it("spreads tax and tip in proportion to what each person had", () => {
    const result = splitBill({
      ...bill,
      mode: "items",
      tax: "6",
      tip: "10",
      items: [
        { id: 1, what: "Pizza", amount: "30", except: [3] },
        { id: 2, what: "Steak", amount: "30", except: [1, 2] },
      ],
    });
    expect(result.total).toBe(7200);
    expect(result.shares).toEqual([1800, 1800, 3600]);
  });

  it("flags an item nobody is sharing", () => {
    const items = [{ id: 1, what: "Pizza", amount: "30", except: [1, 2, 3] }];
    expect(splitBill({ ...bill, mode: "items", items }).unshared).toBe(true);
  });

  it("copes with odd head counts and currencies without cents", () => {
    expect(splitBill({ ...bill, count: "0" }).shares).toEqual([10000]);
    expect(splitBill({ ...bill, count: "999999999" }).shares).toHaveLength(100);
    expect(splitBill({ ...bill, currency: "JPY", amount: "1000" }).shares).toEqual([334, 333, 333]);
  });

  it("doesn't go below zero when the discount is bigger than the bill", () => {
    expect(splitBill({ ...bill, discount: "500" }).total).toBe(0);
  });
});

describe("splitRent", () => {
  const home: RentState = {
    currency: "USD",
    mode: "equal",
    rent: "2400",
    homeSize: "",
    people: [
      { id: 1, name: "Alex", income: "6000", room: "180" },
      { id: 2, name: "Mei", income: "4000", room: "120" },
    ],
  };

  it("splits equally, by income, and by bedroom", () => {
    expect(splitRent(home).shares).toEqual([120000, 120000]);
    expect(splitRent({ ...home, mode: "income" }).shares).toEqual([144000, 96000]);
    expect(splitRent({ ...home, mode: "room" }).shares).toEqual([144000, 96000]);
  });

  it("shares the space outside the bedrooms equally", () => {
    // 900 home: 600 common, so 300 each on top of the rooms: 480 and 420.
    expect(splitRent({ ...home, mode: "room", homeSize: "900" }).shares).toEqual([128000, 112000]);
  });

  it("isn't ready until someone has an income", () => {
    const noIncome = home.people.map((person) => ({ ...person, income: "" }));
    expect(splitRent({ ...home, mode: "income", people: noIncome }).ready).toBe(false);
  });
});

describe("settleTrip", () => {
  const trip: TripState = {
    currency: "EUR",
    people,
    expenses: [
      { id: 1, what: "Flat", amount: "300", payer: 1, except: [] },
      { id: 2, what: "Dinner", amount: "90", payer: 2, except: [] },
      { id: 3, what: "Taxi", amount: "20", payer: 3, except: [1] },
    ],
  };

  it("works out balances and the payments that clear them", () => {
    const { total, balances, transfers } = settleTrip(trip);
    expect(total).toBe(41000);
    expect(balances).toEqual([17000, -5000, -12000]);
    expect(transfers).toEqual([
      { from: 2, to: 0, amount: 12000 },
      { from: 1, to: 0, amount: 5000 },
    ]);
  });

  it("keeps balances at zero overall when amounts don't divide evenly", () => {
    const expenses = [{ id: 1, what: "Coffee", amount: "10", payer: 2, except: [] }];
    expect(sum(settleTrip({ ...trip, expenses }).balances)).toBe(0);
  });

  it("leaves out an expense nobody shared, and says so", () => {
    const expenses = [{ id: 1, what: "Coffee", amount: "10", payer: 2, except: [1, 2, 3] }];
    expect(settleTrip({ ...trip, expenses })).toMatchObject({ total: 0, unshared: true });
  });
});

describe("shared links", () => {
  it("round-trips", () => {
    expect(decodeState(encodeState(bill), bill)).toEqual(bill);
  });

  it.each([
    ["nothing", ""],
    ["junk", "#%7Bnope"],
    ["missing fields", encodeState({ currency: "USD" })],
    ["wrong types", encodeState({ ...bill, people: "Alex" })],
    ["an unknown currency", encodeState({ ...bill, currency: "toString" })],
    ["nobody to split with", encodeState({ ...bill, people: [] })],
  ])("ignores %s", (_, hash) => expect(decodeState(hash, bill)).toBeUndefined());
});
