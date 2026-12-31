/** Amplada aproximada d'un text en píxels, tirant a llarg: serveix per decidir abans de dibuixar. */
export function textWidth(text: string, size: number): number {
  let em = 0;
  for (const c of text) em += /[.,'’:;|!iljfrtI\s]/.test(c) ? 0.36 : /[mwMW@%₪€]/.test(c) ? 0.92 : /[A-ZÀ-Ý0-9]/.test(c) ? 0.67 : 0.58;
  return em * size;
}

/**
 * Mida de lletra d'un text gran d'una sola línia: `max` píxels, o menys si en una pantalla estreta no hi cabria.
 * `reserve` són els píxels que ja ocupen els marges i el que hi hagi al costat, i `columns`, les columnes que es
 * reparteixen la resta; la columna de l'app fa 448 px com a molt.
 */
export function fitFontSize(text: string, max: number, reserve = 40, columns = 1): string {
  return `min(${max}px, calc((min(100vw, 448px) - ${reserve}px) / ${(textWidth(text, 1) * columns).toFixed(2)}))`;
}
