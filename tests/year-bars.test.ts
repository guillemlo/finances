import { expect, test } from "vitest";

import { labelsFit, longestYear, yearBar } from "@/lib/year-bars";

const good = { income: "20000.00", expense: "-15000.00", saved: "5000.00" };
const bad = { income: "10000.00", expense: "-12000.00", saved: "-2000.00" };

test("la barra fa els ingressos: el gastat i l'estalvi", () => {
  expect(yearBar(good, longestYear([good, bad]))).toEqual({ over: false, spent: 75, rest: 25 });
});

test("si es gasta més del que s'ingressa, fa les despeses i la resta és el que passa de més", () => {
  expect(yearBar(bad, longestYear([good, bad]))).toEqual({ over: true, spent: 50, rest: 10 });
  expect(longestYear([bad])).toBe(12000);
});

test("sense cap import no hi ha barra", () => {
  expect(yearBar({ income: "0.00", expense: "0.00", saved: "0.00" }, 0)).toEqual({ over: false, spent: 0, rest: 0 });
});

test("els imports només van a dins si hi caben tots dos", () => {
  expect(labelsFit({ over: false, spent: 70, rest: 30 }, "15.638 €", "6.562 €", 288)).toBe(true);
  expect(labelsFit({ over: false, spent: 97, rest: 3 }, "21.500 €", "700 €", 288)).toBe(false);
  expect(labelsFit({ over: true, spent: 50, rest: 50 }, "12.000 €", "−2.000 €", 288)).toBe(false);
});
