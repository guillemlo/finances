import "server-only";

import Big from "big.js";
import { asc, eq, sql } from "drizzle-orm";

import { adminDb, withRls, type JwtClaims } from "@/db";
import { holdings, trades } from "@/db/schema";

import { buildDailySeries, fxLookup, type SeriesPoint } from "./daily-series";
import { add, sub } from "./decimal";
import { computeFifo } from "./fifo";
import { splitGain, type GainSplit } from "./holding-gain";
import { regenerateTaxLots } from "./tax-lots";

export type Position = {
  id: string;
  name: string;
  kind: "fund" | "stock" | "crypto" | "cash";
  ticker: string | null;
  isin: string | null;
  currency: string;
  accountName: string;
  quantity: string;
  cost: string;
  price: string | null;
  priceDate: string | null;
  /** Valor en la divisa de l'usuari. Sense preu (o sense tipus de canvi) encara, el que ha costat (`valuedAtCost`). */
  value: string;
  valuedAtCost: boolean;
};

type Row = Record<string, unknown>;

/**
 * Posicions obertes: participacions i cost FIFO (de tax_lots) i valor amb l'últim preu i tipus de canvi.
 * Tota l'aritmètica es fa a Postgres (numeric).
 */
export async function getPositions(user: JwtClaims): Promise<Position[]> {
  const rows = await withRls(user, (tx) =>
    tx.execute(sql`
      with lots as (
        select holding_id, sum(remaining_qty) as qty, sum(round(remaining_qty * unit_cost_eur, 2)) as cost
        from tax_lots group by holding_id
      ),
      last_price as (
        select distinct on (holding_id) holding_id, price, currency, date
        from prices order by holding_id, date desc
      ),
      last_fx as (
        select distinct on (base) base, rate from fx_rates where quote = 'EUR' order by base, date desc
      ),
      -- Divisa de l'usuari (la RLS deixa veure només el seu perfil) i el seu tipus respecte a l'euro.
      base as (
        select coalesce((select currency::text from profiles limit 1), 'EUR') as cur
      ),
      base_fx as (
        select base.cur, case when base.cur = 'EUR' then 1 else (select rate from last_fx where last_fx.base = base.cur) end as rate
        from base
      )
      select h.id::text, h.name, h.kind::text, h.ticker, h.isin, h.currency, a.name as account_name,
             coalesce(l.qty, 0)::text as quantity,
             coalesce(l.cost, 0)::text as cost,
             p.price::text as price, p.date::text as price_date,
             -- Preu en la divisa de l'usuari: igual si coincideix; si no, creuant amb l'euro (tipus del BCE).
             case when p.price is null then null
                  else round(coalesce(l.qty, 0) * p.price * coalesce(
                    case when p.currency = bf.cur then 1 end,
                    coalesce(case when p.currency = 'EUR' then 1 end, fx.rate) / nullif(bf.rate, 0)
                  ), 2)::text
             end as value
      from holdings h
      join accounts a on a.id = h.account_id
      cross join base_fx bf
      left join lots l on l.holding_id = h.id
      left join last_price p on p.holding_id = h.id
      left join last_fx fx on fx.base = p.currency
      where h.is_active
    `),
  );
  return (rows as unknown as Row[])
    .map((r) => ({
      id: String(r.id),
      name: String(r.name),
      kind: r.kind as Position["kind"],
      ticker: (r.ticker as string | null) ?? null,
      isin: (r.isin as string | null) ?? null,
      currency: String(r.currency),
      accountName: String(r.account_name),
      quantity: String(r.quantity),
      cost: String(r.cost),
      price: (r.price as string | null) ?? null,
      priceDate: (r.price_date as string | null) ?? null,
      value: String(r.value ?? r.cost),
      valuedAtCost: r.value === null,
    }))
    .filter((p) => Number(p.quantity) > 0);
}

export type Balances = { cash: string; loans: string };

