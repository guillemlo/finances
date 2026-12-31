import type { CategorySpend } from "./data";
import { abs, descending, gt, isZero, sub } from "./decimal";
import { addDays } from "./format";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * El mateix tros d'un any i de l'anterior: l'any en curs, només fins avui; si l'any anterior no té dades des del gener,
 * tots dos des del primer mes que en té. Null si encara no hi ha res a comparar.
 */
export function comparablePeriod(year: number, today: string, prevFirstMonth: number) {
  const current = Number(today.slice(0, 4)) === year;
  const from = `-${pad(prevFirstMonth)}-01`;
  const start = `${year}${from}`;
  const end = current ? addDays(today, 1) : `${year + 1}-01-01`;
  if (start >= end) return null;
  // El 28 de febrer d'un any de traspàs acaba el 29, que l'any anterior no existeix.
  const prevEnd = `${Number(end.slice(0, 4)) - 1}${end.slice(4)}`.replace("-02-29", "-03-01");
  return { start, end, prevStart: `${year - 1}${from}`, prevEnd };
}

/** Les categories que més han canviat, de la que més ha pujat a la que més ha baixat. Menys d'una unitat no compta. */
export function topChanges(items: CategorySpend[], limit: number) {
  return items
    .map((c) => ({ ...c, delta: sub(c.current, c.previous) }))
    .filter((c) => !isZero(c.delta) && !gt("1", abs(c.delta)))
    .sort((a, b) => descending(abs(a.delta), abs(b.delta)))
    .slice(0, limit)
    .sort((a, b) => descending(a.delta, b.delta));
}
