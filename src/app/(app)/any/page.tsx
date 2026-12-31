import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { CategoryChanges } from "@/components/category-changes";
import { CategoryMap } from "@/components/charts/category-map";
import { HistoryChart } from "@/components/charts/history-chart";
import { Icon } from "@/components/icon";
import { PeriodSelect } from "@/components/period-select";
import { Money } from "@/components/money";
import { YearBars } from "@/components/year-bars";
import { getMessages, getPrefs } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { mapBlocks } from "@/lib/category-map";
import { comparablePeriod, topChanges } from "@/lib/category-changes";
import { getCategorySpending, getMonthlySeries, getYearSummaries } from "@/lib/data";
import { abs, add, isNegative, percent, sub } from "@/lib/decimal";
import { formatMoney, todayIso } from "@/lib/format";

import { MonthlyChart } from "./monthly-chart";

export async function generateMetadata(): Promise<Metadata> {
  const m = await getMessages();
  return { title: `${m.any.title} · ${m.common.appName}` };
}

export default function YearPage({ searchParams }: PageProps<"/any">) {
  return (
    <main className="flex flex-col gap-5 px-5 pt-5">
      <Suspense fallback={<div className="h-96 rounded-3xl bg-surface" aria-hidden="true" />}>
        <Year searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Year({ searchParams }: Pick<PageProps<"/any">, "searchParams">) {
  const user = await requireUser();
  const params = await searchParams;
  const prefs = await getPrefs();
  const m = await getMessages();
  const t = m.any;
  const today = todayIso();
  const currentYear = Number(today.slice(0, 4));
  const summaries = await getYearSummaries(user);
  const years = summaries.map((s) => s.year);
  const requested = Number(params.any);
  const year = years.includes(requested) ? requested : years.includes(currentYear) ? currentYear : (years.at(-1) ?? currentYear);

  const summary = summaries.find((s) => s.year === year);
  const prevSummary = summaries.find((s) => s.year === year - 1);
  const period = prevSummary ? comparablePeriod(year, today, prevSummary.firstMonth) : null;

  const [series, previousSeries, spending, compared] = await Promise.all([
    getMonthlySeries(user, `${year}-01`, `${year}-12`),
    getMonthlySeries(user, `${year - 1}-01`, `${year - 1}-12`),
    getCategorySpending(user, {
      start: `${year}-01-01`,
      end: `${year + 1}-01-01`,
      prevStart: `${year - 1}-01-01`,
      prevEnd: `${year}-01-01`,
    }),
    period ? getCategorySpending(user, period, { gone: true }) : [],
  ]);
  const blocks = mapBlocks(spending.map((c) => ({ ...c, amount: c.current })), t.rest);
  const changes = topChanges(compared, 6);
  // Quin tros d'any es compara, si no és sencer.
  const span = [
    prevSummary && prevSummary.firstMonth > 1 ? t.since(prevSummary.firstMonth) : null,
    year === currentYear && !today.endsWith("-12-31") ? t.untilToday : null,
  ].filter(Boolean);
  const isPartial = (s: (typeof summaries)[number]) => s.firstMonth > 1 || (s.year === currentYear ? false : s.lastMonth < 12);

  // Estalvi acumulat mes a mes; els mesos que encara no han arribat queden en blanc.
  const running = (points: typeof series) => {
    let acc = "0.00";
    return points.map((p) => (acc = add(acc, p.saved)));
  };
  const cumulative = running(series);
  const previousCumulative = prevSummary ? running(previousSeries) : null;
  const month = today.slice(0, 7);
  const savingsPoints = series.map((p, i) => ({
    date: `${p.month}-01`,
    value: p.month <= month ? cumulative[i] : null,
    ref: previousCumulative?.[i],
  }));

  return (
    <>
      <header className="flex items-center justify-between">
        <Link href="/" aria-label={t.backToToday} className="flex size-11 items-center justify-center rounded-full bg-surface">
          <Icon name="chevronLeft" />
        </Link>
        <PeriodSelect
          label={t.year}
          size="lg"
          value={String(year)}
          options={[...years].reverse().map((y) => ({ value: String(y), label: String(y), href: `/any?any=${y}` }))}
        />
        <span className="size-11" />
      </header>

      {summary && (
        <Link href={`/wrapped/${year}`} className="flex items-center gap-3 rounded-3xl bg-accent p-4 text-accent-ink transition active:scale-[0.99]">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-black/10">
            <Icon name="party" />
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-[15px] font-semibold">{t.wrapped.title(year)}</span>
            <span className="text-[13px] opacity-75">{t.wrapped.subtitle(year === currentYear)}</span>
          </span>
          <Icon name="chevronRight" />
        </Link>
      )}

      {summary ? (
        <>
          <section className="flex flex-col gap-2">
            <span className="text-[15px] text-ink-2">
              {isNegative(summary.saved) ? t.overspent(year) : t.saved(year)}
              {isPartial(summary) && ` (${t.since(summary.firstMonth)})`}
            </span>
            <Money amount={summary.saved} signed centsClassName="opacity-60" fit={52} className={`leading-none font-semibold tracking-[-0.045em] ${isNegative(summary.saved) ? "text-negative" : "text-positive"}`} />
            <span className="text-sm text-ink-2">
              {percent(summary.saved, summary.income) !== null && t.rateOfIncome(percent(summary.saved, summary.income)!)}
              {prevSummary && ` · ${formatMoney(sub(summary.saved, prevSummary.saved), { signed: true, ...prefs })} ${t.vs(year - 1)}`}
            </span>
          </section>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1 rounded-[20px] bg-surface px-4 py-3.5">
              <span className="text-[13px] text-ink-2">{t.income}</span>
              <Money amount={summary.income} half fit={20} className="leading-7 font-semibold tracking-tight text-positive" />
            </div>
            <div className="flex flex-col gap-1 rounded-[20px] bg-surface px-4 py-3.5">
              <span className="text-[13px] text-ink-2">{t.expenses}</span>
              <Money amount={abs(summary.expense)} half fit={20} className="leading-7 font-semibold tracking-tight text-negative" centsClassName="opacity-60" />
            </div>
          </div>

          <MonthlyChart points={series} currentMonth={year === currentYear ? today.slice(0, 7) : undefined} />

          <section className="flex flex-col gap-3 rounded-3xl bg-surface p-4">
            <h2 className="text-[17px] font-semibold">{m.estadistiques.year.cumulative}</h2>
            <HistoryChart
              monthly
              ranges={false}
              modes={[{ key: "saved", label: m.estadistiques.year.cumulative, points: savingsPoints, refLabel: previousCumulative ? String(year - 1) : undefined, signed: true }]}
            />
          </section>

          {blocks.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="text-[17px] font-semibold">{t.byCategory}</h2>
              <CategoryMap key={year} blocks={blocks} percentSign={m.avui.percentSign} />
            </section>
          )}

          {changes.length > 0 && (
            <section className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-[17px] font-semibold">{t.changes}</h2>
                <span className="text-end text-[13px] text-ink-2">{[t.vs(year - 1), ...span].join(" · ")}</span>
              </div>
              <CategoryChanges items={changes} />
            </section>
          )}
        </>
      ) : (
        <p className="rounded-3xl bg-surface p-5 text-ink-2">{t.empty(year)}</p>
      )}

      {summaries.length > 1 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[17px] font-semibold">{t.comparison}</h2>
          <YearBars
            selected={year}
            labels={{ title: t.tableCaption, income: t.income, expenses: t.expenses, savings: t.savings }}
            years={[...summaries].reverse().map((s) => ({
              year: s.year,
              income: s.income,
              expense: s.expense,
              saved: s.saved,
              note: [isPartial(s) ? t.sinceShort(s.firstMonth) : "", s.year === currentYear ? t.inProgress : ""].filter(Boolean).join(" · "),
            }))}
          />
        </section>
      )}
    </>
  );
}
