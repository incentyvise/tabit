import { describe, expect, test } from "vitest";
import { parseCsvFile, validateRow } from "./csv-import";
import { fileNameFromDisposition } from "./data-export";

// What the API's per-tab export writes (see packages/services/src/export.ts).
const exported =
  "\uFEFFDate,Description,Category,Cost,Currency,Ana,Bob,Cy\r\n" +
  '2026-03-01,"Dinner, with ""wine""",General,90.00,EUR,60.00,-30.00,-30.00\r\n' +
  "2026-03-05,Bob paid Ana,Payment,30.00,EUR,-30.00,30.00,0.00\r\n" +
  "\r\n" +
  ",Total balance,,,EUR,30.00,0.00,-30.00\r\n";

describe("Tab It's own CSV export", () => {
  const parsed = parseCsvFile(exported);
  const mapping = { Ana: "ana", Bob: "bob", Cy: "cy" };

  test("imports back with the existing Splitwise importer", () => {
    expect(parsed.errors).toEqual([]);
    expect(parsed.memberColumns).toEqual(["Ana", "Bob", "Cy"]);
    expect(parsed.rows).toHaveLength(2);
  });

  test("keeps who paid and who owes", () => {
    const dinner = validateRow(parsed.rows[0]!, mapping);
    expect(dinner).toMatchObject({ valid: true, payerUserId: "ana" });
    expect(dinner.splits).toEqual(
      expect.arrayContaining([
        { userId: "ana", amount: 30 },
        { userId: "bob", amount: 30 },
        { userId: "cy", amount: 30 },
      ]),
    );
    const payment = validateRow(parsed.rows[1]!, mapping);
    expect(payment).toMatchObject({ valid: true, payerUserId: "bob", splits: [{ userId: "ana", amount: 30 }] });
  });
});

describe("fileNameFromDisposition", () => {
  test("prefers the UTF-8 name", () => {
    expect(
      fileNameFromDisposition(
        `attachment; filename="tabit-caf_-2026.csv"; filename*=UTF-8''tabit-caf%C3%A9-2026.csv`,
        "x.csv",
      ),
    ).toBe("tabit-café-2026.csv");
  });

  test("falls back to the plain name, then the default", () => {
    expect(fileNameFromDisposition('attachment; filename="a.zip"', "x.zip")).toBe("a.zip");
    expect(fileNameFromDisposition(null, "x.zip")).toBe("x.zip");
  });
});
