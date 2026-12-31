"use client";

import Link from "next/link";
import { useState } from "react";

import { BarChart } from "@/components/charts/bar-chart";
import { Icon } from "@/components/icon";
import { Money } from "@/components/money";
import { useMessages, usePrefs } from "@/i18n/prefs";
import { abs, add, div, isNegative, percent } from "@/lib/decimal";
import { formatWhole, monthLabel, monthName } from "@/lib/format";

type Series = "income" | "expense" | "saved";
type Point = { month: string; income: string; expense: string; saved: string; count: number };

const TABS: Array<{ key: Series; label: "savings" | "income" | "expenses" }> = [
  { key: "saved", label: "savings" },
  { key: "income", label: "income" },
  { key: "expense", label: "expenses" },
];

/**
 * Evolució mensual de l'any. Tocar un mes en mostra les tres xifres (ingressos, despeses i com ha quedat); des d'aquí,
 * un enllaç porta als seus moviments.
 */
export function MonthlyChart({ points, currentMonth }: { points: Point[]; currentMonth?: string }) {
  const prefs = usePrefs();
  const m = useMessages();
  const t = m.any;
  const s = m.estadistiques.month;
  const [series, setSeries] = useState<Series>("saved");
  const past = points.filter((p) => (!currentMonth || p.month <= currentMonth) && p.count > 0);
  const [picked, setPicked] = useState<string | null>(null);
  const month = points.find((p) => p.month === picked) ?? past.at(-1) ?? points[0];
  const value = (p: Point) => (series === "expense" ? abs(p.expense) : p[series]);
  // La mitjana, dels mesos tancats: el mes en curs encara és a mitges.
  const closed = past.filter((p) => p.month !== currentMonth);
  const average = closed.length > 1 ? div(add(...closed.map(value)), closed.length) : null;
  const rate = percent(month.saved, month.income);

  return (
    <section className="flex flex-col gap-4 rounded-3xl bg-surface p-4">
      <div role="group" aria-label={t.chart.series} className="relative flex rounded-full bg-surface-2 p-1">
        <span
          aria-hidden="true"
          className="glide absolute inset-y-1 rounded-full bg-ink transition-[inset-inline-start]"
          style={{ width: `calc((100% - 8px) / ${TABS.length})`, insetInlineStart: `calc(4px + (100% - 8px) / ${TABS.length} * ${TABS.findIndex((tab) => tab.key === series)})` }}
        />
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            aria-pressed={series === tab.key}
            onClick={() => setSeries(tab.key)}
            className={`glide relative h-9 flex-1 rounded-full text-sm font-semibold transition-colors ${series === tab.key ? "text-ground" : "text-ink-2"}`}
          >
            {t[tab.label]}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2" aria-live="polite">
        <div className="flex items-center justify-between">
          <span className="text-[15px] font-semibold first-letter:uppercase">{monthLabel(month.month, prefs.locale)}</span>
          <Link href={`/moviments?mes=${month.month}`} className="flex h-8 items-center gap-0.5 rounded-full bg-surface-2 ps-3 pe-1.5 text-[13px] font-medium">
            {s.seeMovements}
            <Icon name="chevronRight" size={16} />
          </Link>
        </div>
        <dl className="grid grid-cols-3 gap-2">
          <div>
            <dt className="text-xs text-ink-2">{t.income}</dt>
            <dd><Money amount={month.income} noCents className="text-[17px] font-semibold" /></dd>
          </div>
          <div>
            <dt className="text-xs text-ink-2">{t.expenses}</dt>
            <dd><Money amount={abs(month.expense)} noCents className="text-[17px] font-semibold" /></dd>
          </div>
          <div>
            <dt className="text-xs text-ink-2">
              {t.savings}
              {rate !== null && rate > 0 && ` · ${t.percent(rate)}`}
            </dt>
            <dd><Money amount={month.saved} noCents signed className={`text-[17px] font-semibold ${isNegative(month.saved) ? "text-negative" : "text-positive"}`} /></dd>
          </div>
        </dl>
      </div>

      <BarChart
        points={points.map((p) => ({
          key: p.month,
          label: monthName(Number(p.month.slice(5)), prefs.locale).charAt(0).toUpperCase(),
          longLabel: monthLabel(p.month, prefs.locale),
          value: value(p),
          disabled: Boolean(currentMonth && p.month > currentMonth),
        }))}
        selected={month.month}
        onSelect={setPicked}
        signColors={series === "saved"}
        average={average === null ? undefined : Number(average)}
        ariaLabel={t.chart.ariaLabel(t[TABS.find((tab) => tab.key === series)!.label])}
      />
      {average !== null && (
        <span className="flex items-center gap-1.5 text-xs text-ink-2">
          <svg width="14" height="4" aria-hidden="true"><line x1="0" y1="2" x2="14" y2="2" stroke="var(--ink-3)" strokeWidth="1.6" strokeDasharray="3 3" /></svg>
          {s.average(formatWhole(average, prefs))}
        </span>
      )}
    </section>
  );
}
