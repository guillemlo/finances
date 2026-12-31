"use client";

import { usePrefs } from "@/i18n/prefs";
import { formatMoney } from "@/lib/format";

export type BarPoint = { key: string; label: string; longLabel: string; value: string; disabled?: boolean };

/**
 * Barres d'una sola sèrie, amb els valors negatius per sota de la línia base. Tocar una barra la tria (`onSelect`):
 * qui fa servir el gràfic en mostra el detall. `average` dibuixa la mitjana. Els imports arriben com a text i només
 * es converteixen a número per calcular l'alçada.
 */
export function BarChart({
  points,
  selected,
  onSelect,
  signColors = false,
  average,
  height = 150,
  ariaLabel,
}: {
  points: BarPoint[];
  selected: string | undefined;
  onSelect: (key: string) => void;
  /** Verd per sobre de zero i vermell per sota (estalvi). */
  signColors?: boolean;
  average?: number;
  height?: number;
  ariaLabel: string;
}) {
  const prefs = usePrefs();
  const values = points.map((p) => Number(p.value));
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const y = (v: number) => ((max - v) / (max - min || 1)) * 100;
  const zero = y(0);

  return (
    <div dir="ltr" role="group" aria-label={ariaLabel} className="relative flex" style={{ height: height + 20 }}>
      <span aria-hidden="true" className="glide absolute inset-x-0 h-px bg-line transition-[top]" style={{ top: (zero / 100) * height }} />
      {average !== undefined && (
        <span aria-hidden="true" className="glide absolute inset-x-0 border-t border-dashed border-ink-3 transition-[top]" style={{ top: (y(average) / 100) * height }} />
      )}
      {points.map((p) => {
        const v = Number(p.value);
        const on = p.key === selected;
        const color = signColors ? (v < 0 ? "var(--negative)" : "var(--positive)") : on ? "var(--accent)" : "var(--ink)";
        return (
          <button
            key={p.key}
            type="button"
            disabled={p.disabled}
            aria-pressed={on}
            aria-label={`${p.longLabel}: ${formatMoney(p.value, prefs)}`}
            onClick={() => onSelect(p.key)}
            className={`relative flex-1 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-accent ${on ? "bg-surface-2" : ""}`}
          >
            <span
              className={`glide absolute inset-x-[18%] transition-[top,height,opacity,background-color] ${v < 0 ? "rounded-b-[4px]" : "rounded-t-[4px]"}`}
              style={{
                top: (Math.min(y(v), zero) / 100) * height,
                height: v === 0 ? 0 : Math.max(2, (Math.abs(y(v) - zero) / 100) * height),
                background: color,
                opacity: on ? 1 : 0.6,
              }}
            />
            <span aria-hidden="true" className={`absolute inset-x-0 bottom-0 text-[11px] ${on ? "font-semibold text-ink" : "text-ink-2"}`}>
              {p.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
