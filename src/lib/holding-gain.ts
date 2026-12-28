import Big from "big.js";

/** Lot obert amb el tipus de canvi del dia de la compra (1 unitat de la divisa del producte = `fxAtBuy` de la base). */
export type GainLot = { quantity: string; cost: string; fxAtBuy: string | null };
/** Guany latent en la divisa de l'usuari, separat en preu i divisa. Sempre sumen el total. */
export type GainSplit = { total: string; price: string; currency: string };

/**
 * Separa el guany latent entre el que ha fet el preu i el que ha fet el canvi de divisa:
 * - divisa: el que han guanyat o perdut els diners invertits (cost en la divisa del producte) pel canvi;
 * - preu: la resta, és a dir, el guany en la divisa del producte convertit al canvi d'avui.
 * Null si falta el tipus de canvi d'algun lot: val més no dir res que donar una xifra a mitges.
 */
export function splitGain(lots: GainLot[], price: string, fxNow: string): GainSplit | null {
  let total = new Big(0);
  let currency = new Big(0);
  for (const lot of lots) {
    if (lot.fxAtBuy === null || new Big(lot.fxAtBuy).lte(0)) return null;
    const localCost = new Big(lot.cost).div(lot.fxAtBuy);
    total = total.plus(new Big(lot.quantity).times(price).times(fxNow).minus(lot.cost));
    currency = currency.plus(localCost.times(new Big(fxNow).minus(lot.fxAtBuy)));
  }
  const t = total.round(2, Big.roundHalfUp);
  const c = currency.round(2, Big.roundHalfUp);
  return { total: t.toFixed(2), currency: c.toFixed(2), price: t.minus(c).toFixed(2) };
}
