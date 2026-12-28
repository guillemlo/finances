import "server-only";

import Big from "big.js";
import { sql } from "drizzle-orm";

import { withRls, type JwtClaims, type Tx } from "@/db";

import { roleNamesArray } from "./category-roles";
import { fxLookup, type FxPoint } from "./daily-series";
import { computeFifo, type FifoTrade, type TradeSide } from "./fifo";
import { ensureFx } from "./market-history";
import { compensate, type YearInput, type YearResult } from "./tax";
import { compensateIsrael, israelSale } from "./tax-israel";

type Row = Record<string, unknown>;

/** País de les normes que s'apliquen. */
export type TaxCountry = "es" | "il";

export type Regime = { regime: "irpf" | "irnr"; country: string; notes: string | null; explicit: boolean };

export type Sale = {
  tradeId: string;
  date: string;
  side: "sell" | "rights_sale";
  quantity: string;
  holdingId: string;
  name: string;
  kind: string;
  ticker: string | null;
  proceeds: string;
  cost: string;
  gain: string;
  lots: number;
  firstBuy: string;
  lastBuy: string;
};

export type FiscalOverview = {
  year: number;
  years: number[];
  regime: Regime;
  sales: Sale[];
  gains: string;
  losses: string;
  net: string;
  interest: string;
  result: YearResult;
  /** Només Israel. `currencyPart`: guany (o pèrdua) que ve del canvi de divisa i no compta. */
  israel: { surtax: string; currencyPart: string; missingFx: boolean } | null;
};

/**
 * Interessos i dividends: moviments d'ingrés d'una categoria que en porti el nom
 * (a les dades migrades, "Interessos/dividends").
 */
const INTEREST_CATEGORY = sql`c.kind = 'income' and (c.name ilike '%interes%' or c.name ilike '%dividend%'
  or lower(c.name) = any(${roleNamesArray("interest")}::text[]))`;

/** Guany net, interessos i règim de cada any amb dades: l'entrada de la compensació de pèrdues. */
async function loadYears(
  tx: Tx,
  currentYear: number,
): Promise<{ inputs: YearInput[]; regimes: Map<number, Regime>; firstYear: number }> {
  const nets = (await tx.execute(sql`
    select fiscal_year as year, sum(gain_eur)::text as net from tax_disposals group by 1
  `)) as unknown as Row[];
  const interest = (await tx.execute(sql`
    select extract(year from t.date)::int as year, sum(t.amount)::text as total
    from transactions t join categories c on c.id = t.category_id
    where t.status = 'confirmed' and t.amount is not null and ${INTEREST_CATEGORY}
    group by 1
  `)) as unknown as Row[];
  const regimeRows = (await tx.execute(sql`
    select year, regime::text, country, notes from fiscal_years
  `)) as unknown as Row[];
  const [first] = (await tx.execute(sql`
    select extract(year from min(date))::int as year from transactions
  `)) as unknown as Row[];

  const regimes = new Map<number, Regime>(
    regimeRows.map((r) => [
      Number(r.year),
      { regime: r.regime as Regime["regime"], country: String(r.country), notes: (r.notes as string | null) ?? null, explicit: true },
    ]),
  );
  const netByYear = new Map(nets.map((r) => [Number(r.year), String(r.net)]));
  const interestByYear = new Map(interest.map((r) => [Number(r.year), String(r.total)]));
  const years = new Set<number>([...netByYear.keys(), ...regimes.keys(), currentYear]);
  const inputs = [...years].map<YearInput>((year) => ({
    year,
    regime: regimes.get(year)?.regime ?? "irpf",
    net: netByYear.get(year) ?? "0",
    interest: interestByYear.get(year) ?? "0",
  }));
  return { inputs, regimes, firstYear: first?.year ? Number(first.year) : currentYear };
}

const DEFAULT_REGIME: Regime = { regime: "irpf", country: "ES", notes: null, explicit: false };