/** Últim saldo de cada compte: efectiu (bancs, efectiu i brokers) i préstecs concedits. */
export async function getBalances(user: JwtClaims): Promise<Balances> {
  const rows = await withRls(user, (tx) =>
    tx.execute(sql`
      with last as (
        select distinct on (b.account_id) b.account_id, b.balance
        from account_balances b order by b.account_id, b.date desc
      )
      select coalesce(sum(last.balance) filter (where a.kind <> 'loan'), 0)::text as cash,
             coalesce(sum(last.balance) filter (where a.kind = 'loan'), 0)::text as loans
      from last join accounts a on a.id = last.account_id
    `),
  );
  const r = (rows as unknown as Row[])[0];
  return { cash: String(r.cash), loans: String(r.loans) };
}

export type EvolutionPoint = { date: string; value: string; cost: string; flow: string | null };

/** Dades per reconstruir el valor dia a dia: operacions, històric de preus i tipus de canvi. */
async function getHistoryData(user: JwtClaims) {
  return withRls(user, async (tx) => {
    const tradeRows = await tx
      .select({
        id: trades.id,
        holdingId: trades.holdingId,
        date: trades.date,
        side: trades.side,
        quantity: trades.quantity,
        amountEur: trades.amountEur,
        transferGroupId: trades.transferGroupId,
        createdAt: trades.createdAt,
      })
      .from(trades)
      .orderBy(asc(trades.date));
    const prices = (await tx.execute(sql`
      select holding_id::text, date::text, price::text, currency::text from prices order by date
    `)) as unknown as Row[];
    const fx = (await tx.execute(sql`
      select date::text, base::text, rate::text from fx_rates
      where quote = 'EUR' and base in (select currency from holdings union select currency from prices union select currency::text from profiles)
      order by date
    `)) as unknown as Row[];
    const snapshots = (await tx.execute(sql`
      select date::text, market_value::text from net_worth_snapshots order by date
    `)) as unknown as Row[];
    const [profile] = (await tx.execute(sql`select currency::text as c from profiles limit 1`)) as unknown as Row[];
    return {
      trades: tradeRows.map((t) => ({ ...t, createdAt: t.createdAt.toISOString() })),
      prices: prices.map((p) => ({ holdingId: String(p.holding_id), date: String(p.date), price: String(p.price), currency: String(p.currency) })),
      fx: fx.map((f) => ({ date: String(f.date), base: String(f.base), rate: String(f.rate) })),
      snapshots: snapshots.map((s) => ({ date: String(s.date), value: String(s.market_value) })),
      userCurrency: String(profile?.c ?? "EUR"),
    };
  });
}

/**
 * Evolució del valor invertit contra el cost FIFO: les fotos mensuals fins que hi ha preus diaris de totes les
 * posicions i, a partir d'aquí, dia a dia. L'últim punt és el valor d'avui.
 */
export async function getEvolution(user: JwtClaims, currentValue: string, today: string): Promise<EvolutionPoint[]> {
  const data = await getHistoryData(user);
  const daily = buildDailySeries({ ...data, today });
  const from = daily[0]?.date ?? today;
  const costAt = (date: string) => {
    const lots = computeFifo(data.trades.filter((t) => t.date <= date)).lots;
    return add(...lots.map((l) => l.remainingCostEur));
  };
  const flowAt = (date: string) =>
    data.trades.reduce((acc, t) => {
      if (t.date > date) return acc;
      if (t.side === "buy") return add(acc, t.amountEur);
      return t.side === "sell" || t.side === "rights_sale" ? sub(acc, t.amountEur) : acc;
    }, "0.00");
  return [
    ...data.snapshots.filter((s) => s.date < from).map((s) => ({ ...s, cost: costAt(s.date), flow: flowAt(s.date) })),
    ...daily.filter((p) => p.date < today),
    { date: today, value: currentValue, cost: costAt(today), flow: flowAt(today) },
  ];
}

export type HoldingHistory = {
  /** Preu en la divisa del producte. */
  prices: Array<{ date: string; price: string }>;
  priceCurrency: string | null;
  values: SeriesPoint[];
};

