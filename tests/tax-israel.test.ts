import { describe, expect, test } from "vitest";

import { compensateIsrael, israelSale, israelTax, type ToIls } from "@/lib/tax-israel";

const rates: Record<string, Record<string, string>> = {
  "2024-01-10": { USD: "3.5", EUR: "4", ILS: "1" },
  "2025-01-10": { USD: "4", EUR: "4", ILS: "1" },
  "2026-01-10": { USD: "3", EUR: "3.6", ILS: "1" },
};
const toIls: ToIls = (currency, date) => rates[date]?.[currency] ?? null;
const sale = (proceeds: string, cost: string, currency: string, buyDate: string, sellDate: string, base = "ILS") =>
  israelSale({ proceeds, cost, currency, buyDate, sellDate }, base, toIls);

describe("guany real", () => {
  test("el que ve de la pujada de la divisa no compta", () => {
    // 100 USD a 3,5 = 350 ₪; venut per 150 USD a 4 = 600 ₪. Guany nominal 250; real, 50 USD × 4 = 200.
    expect(sale("600", "350", "USD", "2024-01-10", "2025-01-10")).toMatchObject({ nominal: "250.00", real: "200.00" });
    // El valor no s'ha mogut: tot és divisa.
    expect(sale("400", "350", "USD", "2024-01-10", "2025-01-10")).toMatchObject({ nominal: "50.00", real: "0.00" });
  });
  test("una pèrdua que ve només de la divisa no es pot compensar", () => {
    // 100 USD a 4 = 400 ₪; venut per 110 USD a 3 = 330 ₪: el valor ha pujat i la divisa ha baixat.
    expect(sale("330", "400", "USD", "2025-01-10", "2026-01-10")).toMatchObject({ nominal: "-70.00", real: "0.00" });
    // Venut per 90 USD = 270 ₪: de la pèrdua de 130, només 30 són del valor.
    expect(sale("270", "400", "USD", "2025-01-10", "2026-01-10")).toMatchObject({ nominal: "-130.00", real: "-30.00" });
    // Divisa amunt i valor avall: la pèrdua és la nominal, no la inflada per l'índex.
    expect(sale("320", "350", "USD", "2024-01-10", "2025-01-10")).toMatchObject({ real: "-30.00" });
  });
  test("si els imports es desen en euros, es passen a xéquels amb el canvi de cada dia", () => {
    expect(sale("150", "100", "EUR", "2025-01-10", "2026-01-10", "EUR")).toEqual({ proceeds: "540.00", cost: "400.00", nominal: "140.00", real: "140.00" });
    expect(sale("150", "100", "EUR", "2023-01-10", "2026-01-10", "EUR")).toBeNull();
  });
});

describe("impost i compensació", () => {
  const year = (y: number, net: string, interest: string) => ({ year: y, regime: "irpf" as const, net, interest });
  test("25 % i recàrrec per sobre del llindar", () => {
    expect(israelTax("1000", 2026)).toEqual({ tax: "250.00", surtax: "0.00" });
    expect(israelTax("721660", 2026)).toEqual({ tax: "180420.00", surtax: "5.00" });
    expect(israelTax("721660", 2024).surtax).toBe("3.00");
    expect(israelTax("-5", 2026).tax).toBe("0.00");
  });
  test("la pèrdua resta tots els interessos de l'any i la resta passa endavant, només contra guanys i sense caducar", () => {
    const [a, b, c] = compensateIsrael([year(2026, "500", "0"), year(2018, "-1000", "300"), year(2019, "0", "400")]);
    expect(a).toMatchObject({ year: 2018, offsetAgainstInterest: "300.00", base: "0.00", tax: "0.00", pending: [{ year: 2018, amount: "700.00", expires: null }] });
    expect(b).toMatchObject({ year: 2019, base: "400.00", tax: "100.00" });
    expect(c).toMatchObject({ year: 2026, carriedApplied: "500.00", base: "0.00", pending: [{ year: 2018, amount: "200.00", expires: null }] });
  });
});