export async function getFiscalOverview(user: JwtClaims, requestedYear: number | null, currentYear: number): Promise<FiscalOverview> {
  return withRls(user, async (tx) => {
    const { inputs, regimes, firstYear } = await loadYears(tx, currentYear);
    // Només els anys des que hi ha dades a l'app (o amb règim indicat): les vendes de drets de fa anys
    // compten per a la compensació, però no cal mostrar-les com a exercicis.
    const years = inputs
      .map((i) => i.year)
      .filter((y) => y >= firstYear || regimes.has(y))
      .sort((a, b) => b - a);
    const year = requestedYear && years.includes(requestedYear) ? requestedYear : currentYear;
    const results = compensate(inputs);
    const result = results.find((r) => r.year === year)!;

    const rows = (await tx.execute(sql`
      select t.id::text as trade_id, t.date::text, t.side::text, t.quantity::text,
             h.id::text as holding_id, h.name, h.kind::text, h.ticker,
             sum(d.proceeds_eur)::text as proceeds, sum(d.cost_basis_eur)::text as cost, sum(d.gain_eur)::text as gain,
             count(*)::int as lots, min(l.buy_date)::text as first_buy, max(l.buy_date)::text as last_buy
      from tax_disposals d
      join trades t on t.id = d.sell_trade_id
      join holdings h on h.id = t.holding_id
      join tax_lots l on l.id = d.tax_lot_id
      where d.fiscal_year = ${year}
      group by t.id, t.date, t.side, t.quantity, h.id, h.name, h.kind, h.ticker
      order by t.date desc, t.id
    `)) as unknown as Row[];

    const sales = rows.map<Sale>((r) => ({
      tradeId: String(r.trade_id),
      date: String(r.date),
      side: r.side === "rights_sale" ? "rights_sale" : "sell",
      quantity: String(r.quantity),
      holdingId: String(r.holding_id),
      name: String(r.name),
      kind: String(r.kind),
      ticker: (r.ticker as string | null) ?? null,
      proceeds: String(r.proceeds),
      cost: String(r.cost),
      gain: String(r.gain),
      lots: Number(r.lots),
      firstBuy: String(r.first_buy),
      lastBuy: String(r.last_buy),
    }));
    const gains = sales.reduce((s, x) => (new Big(x.gain).gt(0) ? s.plus(x.gain) : s), new Big(0));
    const losses = sales.reduce((s, x) => (new Big(x.gain).lt(0) ? s.plus(x.gain) : s), new Big(0));

    return {
      year,
      years,
      regime: regimes.get(year) ?? DEFAULT_REGIME,
      sales,
      gains: gains.toFixed(2),
      losses: losses.toFixed(2),
      net: result.net,
      interest: result.interest,
      result,
      israel: null,
    };
  });
}

type Disposal = Omit<Sale, "gain" | "lots" | "firstBuy" | "lastBuy"> & { currency: string; buyDate: string };

/** Tot el que cal per aplicar les normes d'Israel, ja en xéquels. `extra`: vendes simulades. */
async function loadIsrael(user: JwtClaims, base: string, today: string, extra: Disposal[] = []) {
  const { disposals, interest, currencies, first, firstYear } = await withRls(user, async (tx) => {
    const disposals = (await tx.execute(sql`
      select t.id::text as "tradeId", t.date::text, case when t.side = 'rights_sale' then 'rights_sale' else 'sell' end as side,
             t.quantity::text, h.id::text as "holdingId", h.name, h.kind::text, h.ticker, h.currency::text,
             d.proceeds_eur::text as proceeds, d.cost_basis_eur::text as cost, l.buy_date::text as "buyDate"
      from tax_disposals d join trades t on t.id = d.sell_trade_id join holdings h on h.id = t.holding_id join tax_lots l on l.id = d.tax_lot_id
      order by t.date desc, t.id
    `)) as unknown as Disposal[];
    const interest = (await tx.execute(sql`
      select t.date::text, t.amount::text from transactions t join categories c on c.id = t.category_id
      where t.status = 'confirmed' and t.amount is not null and ${INTEREST_CATEGORY}
    `)) as unknown as Array<{ date: string; amount: string }>;
    const [first] = (await tx.execute(sql`select extract(year from min(date))::int as year from transactions`)) as unknown as Row[];
    const all = [...disposals, ...extra];
    const dates = [today, ...all.map((d) => d.buyDate), ...interest.map((i) => i.date)];
    return {
      disposals: all,
      interest,
      currencies: [...new Set(["ILS", base, ...all.map((d) => d.currency)])],
      first: dates.reduce((a, b) => (a < b ? a : b)),
      firstYear: first?.year ? Number(first.year) : Number(today.slice(0, 4)),
    };
  });
  await ensureFx(currencies, first, today);
  const fx = (await withRls(user, (tx) =>
    tx.execute(sql`
      select date::text, base::text, rate::text from fx_rates
      where quote = 'EUR' and base in (${sql.join(currencies.map((c) => sql`${c}`), sql`, `)}) order by date
    `),
  )) as unknown as FxPoint[];
  const toIls = fxLookup(fx, "ILS");

  let missingFx = false;
  const sales = new Map<string, Sale & { nominal: string }>();
  const plus = (a: string, b: string) => new Big(a).plus(b).toFixed(2);
  for (const d of disposals) {
    const r = israelSale({ ...d, sellDate: d.date }, base, toIls);
    if (!r) {
      missingFx = true;
      continue;
    }
    const s = sales.get(d.tradeId);
    if (!s) {
      const { tradeId, date, side, quantity, holdingId, name, kind, ticker } = d;
      sales.set(tradeId, {
        tradeId, date, side, quantity, holdingId, name, kind, ticker,
        proceeds: r.proceeds, cost: r.cost, gain: r.real, nominal: r.nominal, lots: 1, firstBuy: d.buyDate, lastBuy: d.buyDate,
      });
      continue;
    }
    s.proceeds = plus(s.proceeds, r.proceeds);
    s.cost = plus(s.cost, r.cost);
    s.gain = plus(s.gain, r.real);
    s.nominal = plus(s.nominal, r.nominal);
    s.lots += 1;
    if (d.buyDate < s.firstBuy) s.firstBuy = d.buyDate;
    if (d.buyDate > s.lastBuy) s.lastBuy = d.buyDate;
  }

  const years = new Map<number, YearInput>();
  const yearOf = (date: string) => {
    const year = Number(date.slice(0, 4));
    if (!years.has(year)) years.set(year, { year, regime: "irpf", net: "0.00", interest: "0.00" });
    return years.get(year)!;
  };
  yearOf(today);
  for (const s of sales.values()) {
    const y = yearOf(s.date);
    y.net = plus(y.net, s.gain);
  }
  for (const i of interest) {
    const rate = toIls(base, i.date);
    if (!rate) {
      missingFx = true;
      continue;
    }
    const y = yearOf(i.date);
    y.interest = plus(y.interest, new Big(i.amount).times(rate).toFixed(2));
  }
  return { sales: [...sales.values()], results: compensateIsrael([...years.values()]), missingFx, firstYear };
}

