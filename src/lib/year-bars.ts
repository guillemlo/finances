import { abs, isNegative } from "./decimal";
import { textWidth } from "./text-width";

/**
 * Barra d'un any, en percentatges de l'amplada: tan llarga com els ingressos (o les despeses, si són més), partida
 * entre el que s'ha gastat i el que n'ha quedat o el que s'ha gastat de més. `max` és l'any més llarg.
 */
export function yearBar(year: { income: string; expense: string; saved: string }, max: number) {
  const over = isNegative(year.saved);
  const share = (amount: string) => (max > 0 ? (Math.abs(Number(amount)) / max) * 100 : 0);
  return { over, spent: share(over ? year.income : year.expense), rest: share(year.saved) };
}

/** L'any més llarg: el màxim entre ingressos i despeses de tots. */
export const longestYear = (years: { income: string; expense: string }[]) =>
  Math.max(0, ...years.flatMap((y) => [Number(y.income), Number(abs(y.expense))]));

/** Si els dos imports hi caben a dins, en una barra de `width` píxels; si no, van a sota. */
export function labelsFit(bar: { over: boolean; spent: number; rest: number }, spent: string, rest: string, width: number): boolean {
  const room = (share: number) => (share / 100) * width - 24;
  return !bar.over && textWidth(spent, 14) <= room(bar.spent) && textWidth(rest, 14) <= room(bar.rest);
}
