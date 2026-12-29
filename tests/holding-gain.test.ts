import { describe, expect, it } from "vitest";

import { basisAt, buildDailySeries } from "@/lib/daily-series";
import type { FifoTrade } from "@/lib/fifo";
import { monthlyNeeded } from "@/lib/goal-pace";
import { splitGain } from "@/lib/holding-gain";
import { merchantLogo } from "@/lib/brands";
import { planEveningNotice } from "@/lib/notifications";
import { parseCoinbaseCandles } from "@/lib/prices/coinbase";

describe("splitGain", () => {
  it("separa preu i divisa i suma el total", () => {
    // 10 accions a 100 USD amb 1 USD = 0,90 € (900 €); ara 120 USD amb 1 USD = 0,85 € (1.020 €).
    const g = splitGain([{ quantity: "10", cost: "900", fxAtBuy: "0.9" }], "120", "0.85")!;
    expect(g).toEqual({ total: "120.00", currency: "-50.00", price: "170.00" });
  });
  it("en la mateixa divisa, tot és preu", () => {
    expect(splitGain([{ quantity: "2", cost: "100", fxAtBuy: "1" }], "60", "1")).toEqual({ total: "20.00", currency: "0.00", price: "20.00" });
  });
  it("sense el canvi d'algun lot no inventa res", () => {
    expect(splitGain([{ quantity: "1", cost: "10", fxAtBuy: null }], "12", "1")).toBeNull();
  });
});

const trade = (t: Partial<FifoTrade> & Pick<FifoTrade, "id" | "date" | "side" | "quantity" | "amountEur">): FifoTrade => ({ holdingId: "a", ...t });