/** El mateix resum que el d'Espanya, amb les normes d'Israel i en xéquels. `base`: divisa en què es desen els imports. */
export async function getIsraelOverview(user: JwtClaims, requestedYear: number | null, today: string, base: string): Promise<FiscalOverview> {
  const { sales, results, missingFx, firstYear } = await loadIsrael(user, base, today);
  const currentYear = Number(today.slice(0, 4));
  const years = results.map((r) => r.year).filter((y) => y >= firstYear).sort((a, b) => b - a);
  const year = requestedYear && years.includes(requestedYear) ? requestedYear : currentYear;
  const result = results.find((r) => r.year === year)!;
  const own = sales.filter((s) => s.date.startsWith(String(year)));
  const total = (list: string[]) => list.reduce((s, x) => s.plus(x), new Big(0));
  return {
    year,
    years,
    regime: { regime: "irpf", country: "IL", notes: null, explicit: true },
    sales: own,
    gains: total(own.map((s) => s.gain).filter((g) => new Big(g).gt(0))).toFixed(2),
    losses: total(own.map((s) => s.gain).filter((g) => new Big(g).lt(0))).toFixed(2),
    net: result.net,
    interest: result.interest,
    result,
    israel: {
      surtax: result.surtax,
      currencyPart: total(own.map((s) => s.nominal)).minus(total(own.map((s) => s.gain))).toFixed(2),
      missingFx,
    },
  };
}

export type SaleSimulation = {
  proceeds: string;
  cost: string;
  gain: string;
  lots: number;
  firstBuy: string;
  lastBuy: string;
  /** Impost addicional estimat aquest any (null si l'any no és IRPF). */
  taxDelta: string | null;
};

/**
 * Per què no s'ha pogut simular; el text el posa qui crida, en l'idioma de l'usuari.
 * `notEnough` porta les participacions disponibles (text numèric).
 */
export type SaleSimulationError = { error: "notEnough"; available: string } | { error: "failed" };

const SIMULATED_ID = "simulacio";

/**
 * Simula una venda avui passant pel mateix motor FIFO que les vendes reals (scrip, traspassos, drets...),
 * afegint una operació fictícia al final. No escriu res.
 */
