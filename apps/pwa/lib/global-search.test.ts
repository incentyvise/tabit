import { describe, expect, test } from "vitest";
import { searchItems, toWords } from "./global-search";

const find = (names: string[], query: string) => searchItems(names, query, (n) => [n]);

describe("searchItems", () => {
  test("ignores capitals, accents and the kind of apostrophe", () => {
    expect(find(["Pastéis", "Luigi’s"], "PASTEIS")).toEqual(["Pastéis"]);
    expect(find(["Pastéis", "Luigi’s"], "luigi's")).toEqual(["Luigi’s"]);
  });

  test("needs every word, in any order and any text", () => {
    expect(find(["Lisbon trip", "Ski trip"], "trip lis")).toEqual(["Lisbon trip"]);
    const people = [{ name: "Priya Nair", username: "pn_22" }];
    const texts = (p: (typeof people)[number]) => [p.name, p.username];
    expect(searchItems(people, "@pn nair", texts)).toEqual(people);
    expect(searchItems(people, "pn sam", texts)).toEqual([]);
  });

  test("puts names that start with the search first and keeps the order otherwise", () => {
    expect(find(["Flat samba", "Eat Sam", "Sam Okafor", "Samira", "Balsam"], "sam")).toEqual([
      "Sam Okafor",
      "Samira",
      "Flat samba",
      "Eat Sam",
      "Balsam",
    ]);
  });

  test("finds nothing without words", () => {
    expect(toWords("  @ ")).toEqual([]);
    expect(find(["Anything"], " ")).toEqual([]);
  });
});
