import Big from "big.js";

export type TradeMark = { date: string; side: "buy" | "sell"; quantity: string };
/** `index`: punt del gràfic on va. `at`: on cau el preu entre el mínim (0) i el màxim (100) del període. */
export type PlacedMark = TradeMark & { index: number; at: number };
export type TradeTiming = { marks: PlacedMark[]; low: number; high: number; buy: number | null; sell: number | null };

export type Zone = "low" | "mid" | "high";
export const zoneOf = (at: number): Zone => (at <= 25 ? "low" : at >= 75 ? "high" : "mid");
/** Comprar a prop del mínim i vendre a prop del màxim és bo; al revés, dolent. */
export const verdict = (side: TradeMark["side"], zone: Zone) => (zone === "mid" ? "neutral" : (side === "buy") === (zone === "low") ? "good" : "bad");

/**
 * Situa les compres i les vendes al gràfic de preus i diu en quin punt van caure entre el mínim i el màxim de `points`
 * (els punts que es veuen, per data). És la mesura habitual (rang de 52 setmanes, «entry efficiency»): va de 0 a 100,
 * mentre que un percentatge sobre el mínim no té sostre i no diu si la compra va ser bona. El preu és el tancament del dia, o l'últim anterior si aquell dia no cotitzava.
 * Les del mateix dia i tipus s'ajunten, i les d'abans del primer punt no hi surten. Les mitjanes, per quantitat.
 */
export function tradeTiming(points: Array<{ date: string; value: string | null }>, trades: TradeMark[]): TradeTiming | null {
  const known = points.flatMap((p, index) => (p.value !== null ? [{ index, date: p.date, price: new Big(p.value) }] : []));
  if (known.length < 2) return null;
  const low = known.reduce((a, b) => (b.price.lt(a.price) ? b : a));
  const high = known.reduce((a, b) => (b.price.gt(a.price) ? b : a));
  const range = high.price.minus(low.price);
  const position = (price: Big) => (range.eq(0) ? 50 : price.minus(low.price).div(range).times(100).toNumber());

  const merged = new Map<string, { mark: TradeMark; index: number; price: Big }>();
  for (const t of trades) {
    const at = known.findLast((k) => k.date <= t.date);
    if (!at) continue;
    const key = `${t.side} ${at.index}`;
    const same = merged.get(key);
    const quantity = new Big(t.quantity).plus(same?.mark.quantity ?? 0).toString();
    merged.set(key, { mark: { ...t, quantity }, index: at.index, price: at.price });
  }
  const placed = [...merged.values()].sort((a, b) => a.index - b.index);
  const average = (side: TradeMark["side"]) => {
    const own = placed.filter((p) => p.mark.side === side);
    const total = own.reduce((sum, p) => sum.plus(p.mark.quantity), new Big(0));
    return total.gt(0) ? position(own.reduce((sum, p) => sum.plus(p.price.times(p.mark.quantity)), new Big(0)).div(total)) : null;
  };
  return {
    marks: placed.map((p) => ({ ...p.mark, index: p.index, at: position(p.price) })),
    low: low.index,
    high: high.index,
    buy: average("buy"),
    sell: average("sell"),
  };
}
