import Big from "big.js";

import { computeFifo, type FifoTrade } from "./fifo";

export type PricePoint = { holdingId: string; date: string; price: string; currency: string };
/** 1 `base` = `rate` EUR. */
export type FxPoint = { date: string; base: string; rate: string };
/** `flow`: diners posats menys diners retirats fins aquell dia (per separar aportacions de guanys). */
export type SeriesPoint = { date: string; value: string; cost: string; flow: string };

/** Dies que es pot arrossegar un preu abans de considerar que aquell dia no se sap el valor. */
const MAX_PRICE_AGE = 45;

const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
const isoOf = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);

/** Llista ordenada per data amb cerca de l'últim element d'aquell dia o anterior. */
function atOrBefore<T extends { date: string }>(list: T[] | undefined, date: string): T | null {
  if (!list) return null;
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].date <= date) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 ? list[lo - 1] : null;
}

function groupBy<T extends { date: string }>(items: T[], key: (item: T) => string) {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const list = map.get(key(item));
    if (list) list.push(item);
    else map.set(key(item), [item]);
  }
  for (const list of map.values()) list.sort((a, b) => a.date.localeCompare(b.date));
  return map;
}

/** Canvi d'una divisa a la de l'usuari en una data (l'últim publicat). Null si no se sap. */
export function fxLookup(fx: FxPoint[], userCurrency: string) {
  const byBase = groupBy(fx, (f) => f.base);
  const toEur = (currency: string, date: string) => (currency === "EUR" ? "1" : (atOrBefore(byBase.get(currency), date)?.rate ?? null));
  return (currency: string, date: string): string | null => {
    if (currency === userCurrency) return "1";
    const from = toEur(currency, date);
    const to = toEur(userCurrency, date);
    return from && to ? new Big(from).div(to).toString() : null;
  };
}

/**
 * Valor i cost, dia a dia, de la cartera o d'una sola posició (`holdingId`), a partir de les operacions, l'històric
 * de preus i els tipus de canvi. Una posició que encara no té cap preu compta pel seu cost. La sèrie comença el
 * primer dia a partir del qual se sap el valor de tot el que hi havia: abans, el gràfic seria inventat.
 */
export function buildDailySeries(input: {
  trades: FifoTrade[];
  prices: PricePoint[];
  fx: FxPoint[];
  userCurrency: string;
  today: string;
  holdingId?: string;
  maxDays?: number;
}): SeriesPoint[] {
  const { trades, today, holdingId } = input;
  const own = trades.filter((t) => t.date <= today && (!holdingId || t.holdingId === holdingId));
  if (own.length === 0) return [];
  const prices = groupBy(input.prices, (p) => p.holdingId);
  const fxAt = fxLookup(input.fx, input.userCurrency);
  const last = dayNumber(today);
  const first = Math.max(dayNumber(own.reduce((min, t) => (t.date < min ? t.date : min), today)), last - (input.maxDays ?? 1830));

  // L'estat (participacions i cost FIFO) només canvia els dies amb operacions.
  const tradeDates = [...new Set(trades.map((t) => t.date))].sort().map((date) => ({ date }));
  /** Dies amb un traspàs de la posició: el cost que entra o surt no és cap guany. */
  const transferDates = new Set(holdingId ? own.filter((t) => t.side.startsWith("transfer")).map((t) => t.date) : []);
  type Held = { quantity: Big; cost: Big };
  const states = new Map<string, Map<string, Held>>();
  const stateAt = (date: string) => {
    const key = atOrBefore(tradeDates, date)?.date;
    if (!key) return new Map<string, Held>();
    const known = states.get(key);
    if (known) return known;
    const state = new Map<string, Held>();
    for (const lot of computeFifo(trades.filter((t) => t.date <= key)).lots) {
      if ((holdingId && lot.holdingId !== holdingId) || new Big(lot.remainingQty).lte(0)) continue;
      const held = state.get(lot.holdingId) ?? { quantity: new Big(0), cost: new Big(0) };
      state.set(lot.holdingId, { quantity: held.quantity.plus(lot.remainingQty), cost: held.cost.plus(lot.remainingCostEur) });
    }
    states.set(key, state);
    return state;
  };

  const flows = own
    .filter((t) => t.side === "buy" || t.side === "sell" || t.side === "rights_sale")
    .sort((a, b) => a.date.localeCompare(b.date));
  let flow = new Big(0);
  let nextFlow = 0;

  let previousCost = new Big(0);
  let points: SeriesPoint[] = [];
  for (let day = first; day <= last; day++) {
    const date = isoOf(day);
    let traded = new Big(0);
    for (; nextFlow < flows.length && flows[nextFlow].date <= date; nextFlow++) {
      const t = flows[nextFlow];
      flow = t.side === "buy" ? flow.plus(t.amountEur) : flow.minus(t.amountEur);
      if (t.date === date && t.side === "buy") traded = traded.plus(t.amountEur);
    }
    let value = new Big(0);
    let cost = new Big(0);
    let known = true;
    const state = stateAt(date);
    for (const held of state.values()) cost = cost.plus(held.cost);
    if (transferDates.has(date)) flow = flow.plus(cost.minus(previousCost).minus(traded));
    previousCost = cost;
    for (const [id, held] of state) {
      const history = prices.get(id);
      if (!history) {
        value = value.plus(held.cost);
        continue;
      }
      const price = atOrBefore(history, date);
      const rate = price && fxAt(price.currency, date);
      if (!price || !rate || (day < last && day - dayNumber(price.date) > MAX_PRICE_AGE)) {
        known = false;
        break;
      }
      value = value.plus(held.quantity.times(price.price).times(rate));
    }
    if (known) points.push({ date, value: value.toFixed(2), cost: cost.toFixed(2), flow: flow.toFixed(2) });
    else points = [];
  }
  return points;
}
