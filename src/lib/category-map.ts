import { add, descending, gt, percent, ratio } from "./decimal";

export type MapItem = { id: string; name: string; icon: string | null; color: string | null; amount: string };
export type MapBlock = MapItem & { /** Part del mapa on surt. */ share: number; /** Del total de la despesa. */ percent: number; /** Les que van juntes en aquest bloc. */ items?: MapBlock[] };
export type Rect = { x: number; y: number; w: number; h: number };

/** Un bloc més petit que això (part del total) no deixa lloc per al nom i l'import. */
const MIN_SHARE = 0.04;
/** Costat mínim d'un bloc, en alçades del mapa: més estret, l'import es tallaria. */
const MIN_SIDE = 0.2;

/** Llargades proporcionals que sumen `side`, cap de més curta que el seu mínim si hi caben totes. */
function lengths(row: number[], side: number, mins: number[] = row.map(() => MIN_SIDE)) {
  const sum = row.reduce((a, b) => a + b, 0);
  const minSum = mins.reduce((a, b) => a + b, 0);
  const min = mins.map((m) => m * Math.min(1, side / minSum));
  const extra = row.map((a, i) => Math.max(0, (a / sum) * side - min[i]));
  const extraSum = extra.reduce((a, b) => a + b, 0);
  const left = Math.max(0, side - minSum);
  return extra.map((e, i) => min[i] + (extraSum > 0 ? (e / extraSum) * left : left / row.length));
}

/** Blocs de més a menys; les categories massa petites per llegir-les van juntes a l'últim. Una devolució neta no es pot dibuixar. */
export function mapBlocks(items: MapItem[], restName: string, max = 7): MapBlock[] {
  const positive = items.filter((c) => gt(c.amount, "0")).sort((a, b) => descending(a.amount, b.amount));
  const total = add(...positive.map((c) => c.amount));
  const all = positive.map((c) => ({ ...c, share: ratio(c.amount, total), percent: percent(c.amount, total) ?? 0 }));
  let cut = all.filter((c, i) => i < max && c.share >= MIN_SHARE).length;
  // Si les petites no arriben a fer un bloc llegible, s'hi afegeix la següent; i una de sola no necessita grup.
  const restShare = () => all.slice(cut).reduce((sum, c) => sum + c.share, 0);
  while (cut > 1 && cut < all.length && all.length - cut > 1 && restShare() < MIN_SHARE) cut--;
  const rest = all.slice(cut);
  if (rest.length < 2) return all;
  const amount = add(...rest.map((c) => c.amount));
  return [...all.slice(0, cut), { id: "rest", name: restName, icon: "tag", color: "stone", amount, share: ratio(amount, total), percent: percent(amount, total) ?? 0, items: rest.map((c) => ({ ...c, share: ratio(c.amount, amount) })) }];
}

/**
 * Reparteix un rectangle en blocs d'àrea proporcional i tan quadrats com es pugui («squarified treemap»), en l'ordre
 * donat. El resultat va en percentatges de l'amplada i de l'alçada. `aspect` és amplada / alçada.
 */