export async function getHoldingHistory(user: JwtClaims, id: string, today: string): Promise<HoldingHistory> {
  const data = await getHistoryData(user);
  const own = data.prices.filter((p) => p.holdingId === id);
  const priceCurrency = own.at(-1)?.currency ?? null;
  return {
    prices: own.filter((p) => p.currency === priceCurrency).map(({ date, price }) => ({ date, price })),
    priceCurrency,
    values: own.length ? buildDailySeries({ ...data, today, holdingId: id }) : [],
  };
}

export type PositionGain = GainSplit & {
  holdingId: string;
  /** Divisa en què cotitza. */
  quoteCurrency: string;
  /** Preu mitjà de compra i preu actual en la divisa del producte, i canvi mitjà de compra i actual. */
  buyPrice: string;
  quotePrice: string;
  fxAtBuy: string;
  fxNow: string;
};

/**
 * Guany latent de cada posició separat en preu i divisa. `missingFx`: hi ha compres antigues sense tipus de canvi
 * desat; es completen a part (`backfillFx`) i, mentrestant, aquestes posicions no hi surten.
 */
export async function getPositionGains(user: JwtClaims, today: string): Promise<{ gains: Map<string, PositionGain>; missingFx: boolean }> {
  const [data, lotRows] = await Promise.all([
    getHistoryData(user),
    withRls(user, (tx) =>
      tx.execute(sql`
        select holding_id::text, buy_date::text, remaining_qty::text, round(remaining_qty * unit_cost_eur, 2)::text as cost
        from tax_lots where remaining_qty > 0
      `),
    ) as unknown as Promise<Row[]>,
  ]);
  const fxAt = fxLookup(data.fx, data.userCurrency);
  const lastPrice = new Map(data.prices.map((p) => [p.holdingId, p]));
  const gains = new Map<string, PositionGain>();
  let missingFx = false;
  for (const holdingId of new Set(lotRows.map((l) => String(l.holding_id)))) {
    const price = lastPrice.get(holdingId);
    if (!price) continue;
    const lots = lotRows
      .filter((l) => l.holding_id === holdingId)
      .map((l) => ({ quantity: String(l.remaining_qty), cost: String(l.cost), fxAtBuy: fxAt(price.currency, String(l.buy_date)) }));
    const fxNow = fxAt(price.currency, today);
    const split = fxNow ? splitGain(lots, price.price, fxNow) : null;
    if (!split || !fxNow) {
      missingFx = true;
      continue;
    }
    const quantity = lots.reduce((acc, l) => acc.plus(l.quantity), new Big(0));
    const cost = lots.reduce((acc, l) => acc.plus(l.cost), new Big(0));
    const localCost = lots.reduce((acc, l) => acc.plus(new Big(l.cost).div(l.fxAtBuy!)), new Big(0));
    gains.set(holdingId, {
      ...split,
      holdingId,
      quoteCurrency: price.currency,
      buyPrice: localCost.div(quantity).toFixed(6),
      quotePrice: price.price,
      fxAtBuy: localCost.gt(0) ? cost.div(localCost).toFixed(6) : fxNow,
      fxNow: new Big(fxNow).toFixed(6),
    });
  }
  return { gains, missingFx };
}

export async function getConcentrationThreshold(user: JwtClaims): Promise<string> {
  const rows = await withRls(user, (tx) => tx.execute(sql`select concentration_threshold::text as t from profiles limit 1`));
  return String((rows as unknown as Row[])[0]?.t ?? "0.1000");
}

export async function getHolding(user: JwtClaims, id: string) {
  const [row] = await withRls(user, (tx) => tx.select().from(holdings).where(eq(holdings.id, id)));
  return row ?? null;
}

/** Regenera els lots fiscals de l'usuari (després de crear, editar o esborrar operacions). */
export async function refreshTaxLots(user: JwtClaims) {
  return regenerateTaxLots(adminDb, user.sub);
}

