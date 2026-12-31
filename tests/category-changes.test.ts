import { describe, expect, test } from "vitest";

import { comparablePeriod, topChanges } from "@/lib/category-changes";

describe("mateix tros de tots dos anys", () => {
  test("l'any en curs, fins avui inclòs; un any tancat, sencer", () => {
    expect(comparablePeriod(2026, "2026-03-15", 1)).toEqual({ start: "2026-01-01", end: "2026-03-16", prevStart: "2025-01-01", prevEnd: "2025-03-16" });
    expect(comparablePeriod(2026, "2026-12-31", 1)).toEqual({ start: "2026-01-01", end: "2027-01-01", prevStart: "2025-01-01", prevEnd: "2026-01-01" });
    expect(comparablePeriod(2025, "2026-03-15", 1)).toEqual({ start: "2025-01-01", end: "2026-01-01", prevStart: "2024-01-01", prevEnd: "2025-01-01" });
  });
  test("anys de traspàs", () => {
    expect(comparablePeriod(2028, "2028-02-28", 1)).toMatchObject({ end: "2028-02-29", prevEnd: "2027-03-01" });
    expect(comparablePeriod(2028, "2028-02-29", 1)).toMatchObject({ end: "2028-03-01", prevEnd: "2027-03-01" });
  });
  test("si l'any anterior comença més tard, tots dos des d'aquell mes", () => {
    expect(comparablePeriod(2026, "2026-12-31", 6)).toMatchObject({ start: "2026-06-01", prevStart: "2025-06-01" });
    expect(comparablePeriod(2026, "2026-03-15", 6)).toBeNull();
  });
});

test("les que més canvien, de més a menys, sense les que no es mouen", () => {
  const c = (name: string, current: string, previous: string) => ({ id: name, name, icon: null, color: null, budget: null, current, previous });
  const items = [c("igual", "10.00", "10.40"), c("poc", "15.00", "10.00"), c("menys", "0.00", "300.00"), c("més", "900.00", "100.00"), c("nova", "50.00", "0.00")];
  expect(topChanges(items, 3).map((x) => [x.name, x.delta])).toEqual([["més", "800.00"], ["nova", "50.00"], ["menys", "-300.00"]]);
  expect(topChanges(items, 9).map((x) => x.name)).toEqual(["més", "nova", "poc", "menys"]);
});
