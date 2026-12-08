import { describe, expect, it } from "vitest";
import { packRows, unpackRows, type ScreenerRows } from "@/lib/trends/screener";

describe("packRows", () => {
  it("round-trips rows, rounding numbers to 2 decimals", () => {
    const r = {
      asOfMs: 1,
      day: "2026-12-04",
      rows: [{ universeId: 10563114921, name: "A", subgenre: null, cur7: 704649.123456, earningEffRank: 6.333333, stage: "growing" }],
    } as unknown as ScreenerRows;
    const back = unpackRows(JSON.parse(JSON.stringify(packRows(r))));
    expect(back.rows[0]).toEqual({ universeId: 10563114921, name: "A", subgenre: null, cur7: 704649.12, earningEffRank: 6.33, stage: "growing" });
    expect(back.day).toBe("2026-12-04");
  });
});
