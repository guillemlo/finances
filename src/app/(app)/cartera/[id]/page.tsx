import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";

import { HistoryChart, type HistoryMode } from "@/components/charts/history-chart";
import { Icon } from "@/components/icon";
import { Logo } from "@/components/logo";
import { Money } from "@/components/money";
import { CURRENCY_SYMBOLS, LOCALE_TAGS } from "@/i18n/config";
import { getMessages, getPrefs } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { holdingLogo } from "@/lib/brands";
import { add, change, isNegative, sub } from "@/lib/decimal";
import { dayLabel, formatMoney, ltrIsolate, todayIso } from "@/lib/format";
import { backfillFxOnce } from "@/lib/market-history";
import { getHoldingDetail, getHoldingHistory, getPositionGains, getPositions } from "@/lib/portfolio";

import { AutoHistory, DeleteTradeButton, EditHolding, LoadHistoryButton, PriceForm } from "./holding-actions";

export async function generateMetadata(): Promise<Metadata> {
  const m = await getMessages();
  return { title: `${m.cartera.holding.title} · ${m.common.appName}` };
}

export default function HoldingPage({ params }: PageProps<"/cartera/[id]">) {
  return (
    <main className="flex flex-col gap-5 px-5 pt-5">
      <Suspense fallback={<div className="h-96 rounded-3xl bg-surface" aria-hidden="true" />}>
        <Holding params={params} />
      </Suspense>
    </main>
  );
}

