import { describe, expect, test } from "vitest";

import { tradeTiming } from "@/lib/trade-timing";

const points = [
  { date: "2026-01-02", value: "110" },
  { date: "2026-01-05", value: "100" },
  { date: "2026-01-06", value: "150" },
  { date: "2026-01-07", value: "200" },
  { date: "2026-01-08", value: "180" },
];

describe("compres i vendes al gràfic de preus", () => {
  test("distància al mínim i al màxim, i mitjana per quantitat", () => {
    const t = tradeTiming(points, [
      { date: "2026-01-02", side: "buy", quantity: "3" },
      { date: "2026-01-06", side: "buy", quantity: "1" },
      { date: "2026-01-08", side: "sell", quantity: "2" },
    ])!;
    expect(t.marks.map((m) => [m.index, m.side, Math.round(m.pct)])).toEqual([[0, "buy", 10], [2, "buy", 50], [4, "sell", 10]]);
    expect([t.low, t.high]).toEqual([1, 3]);
    expect(t.buyPct).toBeCloseTo(20);
    expect(t.sellPct).toBeCloseTo(10);
  });

  test("cap de setmana, mateix dia i operacions d'abans del gràfic", () => {
    const t = tradeTiming(points, [
      { date: "2025-12-01", side: "buy", quantity: "9" },
      { date: "2026-01-04", side: "buy", quantity: "1" },
      { date: "2026-01-02", side: "buy", quantity: "0.5" },
    ])!;
    expect(t.marks).toHaveLength(1);
    expect(t.marks[0]).toMatchObject({ index: 0, quantity: "1.5" });
    expect(t.sellPct).toBeNull();
  });

  test("en un gràfic de guanys, un dia en negatiu també porta la seva marca", () => {
    const gains = [{ date: "2026-01-02", value: "5" }, { date: "2026-01-05", value: "-3" }, { date: "2026-01-06", value: "0" }];
    const t = tradeTiming(gains, [{ date: "2026-01-05", side: "buy", quantity: "1" }, { date: "2026-01-06", side: "sell", quantity: "1" }])!;
    expect(t.marks.map((m) => m.index)).toEqual([1, 2]);
  });

  test("sense prou preus no hi ha res a dir", () => {
    expect(tradeTiming([points[0], { date: "2026-01-03", value: null }], [])).toBeNull();
  });
});