describe("buildDailySeries", () => {
  const base = { fx: [], userCurrency: "EUR", today: "2026-03-05" };
  it("valor, cost i aportacions dia a dia", () => {
    const s = buildDailySeries({
      ...base,
      trades: [trade({ id: "1", date: "2026-03-01", side: "buy", quantity: "10", amountEur: "100" }), trade({ id: "2", date: "2026-03-04", side: "buy", quantity: "10", amountEur: "120" })],
      prices: [
        { holdingId: "a", date: "2026-03-01", price: "10", currency: "EUR" },
        { holdingId: "a", date: "2026-03-04", price: "12", currency: "EUR" },
      ],
    });
    expect(s).toHaveLength(5);
    expect(s[0]).toEqual({ date: "2026-03-01", value: "100.00", cost: "100.00", flow: "100.00" });
    expect(s[4]).toEqual({ date: "2026-03-05", value: "240.00", cost: "220.00", flow: "220.00" });
  });
  it("comença quan se sap el valor de tot", () => {
    const s = buildDailySeries({
      ...base,
      trades: [trade({ id: "1", date: "2026-03-01", side: "buy", quantity: "1", amountEur: "10" })],
      prices: [{ holdingId: "a", date: "2026-03-03", price: "11", currency: "EUR" }],
    });
    expect(s[0].date).toBe("2026-03-03");
  });
  it("sense cap preu compta el cost", () => {
    const s = buildDailySeries({ ...base, trades: [trade({ id: "1", date: "2026-03-04", side: "buy", quantity: "1", amountEur: "10" })], prices: [] });
    expect(s.at(-1)?.value).toBe("10.00");
  });
  it("un traspàs que entra a una posició no és guany", () => {
    const s = buildDailySeries({
      ...base,
      holdingId: "b",
      trades: [
        trade({ id: "1", date: "2026-03-01", side: "buy", quantity: "10", amountEur: "100" }),
        trade({ id: "2", date: "2026-03-03", side: "transfer_out", quantity: "10", amountEur: "0", transferGroupId: "g" }),
        trade({ id: "3", holdingId: "b", date: "2026-03-03", side: "transfer_in", quantity: "5", amountEur: "0", transferGroupId: "g" }),
      ],
      prices: [{ holdingId: "b", date: "2026-03-03", price: "20", currency: "EUR" }],
    });
    expect(s[0]).toEqual({ date: "2026-03-03", value: "100.00", cost: "100.00", flow: "100.00" });
  });
  it("el saldo d'obertura no és guany, i el guany inclou les vendes", () => {
    const s = buildDailySeries({
      ...base,
      trades: [
        trade({ id: "1", date: "2026-03-01", side: "transfer_in", quantity: "10", amountEur: "1000" }),
        trade({ id: "2", date: "2026-03-04", side: "sell", quantity: "5", amountEur: "600" }),
      ],
      prices: [{ holdingId: "a", date: "2026-03-01", price: "110", currency: "EUR" }],
    });
    // Abans de vendre: 1.100 − 1.000. Després: 50 del que queda + 100 de la venda.
    expect(s.map((p) => Number(p.value) - Number(p.flow))).toEqual([100, 100, 100, 150, 150]);
  });
  it("un traspàs entre fons no canvia els diners posats", () => {
    const trades = [
      trade({ id: "1", date: "2026-03-01", side: "transfer_in", quantity: "10", amountEur: "100" }),
      trade({ id: "2", date: "2026-03-03", side: "transfer_out", quantity: "10", amountEur: "0", transferGroupId: "g" }),
      trade({ id: "3", holdingId: "b", date: "2026-03-03", side: "transfer_in", quantity: "5", amountEur: "0", transferGroupId: "g" }),
    ];
    expect(basisAt(trades, "2026-03-05").flow).toBe("100.00");
    expect(basisAt(trades, "2026-03-05", "a").flow).toBe("0.00");
    expect(basisAt(trades, "2026-03-05", "b").flow).toBe("100.00");
  });
  it("converteix amb el canvi del dia", () => {
    const s = buildDailySeries({
      ...base,
      trades: [trade({ id: "1", date: "2026-03-04", side: "buy", quantity: "1", amountEur: "90" })],
      prices: [{ holdingId: "a", date: "2026-03-04", price: "100", currency: "USD" }],
      fx: [
        { date: "2026-03-04", base: "USD", rate: "0.9" },
        { date: "2026-03-05", base: "USD", rate: "0.8" },
      ],
    });
    expect(s.map((p) => p.value)).toEqual(["90.00", "80.00"]);
  });
});

describe("altres", () => {
  it("import mensual d'un objectiu", () => {
    expect(monthlyNeeded({ target: "1200", saved: "200", date: "2027-05-01" }, "2026-12-28")).toBe("200.00");
    expect(monthlyNeeded({ target: "100", saved: "100", date: "2027-05-01" }, "2026-12-28")).toBeNull();
  });
  it("logos: reconeix comerços sense confondre paraules corrents", () => {
    expect(merchantLogo("Mercadona Gràcia")).toContain("mercadona.es");
    expect(merchantLogo("Dia")).toContain("dia.es");
    expect(merchantLogo("Menú del dia")).toBeNull();
    expect(merchantLogo("Suc de mango")).toBeNull();
  });
  it("recordatori del vespre", () => {
    expect(planEveningNotice(0, "2026-12-28", "ca")).toBeNull();
    expect(planEveningNotice(null, "2026-12-28", "ca")).toBeNull();
    expect(planEveningNotice(1, "2026-12-28", "ca")?.key).toBe("vespre:2026-12-28");
    expect(planEveningNotice(5, "2026-12-28", "he")?.title).toContain("5");
    expect(planEveningNotice(16, "2026-12-28", "ca")).toBeNull();
    expect(planEveningNotice(21, "2026-12-28", "ca")).not.toBeNull();
  });
  it("espelmes de Coinbase", () => {
    expect(parseCoinbaseCandles([[1772323200, 1, 3, 2, 2.5, 10], ["x"]])).toEqual([{ date: "2026-03-01", price: "2.5" }]);
  });
});
