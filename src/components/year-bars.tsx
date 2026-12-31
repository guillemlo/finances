"use client";

import Link from "next/link";

import { usePrefs } from "@/i18n/prefs";
import { abs } from "@/lib/decimal";
import { formatWhole } from "@/lib/format";
import { useSeen } from "@/lib/use-seen";
import { labelsFit, longestYear, yearBar } from "@/lib/year-bars";

/** Amplada de la barra en un mòbil petit: decideix si els imports hi caben a dins. */
const WIDTH = 288;

type YearRow = { year: number; income: string; expense: string; saved: string; note: string };

/** Comparativa entre anys: una barra per any, tan llarga com els ingressos i partida entre despeses i estalvi. Tocar-la obre l'any. */
export function YearBars({ years, selected, labels }: { years: YearRow[]; selected: number; labels: { title: string; income: string; expenses: string; savings: string } }) {
  const prefs = usePrefs();
  const [list, seen] = useSeen<HTMLUListElement>();
  const max = longestYear(years);
  return (
    <div className="flex flex-col gap-3 rounded-3xl bg-surface p-4">
      <div className="flex items-center gap-4 text-xs text-ink-2" aria-hidden="true">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-ink" />{labels.expenses}</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-positive" />{labels.savings}</span>
        <span className="ms-auto">{labels.income}</span>
      </div>
      <ul ref={list} aria-label={labels.title} className="flex flex-col gap-4">
        {years.map((y, i) => {
          const bar = yearBar(y, max);
          const [income, spent, rest] = [formatWhole(y.income, prefs), formatWhole(abs(y.expense), prefs), formatWhole(y.saved, prefs)];
          const inside = labelsFit(bar, spent, rest, WIDTH);
          return (
            <li key={y.year}>
              <Link
                href={`/any?any=${y.year}`}
                aria-current={y.year === selected ? "page" : undefined}
                aria-label={`${y.year}${y.note && ` (${y.note})`}. ${labels.income}: ${income}. ${labels.expenses}: ${spent}. ${labels.savings}: ${rest}`}
                className="flex flex-col gap-1.5 transition active:opacity-70"
              >
                <span className="flex items-baseline gap-1.5 text-[15px] font-semibold">
                  {y.year}
                  <span className="text-xs font-normal text-ink-2">{y.note}</span>
                  <span className="ms-auto text-sm">{income}</span>
                </span>
                <span
                  className={`glide flex h-10 origin-left gap-[3px] text-sm font-semibold whitespace-nowrap text-ground transition-[scale] rtl:origin-right ${seen ? "" : "scale-x-0 motion-reduce:scale-x-100"}`}
                  style={{ transitionDelay: `${i * 80}ms` }}
                >
                  {bar.spent > 0 && <span className={`flex items-center rounded-xl bg-ink ${inside ? "px-3" : ""}`} style={{ width: `${bar.spent}%` }}>{inside && spent}</span>}
                  {bar.rest > 0 && <span className={`flex items-center rounded-xl ${inside ? "px-3" : ""} ${bar.over ? "bg-negative" : "bg-positive"}`} style={{ width: `${bar.rest}%` }}>{inside && rest}</span>}
                </span>
                {!inside && (
                  <span className="flex justify-between text-sm font-semibold">
                    {spent}
                    <span className={bar.over ? "text-negative" : "text-positive"}>{rest}</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
