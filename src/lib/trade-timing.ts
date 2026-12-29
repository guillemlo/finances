import Big from "big.js";

export type TradeMark = { date: string; side: "buy" | "sell"; quantity: string };
/** `index`: punt del gràfic on va. `pct`: quant per sobre del mínim (compra) o per sota del màxim (venda) es va fer. */
export type PlacedMark = TradeMark & { index: number; pct: number };
export type TradeTiming = { marks: PlacedMark[]; low: number; high: number; buyPct: number | null; sellPct: number | null };

/**
 * Situa les compres i les vendes al gràfic de preus i diu com de lluny van quedar del mínim i del màxim de `points`
 * (els punts que es veuen, per data). El preu és el tancament del dia, o l'últim anterior si aquell dia no cotitzava.
 * Les del mateix dia i tipus s'ajunten, i les d'abans del primer punt no hi surten. Les mitjanes, per quantitat.
 */
export function tradeTiming(points: Array<{ date: string; value: string | null }>, trades: TradeMark[]): TradeTiming | null {
  const known = points.flatMap((p, index) => (p.value !== null ? [{ index, date: p.date, price: new Big(p.value) }] : []));
  if (known.length < 2) return null;
  const low = known.reduce((a, b) => (b.price.lt(a.price) ? b : a));
  const high = known.reduce((a, b) => (b.price.gt(a.price) ? b : a));
  // En un gràfic de guanys els punts poden ser zero o negatius: les marques hi van igual, però el percentatge no diu res.
  const distance = (side: TradeMark["side"], price: Big) =>
    low.price.lte(0) ? 0 : (side === "buy" ? price.div(low.price).minus(1) : new Big(1).minus(price.div(high.price))).times(100).toNumber();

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
    return total.gt(0) ? distance(side, own.reduce((sum, p) => sum.plus(p.price.times(p.mark.quantity)), new Big(0)).div(total)) : null;
  };
  return {
    marks: placed.map((p) => ({ ...p.mark, index: p.index, pct: distance(p.mark.side, p.price) })),
    low: low.index,
    high: high.index,
    buyPct: average("buy"),
    sellPct: average("sell"),
  };
}
