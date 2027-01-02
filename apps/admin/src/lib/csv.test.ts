import { describe, expect, it } from "vitest";
import { EXPORT_LIMIT, fetchAll, toCsv } from "./csv";

describe("toCsv", () => {
  it("quotes only what needs it", () => {
    expect(toCsv(["Name", "Total"], [["Dinner, drinks", 12.5], ['The "big" one', null], ["Two\nlines", true]])).toBe(
      'Name,Total\r\n"Dinner, drinks",12.5\r\n"The ""big"" one",\r\n"Two\nlines",true',
    );
  });

  it("stops text from running as a formula, but keeps negative numbers", () => {
    expect(toCsv(["a", "b"], [["=1+1", -5]])).toBe("a,b\r\n'=1+1,-5");
    expect(toCsv(["a"], [["@SUM(A1,B1)"]])).toBe(`a\r\n"'@SUM(A1,B1)"`);
  });
});

describe("fetchAll", () => {
  const source = (total: number) => {
    const asked: Array<{ limit: number; offset: number }> = [];
    return {
      asked,
      fetch: async (page: { limit: number; offset: number }) => {
        asked.push(page);
        const items = Array.from({ length: Math.max(0, Math.min(page.limit, total - page.offset)) }, (_, i) => page.offset + i);
        return { items, total };
      },
    };
  };

  it("reads every page once", async () => {
    const s = source(450);
    const all = await fetchAll(s.fetch);
    expect(all.items).toEqual(Array.from({ length: 450 }, (_, i) => i));
    expect(s.asked.map((p) => p.offset)).toEqual([0, 200, 400]);
  });

  it("stops at the limit and still tells the real total", async () => {
    const all = await fetchAll(source(EXPORT_LIMIT + 10).fetch);
    expect(all.items).toHaveLength(EXPORT_LIMIT);
    expect(all.total).toBe(EXPORT_LIMIT + 10);
  });

  it("doesn’t loop when rows vanish while it reads", async () => {
    const all = await fetchAll(async ({ offset }) => ({ items: offset === 0 ? [1] : [], total: 5 }));
    expect(all.items).toEqual([1]);
  });
});