async function Holding({ params }: Pick<PageProps<"/cartera/[id]">, "params">) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const today = todayIso();
  const [detail, positions, history, { gains, missingFx }, m, prefs] = await Promise.all([
    getHoldingDetail(user, id),
    getPositions(user),
    getHoldingHistory(user, id, today),
    getPositionGains(user, today),
    getMessages(),
    getPrefs(),
  ]);
  if (!detail) notFound();
  const t = m.cartera.holding;
  const { locale } = prefs;
  const tag = LOCALE_TAGS[locale];
  const symbol = CURRENCY_SYMBOLS[prefs.currency];
  const qty = (q: string) => Number(q).toLocaleString(tag, { maximumFractionDigits: 8 });
  /** Cost unitari en la divisa base, amb fins a 4 decimals: «12,3456 €», «€12.3456». */
  const unitCost = (v: string) => {
    const n = Number(v).toLocaleString(tag, { maximumFractionDigits: 4 });
    return locale === "en" ? `${symbol}${n}` : `${n}\u00a0${symbol}`;
  };
  const position = positions.find((p) => p.id === id);
  const quantity = position?.quantity ?? "0";
  const cost = add(...detail.lots.map((l) => l.cost));
  const priced = position && !position.valuedAtCost ? position : null;
  const gain = priced ? sub(priced.value, cost) : null;
  const pct = priced ? change(priced.value, cost) : null;
  // Un sol guany, el total: el de les participacions que encara té més el de les que ja ha venut.
  const sold = detail.gainsByYear.length > 0;
  const realized = add(...detail.gainsByYear.map((g) => g.gain));
  const headline = !position ? (sold ? realized : null) : gain && (sold ? add(gain, realized) : gain);
  const heldPct = pct === null ? "" : ` (${ltrIsolate(`${pct >= 0 ? "+" : ""}${m.cartera.pct(pct)}`, locale)})`;
  const tone = (amount: string) => (isNegative(amount) ? "text-negative" : "text-positive");
  if (missingFx) after(() => backfillFxOnce(user.sub));
  const split = priced ? gains.get(id) : undefined;
  const foreign = split && Number(split.fxNow) !== 1;
  const s = m.estadistiques;
  const local = (v: string, digits = 2) => Number(v).toLocaleString(tag, { minimumFractionDigits: 2, maximumFractionDigits: digits });
  const localPct = split ? change(split.quotePrice, split.buyPrice) : null;
  const marks = detail.trades.flatMap((x) => (x.side === "buy" || x.side === "sell" ? [{ date: x.date, side: x.side, quantity: x.quantity } as const] : []));
  const modes: HistoryMode[] = [];
  if (history.prices.length > 1)
    modes.push({ key: "price", label: s.chart.price, points: history.prices.map((p) => ({ date: p.date, value: p.price })), currency: history.priceCurrency ?? undefined, trades: marks, compare: true });
  if (history.values.length > 1) {
    modes.push({ key: "value", label: s.chart.value, points: history.values.map((p) => ({ date: p.date, value: p.value, ref: p.cost, flow: p.flow })), refLabel: m.cartera.chart.cost, trades: marks });
    modes.push({ key: "gain", label: s.chart.gain, points: history.values.map((p) => ({ date: p.date, value: sub(p.value, p.flow) })), signed: true, trades: marks });
  }
  const code = [detail.holding.ticker, detail.holding.isin].filter(Boolean).join(" · ");

  return (
    <>
      <header className="flex items-center gap-3">
        <Link href="/cartera" aria-label={m.cartera.backToPortfolio} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface">
          <Icon name="chevronLeft" />
        </Link>
        <Logo src={holdingLogo(detail.holding)} size={44}>{null}</Logo>
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{detail.holding.name}</h1>
          {code && <span className="truncate text-[13px] text-ink-2">{code}</span>}
        </div>
      </header>

      <section className="flex flex-col gap-2">
        <span className="text-[15px] text-ink-2">{t.currentValue}</span>
        {position && <Money amount={position.value} fit={44} className="leading-none font-semibold tracking-[-0.04em]" />}
        {position && !priced && <span className="text-sm text-ink-2">{t.valuedAtCost}</span>}
        {headline && (
          <span className={`text-sm font-semibold ${tone(headline)}`}>
            {formatMoney(headline, { signed: true, ...prefs })}
            {!sold && heldPct} <span className="font-normal text-ink-2">{sold ? t.totalGain : t.overCost}</span>
          </span>
        )}
        {sold && gain && (
          <dl className="mt-1 grid grid-cols-2 gap-2.5">
            {[
              { label: t.stillHeld, amount: gain, pct: heldPct },
              { label: t.alreadySold, amount: realized, pct: "" },
            ].map((part) => (
              <div key={part.label} className="flex flex-col gap-0.5 rounded-[20px] bg-surface px-4 py-3 whitespace-nowrap">
                <dt className="text-[13px] text-ink-2">
                  {part.label}
                  {part.pct}
                </dt>
                <dd className={`text-[15px] font-semibold ${tone(part.amount)}`}>
                  {formatMoney(part.amount, { signed: true, ...prefs })}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {modes.length > 0 && (
        <section className="rounded-3xl bg-surface p-4">
          <HistoryChart modes={modes} />
        </section>
      )}
      {code && position && !detail.holding.historyFrom && <AutoHistory holdingId={id} />}
      {history.prices.length < 8 && position && <LoadHistoryButton holdingId={id} hasCode={Boolean(code)} />}

      {split && (
        <section className="flex flex-col gap-3 rounded-3xl bg-surface p-4">
          <h2 className="text-[17px] font-semibold">{sold ? s.gains.whereFromHeld : s.gains.whereFrom}</h2>
          {[
            {
              label: s.gains.price,
              amount: split.price,
              detail: `${local(split.buyPrice)} → ${local(split.quotePrice)}\u00a0${split.quoteCurrency}`,
              pct: localPct,
            },
            ...(foreign
              ? [
                  {
                    label: s.gains.currency,
                    amount: split.currency,
                    detail: `1\u00a0${split.quoteCurrency} = ${local(split.fxAtBuy, 4)} → ${local(split.fxNow, 4)}\u00a0${symbol}`,
                    pct: change(split.fxNow, split.fxAtBuy),
                  },
                ]
              : []),
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-3 border-t border-line pt-3">
              <span className="flex min-w-0 flex-col">
                <span className="text-[15px] font-medium">{row.label}</span>
                <span dir="ltr" className="text-[13px] text-ink-2 rtl:text-end">{row.detail}</span>
              </span>
              <span className={`flex shrink-0 flex-col items-end font-semibold ${isNegative(row.amount) ? "text-negative" : "text-positive"}`}>
                <Money amount={row.amount} signed centsClassName="opacity-60" className="text-[17px]" />
                {row.pct !== null && <span className="text-[13px]">{ltrIsolate(`${row.pct >= 0 ? "+" : ""}${m.cartera.pct(row.pct)}`, locale)}</span>}
              </span>
            </div>
          ))}
        </section>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <div className="flex flex-col gap-1 rounded-[20px] bg-surface px-4 py-3.5">
          <span className="text-[13px] text-ink-2">{t.units}</span>
          <span className="text-xl font-semibold tracking-tight">{qty(quantity)}</span>
        </div>
        <div className="flex flex-col gap-1 rounded-[20px] bg-surface px-4 py-3.5">
          <span className="text-[13px] text-ink-2">{t.fifoCost}</span>
          <Money amount={cost} half fit={20} className="leading-7 font-semibold tracking-tight" />
        </div>
      </div>

      <PriceForm
        holdingId={detail.holding.id}
        currency={detail.holding.currency}
        today={today}
        current={detail.price ? `${Number(detail.price.price).toLocaleString(tag, { maximumFractionDigits: 6 })} ${detail.price.currency} · ${dayLabel(detail.price.date, today, locale).subtitle}` : null}
      />

      {detail.gainsByYear.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[17px] font-semibold">{t.realizedGains}</h2>
          <div className="flex flex-col rounded-3xl bg-surface px-4 py-1">
            {detail.gainsByYear.map((g, i) => (
              <div key={g.year} className={`flex justify-between py-3 text-[15px] ${i > 0 ? "border-t border-line" : ""}`}>
                <span>{g.year}</span>
                <Money amount={g.gain} signed className={`font-semibold ${g.gain.startsWith("-") ? "text-negative" : "text-positive"}`} />
              </div>
            ))}
          </div>
        </section>
      )}

      {detail.lots.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[17px] font-semibold">{t.openLots}</h2>
          <div className="flex flex-col rounded-3xl bg-surface px-4 py-1">
            {detail.lots.map((l, i) => (
              <div key={l.id} className={`flex items-center justify-between gap-3 py-3 ${i > 0 ? "border-t border-line" : ""}`}>
                <span className="flex flex-col">
                  <span className="text-[15px] font-medium">{dayLabel(l.buyDate, today, locale).subtitle}</span>
                  <span className="text-[13px] text-ink-2">
                    {qty(l.remainingQty)} × {unitCost(l.unitCost)}
                  </span>
                </span>
                <Money amount={l.cost} className="text-[15px] font-semibold" />
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold">{t.trades}</h2>
          <Link href={`/cartera/operacio?posicio=${detail.holding.id}`} className="text-sm">
            {t.newTrade}
          </Link>
        </div>
        <div className="flex flex-col rounded-3xl bg-surface px-4 py-1">
          {detail.trades.map((trade, i) => (
            <div key={trade.id} className={`flex items-center gap-3 py-3 ${i > 0 ? "border-t border-line" : ""}`}>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[15px] font-medium">
                  {t.sides[trade.side] ?? trade.side} · {qty(trade.quantity)}
                </span>
                <span className="truncate text-[13px] text-ink-2">
                  {dayLabel(trade.date, today, locale).subtitle}
                  {trade.isEstimated && ` · ${t.estimated}`}
                </span>
              </span>
              {trade.side !== "transfer_in" && trade.side !== "transfer_out" && trade.side !== "scrip" && (
                <Money amount={trade.amountEur} className="shrink-0 text-[15px] font-semibold" />
              )}
              {trade.source === "manual" && !trade.isEstimated && <DeleteTradeButton id={trade.id} />}
            </div>
          ))}
        </div>
      </section>

      <EditHolding
        holding={{ id: detail.holding.id, name: detail.holding.name, code: detail.holding.ticker ?? detail.holding.isin ?? "", currency: detail.holding.currency }}
      />
    </>
  );
}