export async function simulateSale(
  user: JwtClaims,
  input: { holdingId: string; quantity: string; proceedsEur: string; today: string; country: TaxCountry; base: string },
): Promise<SaleSimulation | SaleSimulationError> {
  const simulated = await withRls(user, async (tx): Promise<{ sale: SaleSimulation; disposals: Disposal[] } | SaleSimulationError> => {
    const [available] = (await tx.execute(sql`
      select coalesce(sum(remaining_qty), 0)::text as qty from tax_lots where holding_id = ${input.holdingId}
    `)) as unknown as Row[];
    if (new Big(input.quantity).gt(String(available?.qty ?? "0"))) {
      return { error: "notEnough", available: String(available?.qty ?? "0") };
    }

    const trades = (await tx.execute(sql`
      select id::text, holding_id::text, date::text, side::text, quantity::text, amount_eur::text,
             transfer_group_id::text, created_at
      from trades order by date
    `)) as unknown as Row[];
    const fifoTrades = trades.map<FifoTrade>((t) => ({
      id: String(t.id),
      holdingId: String(t.holding_id),
      date: String(t.date),
      side: t.side as TradeSide,
      quantity: String(t.quantity),
      amountEur: String(t.amount_eur),
      transferGroupId: (t.transfer_group_id as string | null) ?? null,
      createdAt: new Date(String(t.created_at)).toISOString(),
    }));
    fifoTrades.push({
      id: SIMULATED_ID,
      holdingId: input.holdingId,
      date: input.today,
      side: "sell",
      quantity: input.quantity,
      amountEur: input.proceedsEur,
      createdAt: "9999-12-31T23:59:59.000Z",
    });
    const { disposals, lots } = computeFifo(fifoTrades);
    const mine = disposals.filter((d) => d.sellTradeId === SIMULATED_ID);
    if (mine.length === 0) return { error: "failed" };

    const buyDates = new Map(lots.map((l) => [l.key, l.buyDate]));
    const dates = mine.map((d) => buyDates.get(d.lotKey) ?? input.today).sort();
    const cost = mine.reduce((s, d) => s.plus(d.costBasisEur), new Big(0));
    const gain = mine.reduce((s, d) => s.plus(d.gainEur), new Big(0));

    // Impost: es torna a fer la compensació de l'any amb la venda afegida i es compara.
    const currentYear = Number(input.today.slice(0, 4));
    const { inputs } = await loadYears(tx, currentYear);
    const before = compensate(inputs).find((r) => r.year === currentYear)!;
    const after = compensate(
      inputs.map((i) => (i.year === currentYear ? { ...i, net: new Big(i.net).plus(gain).toFixed(2) } : i)),
    ).find((r) => r.year === currentYear)!;
    const taxDelta = before.tax !== null && after.tax !== null ? new Big(after.tax).minus(before.tax).toFixed(2) : null;

    const [h] = (await tx.execute(sql`select name, kind::text, ticker, currency::text from holdings where id = ${input.holdingId}`)) as unknown as Row[];
    const sale: SaleSimulation = {
      proceeds: new Big(input.proceedsEur).toFixed(2),
      cost: cost.toFixed(2),
      gain: gain.toFixed(2),
      lots: new Set(mine.map((d) => d.lotKey)).size,
      firstBuy: dates[0],
      lastBuy: dates[dates.length - 1],
      taxDelta,
    };
    return {
      sale,
      disposals: mine.map((d) => ({
        tradeId: SIMULATED_ID, date: input.today, side: "sell", quantity: d.quantity, holdingId: input.holdingId,
        name: String(h?.name), kind: String(h?.kind), ticker: null, currency: String(h?.currency),
        proceeds: d.proceedsEur, cost: d.costBasisEur, buyDate: buyDates.get(d.lotKey) ?? input.today,
      })),
    };
  });
  if ("error" in simulated) return simulated;
  if (input.country === "es") return simulated.sale;

  // Un rere l'altre: el primer pot baixar tipus de canvi que falten, i tots dos han de comptar amb els mateixos.
  const after = await loadIsrael(user, input.base, input.today, simulated.disposals);
  const before = await loadIsrael(user, input.base, input.today);
  const sale = after.sales.find((s) => s.tradeId === SIMULATED_ID);
  if (!sale) return { error: "failed" };
  const year = Number(input.today.slice(0, 4));
  const tax = (r: typeof before) => r.results.find((y) => y.year === year)!.tax!;
  return { ...simulated.sale, proceeds: sale.proceeds, cost: sale.cost, gain: sale.gain, taxDelta: new Big(tax(after)).minus(tax(before)).toFixed(2) };
}