export function mapLayout(shares: number[], aspect: number): Rect[] {
  // Només és geometria: un bloc minúscul es dibuixa una mica més gran perquè es pugui tocar.
  const floored = shares.map((s) => Math.max(s, MIN_SHARE));
  const sum = floored.reduce((a, b) => a + b, 0);
  const areas = floored.map((s) => (s / sum) * aspect);
  const out: Rect[] = [];
  let free = { x: 0, y: 0, w: aspect, h: 1 };
  let i = 0;
  const worst = (row: number[], side: number) => {
    const depth = row.reduce((a, b) => a + b, 0) / side;
    return Math.max(...row.map((a) => Math.max(a / depth / depth, (depth * depth) / a)));
  };
  while (i < areas.length) {
    const vertical = free.w >= free.h;
    const side = vertical ? free.h : free.w;
    let n = 1;
    while (i + n < areas.length && worst(areas.slice(i, i + n + 1), side) <= worst(areas.slice(i, i + n), side)) n++;
    const row = areas.slice(i, i + n);
    const room = vertical ? free.w : free.h;
    const last = i + n === areas.length;
    const ideal = row.reduce((a, b) => a + b, 0) / side;
    const depth = last ? room : room < 2 * MIN_SIDE ? room / 2 : Math.min(room - MIN_SIDE, Math.max(MIN_SIDE, ideal));
    let along = 0;
    for (const length of lengths(row, side)) {
      out.push(vertical ? { x: free.x, y: free.y + along, w: depth, h: length } : { x: free.x + along, y: free.y, w: length, h: depth });
      along += length;
    }
    free = vertical ? { ...free, x: free.x + depth, w: free.w - depth } : { ...free, y: free.y + depth, h: free.h - depth };
    i += n;
  }
  return out.map((r) => ({ x: (r.x / aspect) * 100, y: r.y * 100, w: (r.w / aspect) * 100, h: r.h * 100 }));
}

/** Totes les maneres de repartir `n` blocs en files, sense canviar-ne l'ordre: com a molt 5 files de 4. */
function rowSplits(n: number, rows = 5): number[][] {
  if (n === 0) return [[]];
  if (rows === 0) return [];
  return [1, 2, 3, 4].filter((k) => k <= n).flatMap((k) => rowSplits(n - k, rows - 1).map((rest) => [k, ...rest]));
}

function rowsLayout(shares: number[], split: number[], width: number, height: number, needs: number[]): Rect[] {
  const starts = split.map((_, r) => split.slice(0, r).reduce((a, b) => a + b, 0));
  const rows = split.map((n, r) => shares.slice(starts[r], starts[r] + n));
  const heights = lengths(rows.map((row) => row.reduce((a, b) => a + b, 0)), 1);
  return rows.flatMap((row, r) => {
    const y = heights.slice(0, r).reduce((a, b) => a + b, 0) * 100;
    const mins = needs.slice(starts[r], starts[r] + row.length).map((n) => Math.max(n, MIN_SIDE * height) / width);
    const widths = lengths(row, 1, mins);
    return widths.map((w, i) => ({ x: widths.slice(0, i).reduce((a, b) => a + b, 0) * 100, y, w: w * 100, h: heights[r] * 100 }));
  });
}

/**
 * La distribució on hi cap tot el text. Primer, blocs quadrats; si algun nom no hi cap, blocs en files amb l'amplada
 * que demana cada nom (`needs`, en píxels), triant la que menys desfigura les proporcions. `misfits` diu quants no hi
 * caben amb unes mides en píxels.
 */
export function bestLayout(shares: number[], width: number, height: number, needs: number[], misfits: (sizes: { w: number; h: number }[]) => number): Rect[] {
  const count = (rects: Rect[]) => misfits(rects.map((r) => ({ w: (r.w / 100) * width, h: (r.h / 100) * height })));
  const sum = shares.reduce((a, b) => a + b, 0);
  const distortion = (rects: Rect[]) => rects.reduce((acc, r, i) => acc + Math.abs((r.w * r.h) / 10000 - shares[i] / sum) + Math.max((r.w * width) / (r.h * height), (r.h * height) / (r.w * width)) / 50, 0);
  const square = mapLayout(shares, width / height);
  if (count(square) === 0) return square;
  const options = [square, ...[0.85, 0.7, 0.55].map((s) => mapLayout(shares, (width / height) * s)), ...rowSplits(shares.length).map((split) => rowsLayout(shares, split, width, height, needs))];
  return options.map((rects) => ({ rects, bad: count(rects), cost: distortion(rects) })).reduce((a, b) => (b.bad < a.bad || (b.bad === a.bad && b.cost < a.cost) ? b : a)).rects;
}
