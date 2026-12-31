"use client";

import { useEffect, useRef, useState } from "react";

import { usePrefs } from "@/i18n/prefs";
import type { topChanges } from "@/lib/category-changes";
import { abs, isNegative } from "@/lib/decimal";
import { formatWhole } from "@/lib/format";
import { textWidth } from "@/lib/text-width";

import { CategoryBadge } from "./category-badge";
import { Money } from "./money";

/** Quant més (vermell) o menys (verd) s'ha gastat a cada categoria: barres a banda i banda del zero, d'on creixen quan es veuen. */
export function CategoryChanges({ items }: { items: ReturnType<typeof topChanges> }) {
  // Geometria, no diners: el zero es posa on calgui perquè la barra més llarga de cada costat hi càpiga.
  const values = items.map((c) => Number(c.delta));
  const down = Math.max(0, ...values.map((v) => -v));
  const up = Math.max(0, ...values);
  const zero = (down / (down + up)) * 100;
  // Tots els imports, amb la mateixa amplada: si no, la línia del zero no quedaria recta.
  const prefs = usePrefs();
  const amountWidth = Math.max(...items.map((c) => textWidth(formatWhole(c.delta, { signed: true, ...prefs }), 14)));
  const list = useRef<HTMLUListElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { threshold: 0.3 });
    observer.observe(list.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <ul ref={list} className="flex flex-col rounded-3xl bg-surface px-4 py-2">
      {items.map((c, i) => {
        const less = isNegative(c.delta);
        const width = Math.max(2, (Number(abs(c.delta)) / (down + up)) * 100);
        return (
          <li key={c.id} className="flex min-h-12 items-center gap-2.5">
            <CategoryBadge category={c} size={28} />
            <span className="w-[92px] shrink-0 text-[13px] leading-tight wrap-break-word">{c.name}</span>
            <span className="relative h-12 min-w-0 flex-1" aria-hidden="true">
              <span className="absolute inset-y-0 w-px bg-line" style={{ insetInlineStart: `${zero}%` }} />
              <span
                className={`glide absolute top-1/2 h-3 -translate-y-1/2 transition-[scale] ${seen ? "" : "scale-x-0 motion-reduce:scale-x-100"} ${less ? "origin-right rounded-s-[4px] bg-positive rtl:origin-left" : "origin-left rounded-e-[4px] bg-negative rtl:origin-right"}`}
                style={{ transitionDelay: `${i * 40}ms`, ...(less ? { insetInlineEnd: `${100 - zero}%`, width: `${width}%` } : { insetInlineStart: `${zero}%`, width: `${width}%` }) }}
              />
            </span>
            <span className="shrink-0" style={{ width: amountWidth }}>
              <Money amount={c.delta} signed noCents className={`block text-end text-sm font-semibold tabular-nums ${less ? "text-positive" : "text-negative"}`} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