export type HoldingDetail = {
  holding: { id: string; name: string; kind: string; ticker: string | null; isin: string | null; currency: string; accountName: string };
  lots: Array<{ id: string; buyDate: string; remainingQty: string; unitCost: string; cost: string }>;
  trades: Array<{ id: string; date: string; side: string; quantity: string; amountEur: string; source: string; isEstimated: boolean; notes: string | null }>;
  gainsByYear: Array<{ year: number; gain: string }>;
  price: { price: string; currency: string; date: string } | null;
};

export async function getHoldingDetail(user: JwtClaims, id: string): Promise<HoldingDetail | null> {
  return withRls(user, async (tx) => {
    const [holding] = (await tx.execute(sql`
      select h.id::text, h.name, h.kind::text, h.ticker, h.isin, h.currency, a.name as account_name
      from holdings h join accounts a on a.id = h.account_id where h.id = ${id}
    `)) as unknown as Row[];
    if (!holding) return null;
    const lots = (await tx.execute(sql`
      select id::text, buy_date::text, remaining_qty::text, unit_cost_eur::text,
             round(remaining_qty * unit_cost_eur, 2)::text as cost
      from tax_lots where holding_id = ${id} and remaining_qty > 0 order by buy_date
    `)) as unknown as Row[];
    const tradeRows = (await tx.execute(sql`
      select id::text, date::text, side::text, quantity::text, amount_eur::text, source::text, is_estimated, notes
      from trades where holding_id = ${id} order by date desc, created_at desc
    `)) as unknown as Row[];
    const gains = (await tx.execute(sql`
      select d.fiscal_year, sum(d.gain_eur)::text as gain
      from tax_disposals d join tax_lots l on l.id = d.tax_lot_id
      where l.holding_id = ${id} group by 1 order by 1 desc
    `)) as unknown as Row[];
    const [price] = (await tx.execute(sql`
      select price::text, currency, date::text from prices where holding_id = ${id} order by date desc limit 1
    `)) as unknown as Row[];
    return {
      holding: {
        id: String(holding.id),
        name: String(holding.name),
        kind: String(holding.kind),
        ticker: (holding.ticker as string | null) ?? null,
        isin: (holding.isin as string | null) ?? null,
        currency: String(holding.currency),
        accountName: String(holding.account_name),
      },
      lots: lots.map((l) => ({
        id: String(l.id),
        buyDate: String(l.buy_date),
        remainingQty: String(l.remaining_qty),
        unitCost: String(l.unit_cost_eur),
        cost: String(l.cost),
      })),
      trades: tradeRows.map((t) => ({
        id: String(t.id),
        date: String(t.date),
        side: String(t.side),
        quantity: String(t.quantity),
        amountEur: String(t.amount_eur),
        source: String(t.source),
        isEstimated: Boolean(t.is_estimated),
        notes: (t.notes as string | null) ?? null,
      })),
      gainsByYear: gains.map((g) => ({ year: Number(g.fiscal_year), gain: String(g.gain) })),
      price: price ? { price: String(price.price), currency: String(price.currency), date: String(price.date) } : null,
    };
  });
}

export async function getTradeFormData(user: JwtClaims) {
  return withRls(user, async (tx) => {
    const holdingRows = (await tx.execute(sql`
      select h.id::text, h.name, h.kind::text, h.currency,
             coalesce((select sum(remaining_qty) from tax_lots l where l.holding_id = h.id), 0)::text as quantity
      from holdings h where h.is_active order by h.name
    `)) as unknown as Row[];
    const accountRows = (await tx.execute(sql`
      select id::text, name, kind::text from accounts where is_active and kind <> 'loan' order by sort_order, name
    `)) as unknown as Row[];
    return {
      holdings: holdingRows.map((h) => ({ id: String(h.id), name: String(h.name), kind: String(h.kind), currency: String(h.currency), quantity: String(h.quantity) })),
      accounts: accountRows.map((a) => ({ id: String(a.id), name: String(a.name), kind: String(a.kind) })),
    };
  });
}
