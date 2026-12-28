/**
 * Càlculs orientatius de l'impost israelià sobre guanys de valors i rendiments del capital d'un particular resident.
 * No substitueixen la declaració. Tot amb big.js (mai float) i en xéquels.
 *
 * Normes aplicades (PwC Tax Summaries, Israel, revisat el 28/12/2026; art. 88 i 92 de l'Income Tax Ordinance):
 * - 25 % del guany REAL. En un valor en divisa estrangera, l'«índex» és el canvi d'aquella divisa: el que s'ha guanyat
 *   només perquè la divisa ha pujat no tributa, i el que s'ha perdut només perquè ha baixat no es pot compensar.
 * - Les pèrdues de l'any es compensen amb guanys i amb interessos i dividends del mateix any; el que sobra passa als
 *   anys següents sense límit de temps, però ja només contra guanys.
 * - Recàrrec (mas yesef) sobre el que passa del llindar: 3 %, i 2 % més per a rendes del capital des del 2025.
 * Queden fora: participacions del 10 % o més (30 %), interessos al 15 %, compres d'abans del 2003, l'índex de preus
 * dels valors en xéquels i l'exempció dels nouvinguts.
 */
import Big from "big.js";

import type { YearInput, YearResult } from "./tax";

const RATE = 25;
export const SURTAX_FROM = 721_560;
/** Recàrrec sobre rendes del capital. Abans del 2024 el llindar era un altre: no s'estima. */
const surtaxRate = (year: number) => (year >= 2025 ? 5 : year === 2024 ? 3 : 0);

/** Canvi d'una divisa a xéquels en una data; null si no se sap. */
export type ToIls = (currency: string, date: string) => string | null;
export type IsraelSale = { proceeds: string; cost: string; nominal: string; real: string };

/** Venda d'un lot en xéquels. `proceeds` i `cost` arriben en `base`, la divisa en què l'usuari desa els imports. */
export function israelSale(
  sale: { proceeds: string; cost: string; currency: string; buyDate: string; sellDate: string },
  base: string,
  toIls: ToIls,
): IsraelSale | null {
  const [baseBuy, baseSell, ownBuy, ownSell] = [
    toIls(base, sale.buyDate),
    toIls(base, sale.sellDate),
    toIls(sale.currency, sale.buyDate),
    toIls(sale.currency, sale.sellDate),
  ];
  if (!baseBuy || !baseSell || !ownBuy || !ownSell || new Big(ownBuy).lte(0)) return null;
  const proceeds = new Big(sale.proceeds).times(baseSell);
  const cost = new Big(sale.cost).times(baseBuy);
  const nominal = proceeds.minus(cost);
  // El cost, actualitzat amb el canvi de la divisa del valor entre la compra i la venda.
  const indexed = proceeds.minus(cost.times(ownSell).div(ownBuy));
  // Compta el més petit dels dos; si un és guany i l'altre pèrdua, tot ve de la divisa i no compta res.
  const real = nominal.times(indexed).lte(0) ? new Big(0) : nominal.abs().lt(indexed.abs()) ? nominal : indexed;
  return { proceeds: proceeds.toFixed(2), cost: cost.toFixed(2), nominal: nominal.toFixed(2), real: real.toFixed(2) };
}

/** Impost sobre una base positiva de rendes del capital. */
export function israelTax(base: string, year: number): { tax: string; surtax: string } {
  const b = new Big(base);
  if (b.lte(0)) return { tax: "0.00", surtax: "0.00" };
  const over = b.minus(SURTAX_FROM);
  const surtax = over.gt(0) ? over.times(surtaxRate(year)).div(100) : new Big(0);
  return { tax: b.times(RATE).div(100).plus(surtax).toFixed(2), surtax: surtax.toFixed(2) };
}

/** Compensació de pèrdues any rere any. Tots els anys compten: la residència, la decideix qui mira la pestanya. */
export function compensateIsrael(years: YearInput[]): Array<YearResult & { surtax: string }> {
  let pending: Array<{ year: number; amount: Big }> = [];
  return [...years]
    .sort((a, b) => a.year - b.year)
    .map((y) => {
      const net = new Big(y.net);
      const interest = new Big(y.interest).lt(0) ? new Big(0) : new Big(y.interest);
      let gains = net.gt(0) ? net : new Big(0);
      let carried = new Big(0);
      for (const p of pending) {
        const used = p.amount.lt(gains) ? p.amount : gains;
        p.amount = p.amount.minus(used);
        gains = gains.minus(used);
        carried = carried.plus(used);
      }
      const loss = net.lt(0) ? net.abs() : new Big(0);
      const offset = loss.lt(interest) ? loss : interest;
      if (loss.gt(offset)) pending.push({ year: y.year, amount: loss.minus(offset) });
      pending = pending.filter((p) => p.amount.gt(0));
      const base = gains.plus(interest).minus(offset).toFixed(2);
      return {
        ...y,
        carriedApplied: carried.toFixed(2),
        offsetAgainstInterest: offset.toFixed(2),
        base,
        ...israelTax(base, y.year),
        pending: pending.map((p) => ({ year: p.year, amount: p.amount.toFixed(2), expires: null })),
      };
    });
}
