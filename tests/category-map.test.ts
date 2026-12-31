import { describe, expect, test } from "vitest";

import { bestLayout, mapBlocks, mapLayout } from "@/lib/category-map";
import { textWidth } from "@/lib/text-width";

const c = (name: string, amount: string) => ({ id: name, name, icon: null, color: null, amount });

describe("blocs", () => {
  test("de més a menys, sense zeros ni devolucions, i les petites juntes", () => {
    const blocks = mapBlocks([c("poc", "2.00"), c("a", "30.00"), c("zero", "0"), c("retorn", "-5.00"), c("b", "65.10"), c("menys", "1.00"), c("gens", "1.90")], "La resta");
    expect(blocks.map((b) => [b.name, b.amount])).toEqual([["b", "65.10"], ["a", "30.00"], ["La resta", "4.90"]]);
    expect(blocks.at(-1)!.items!.map((x) => x.name)).toEqual(["poc", "gens", "menys"]);
  });
  test("si les petites no fan un bloc llegible, s'hi afegeix la següent", () => {
    expect(mapBlocks([c("a", "90"), c("b", "9"), c("c", "0.5"), c("d", "0.5")], "R").map((b) => b.amount)).toEqual(["90", "10.00"]);
  });
  test("una de petita sola conserva el nom; sense despesa no hi ha res", () => {
    expect(mapBlocks([c("a", "99"), c("b", "1")], "R").map((b) => b.name)).toEqual(["a", "b"]);
    expect(mapBlocks([c("a", "0")], "R")).toEqual([]);
  });
  test("moltes categories: set blocs i la resta", () => {
    expect(mapBlocks(Array.from({ length: 12 }, (_, i) => c(`c${i}`, "10")), "R").map((b) => b.name)).toEqual(["c0", "c1", "c2", "c3", "c4", "c5", "c6", "R"]);
  });
});

describe("repartiment", () => {
  test.each([[[1]], [[0.56, 0.14, 0.12, 0.09, 0.05, 0.04]], [[0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125]], [[0.99, 0.01]], [[0.3, 0.25, 0.2, 0.15, 0.1]]])("omple tot el rectangle i cada bloc es pot llegir: %j", (shares) => {
    const rects = mapLayout(shares, 335 / 300);
    expect(rects.reduce((sum, r) => sum + r.w * r.h, 0)).toBeCloseTo(10000, 4);
    for (const [i, r] of rects.entries()) {
      expect(Math.min((r.w / 100) * 335, (r.h / 100) * 300)).toBeGreaterThanOrEqual(59.9);
      expect(r.x + r.w).toBeLessThanOrEqual(100.0001);
      expect(r.y + r.h).toBeLessThanOrEqual(100.0001);
      for (const o of rects.slice(i + 1)) expect(Math.min(r.x + r.w, o.x + o.w) - Math.max(r.x, o.x) < 1e-6 || Math.min(r.y + r.h, o.y + o.h) - Math.max(r.y, o.y) < 1e-6).toBe(true);
    }
  });
});

test("si un nom no hi cap, es busca una distribució on hi càpiguen tots", () => {
  const shares = [0.27, 0.23, 0.18, 0.15, 0.075, 0.07, 0.025];
  const needs = [60, 80, 60, 50, 95, 110, 60];
  const misfits = (sizes: { w: number; h: number }[]) => sizes.filter((s, i) => s.w < needs[i] - 0.01 || s.h < 50).length;
  const px = (rects: { w: number; h: number }[]) => rects.map((r) => ({ w: (r.w / 100) * 320, h: (r.h / 100) * 253 }));
  expect(misfits(px(mapLayout(shares, 320 / 253)))).toBeGreaterThan(0);
  const best = bestLayout(shares, 320, 253, needs, misfits);
  expect(misfits(px(best))).toBe(0);
  expect(best.reduce((sum, r) => sum + r.w * r.h, 0)).toBeCloseTo(10000, 4);
  expect(textWidth("Subscripcions", 13)).toBeGreaterThan(80);
});
