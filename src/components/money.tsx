"use client";

import { usePrefs } from "@/i18n/prefs";
import { formatMoney, formatWhole, moneyParts } from "@/lib/format";
import { fitFontSize } from "@/lib/text-width";

/** Marges de la pàgina (40), espai entre les dues targetes (10) i els marges de dins (64). */
const HALF_CARDS = 114;

/** Import amb els cèntims en gris, com als mockups, en l'idioma i la divisa de l'usuari. Els imports arriben com a text. */
export function Money({
  amount,
  signed = false,
  className,
  centsClassName = "text-ink-3",
  noCents = false,
  fit,
  reserve,
  half = false,
}: {
  amount: string | null | undefined;
  signed?: boolean;
  className?: string;
  centsClassName?: string;
  /** Unitats senceres (per a taules estretes): arrodonit, sense cèntims. */
  noCents?: boolean;
  /** Mida màxima en píxels d'un import gran: es redueix si no cap a la pantalla. */
  fit?: number;
  /** Píxels de l'amplada que ja ocupen els marges i els veïns. */
  reserve?: number;
  /** En una targeta de mitja amplada, de dues en dues. */
  half?: boolean;
}) {
  const prefs = usePrefs();
  const style = fit ? { fontSize: fitFontSize((noCents ? formatWhole : formatMoney)(amount, { signed, ...prefs }), fit, half ? HALF_CARDS : reserve, half ? 2 : 1), whiteSpace: "nowrap" as const } : undefined;
  if (noCents) return <span className={className} style={style}>{formatWhole(amount, { signed, ...prefs })}</span>;
  const p = moneyParts(amount, { signed, ...prefs });
  return (
    <span className={className} style={style}>
      {p.sign}
      {p.prefix}
      {p.integer}
      <span className={centsClassName}>{p.decimals}</span>
    </span>
  );
}
