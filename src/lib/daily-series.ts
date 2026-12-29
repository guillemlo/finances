import Big from "big.js";

import { computeFifo, type FifoLot, type FifoTrade } from "./fifo";

export type PricePoint = { holdingId: string; date: string; price: string; currency: string };
/** 1 `base` = `rate` EUR. */
export type FxPoint = { date: string; base: string; rate: string };
/** `flow`: diners posats menys retirats fins aquell dia: `value − flow` és el guany total. */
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
 * Lots, cost i diners posats a una data. Els diners posats són el cost del que es té menys el guany ja realitzat, i
 * així hi compten també els saldos d'obertura i els traspassos, que no són cap compra però tampoc cap guany.
 */
export function basisAt(trades: FifoTrade[], date: string, holdingId?: string): { lots: FifoLot[]; cost: string; flow: string } {
  const past = trades.filter((t) => t.date <= date);
  const fifo = computeFifo(past);
  const holdingOf = new Map(past.map((t) => [t.id, t.holdingId]));
  const lots = fifo.lots.filter((l) => !holdingId || l.holdingId === holdingId);
  const cost = lots.reduce((sum, l) => sum.plus(l.remainingCostEur), new Big(0));
  const realized = fifo.disposals
    .filter((d) => !holdingId || holdingOf.get(d.sellTradeId) === holdingId)
    .reduce((sum, d) => sum.plus(d.gainEur), new Big(0));
  return { lots, cost: cost.toFixed(2), flow: cost.minus(realized).toFixed(2) };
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
  type Held = { quantity: Big; cost: Big };
  type State = { held: Map<string, Held>; flow: string };
  const states = new Map<string, State>();
  const stateAt = (date: string) => {
    const key = atOrBefore(tradeDates, date)?.date;
    if (!key) return { held: new Map(), flow: "0.00" } satisfies State;
    const known = states.get(key);
    if (known) return known;
    const held = new Map<string, Held>();
    const { lots, flow } = basisAt(trades, key, holdingId);
    for (const lot of lots) {
      if (new Big(lot.remainingQty).lte(0)) continue;
      const before = held.get(lot.holdingId) ?? { quantity: new Big(0), cost: new Big(0) };
      held.set(lot.holdingId, { quantity: before.quantity.plus(lot.remainingQty), cost: before.cost.plus(lot.remainingCostEur) });
    }
    const state = { held, flow };
    states.set(key, state);
    return state;
  };

  let points: SeriesPoint[] = [];
  for (let day = first; day <= last; day++) {
    const date = isoOf(day);
    let value = new Big(0);
    let cost = new Big(0);
    let known = true;
    const state = stateAt(date);
    for (const held of state.held.values()) cost = cost.plus(held.cost);
    for (const [id, held] of state.held) {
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
    if (known) points.push({ date, value: value.toFixed(2), cost: cost.toFixed(2), flow: state.flow });
    else points = [];
  }
  return points;
}
