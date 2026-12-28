import "server-only";

import { sql } from "drizzle-orm";

import { adminDb } from "@/db";

import { addDays } from "./format";
import { fetchEcbHistory } from "./prices/ecb";
import { isSuspicious, type FxQuote, type HoldingKind, type PriceProvider } from "./prices/quotes";

type Row = Record<string, unknown>;

/** Quantes posicions es completen cada dia: EODHD gratuït dona 20 consultes diàries, i el cron ja en gasta una per posició. */
const HISTORIES_PER_RUN = 5;
/** L'històric gratuït d'EODHD i el que es demana a Coinbase: un any. */
const HISTORY_DAYS = 365;

export async function saveFx(rates: FxQuote[]) {
  for (let i = 0; i < rates.length; i += 500) {
    const values = rates.slice(i, i + 500).map((f) => sql`(${f.date}::date, ${f.base}, ${f.quote}, ${f.rate}::numeric)`);
    await adminDb.execute(sql`
      insert into fx_rates (date, base, quote, rate) values ${sql.join(values, sql`, `)} on conflict (date, base, quote) do nothing
    `);
  }
}

/**
 * Completa els tipus de canvi del BCE des de la primera operació de cada divisa (una sola consulta per tota la sèrie).
 * Sense ells no es pot saber quina part d'un guany és del preu i quina del canvi. Si ja hi són, no demana res.
 */
export async function backfillFx(userId?: string): Promise<number> {
  const mine = userId ? sql`and h.user_id = ${userId}` : sql``;
  const rows = (await adminDb.execute(sql`
    with needed as (
      select h.currency::text as cur, min(t.date) as since from holdings h join trades t on t.holding_id = h.id where true ${mine} group by 1
      union all
      select pr.currency::text, min(t.date) from profiles pr join trades t on t.user_id = pr.user_id
      where true ${userId ? sql`and pr.user_id = ${userId}` : sql``} group by 1
    ), wanted as (select cur, min(since) as since from needed where cur <> 'EUR' group by cur)
    select cur, since::text from wanted
    where not exists (select 1 from fx_rates f where f.base = wanted.cur and f.quote = 'EUR' and f.date <= wanted.since)
  `)) as unknown as Row[];
  let saved = 0;
  for (const r of rows) {
    // Uns dies de marge: si la primera compra cau en cap de setmana, compta el tipus del divendres.
    const rates = await fetchEcbHistory(String(r.cur), addDays(String(r.since), -10));
    await saveFx(rates);
    saved += rates.length;
  }
  return saved;
}

/** Demana l'històric de preus de les posicions que encara no en tenen, o d'una de concreta. Per defecte no trepitja cap preu desat. */
export async function backfillPrices(
  providers: PriceProvider[],
  today: string,
  /** `replace`: s'ha corregit el codi o la divisa; els preus nous substitueixen els que hi havia. */
  only?: { holdingId: string; replace?: boolean },
): Promise<number> {
  const rows = (await adminDb.execute(sql`
    select h.id::text, h.user_id::text, h.kind::text, h.currency::text,
           upper(coalesce(nullif(h.ticker, ''), h.isin)) as key,
           greatest((select min(t.date) from trades t where t.holding_id = h.id), ${today}::date - ${HISTORY_DAYS}::int)::text as since,
           (select p.price::text from prices p where p.holding_id = h.id order by p.date desc limit 1) as last_price
    from holdings h
    where h.is_active and coalesce(nullif(h.ticker, ''), h.isin) is not null
      and exists (select 1 from trades t where t.holding_id = h.id)
      ${only ? sql`and h.id = ${only.holdingId}` : sql``}
      -- Li falta l'històric: té menys preus que setmanes han passat des de la compra (o d'un any ençà).
      and (${Boolean(only?.replace)}::boolean or (select count(*) from prices p where p.holding_id = h.id)
          <= (${today}::date - greatest((select min(t.date) from trades t where t.holding_id = h.id), ${today}::date - ${HISTORY_DAYS}::int)) / 7)
    order by random() limit ${HISTORIES_PER_RUN}
  `)) as unknown as Row[];
  let saved = 0;
  for (const r of rows) {
    const ref = { key: String(r.key), kind: r.kind as HoldingKind, currency: String(r.currency) };
    const provider = providers.find((p) => p.covers(ref) && (only || p.history));
    if (!provider) continue;
    const from = addDays(String(r.since), -7);
    const found = await (provider.history ? provider.history(ref, from) : provider.fetch([ref]).then((f) => f.quotes)).catch(() => []);
    const quotes = found.map((q) => ({ ...q, date: q.date ?? today }));
    const latest = quotes.reduce<(typeof quotes)[number] | null>((best, q) => (!best || q.date > best.date ? q : best), null);
    if (!latest || (!only?.replace && isSuspicious((r.last_price as string | null) ?? null, latest.price))) continue;
    const values = quotes.map((q) => sql`(${String(r.user_id)}::uuid, ${String(r.id)}::uuid, ${q.date}::date, ${q.price}::numeric, ${q.currency})`);
    const first = quotes.reduce((min, q) => (q.date < min ? q.date : min), today);
    await adminDb.transaction(async (tx) => {
      if (only?.replace) await tx.execute(sql`delete from prices where holding_id = ${String(r.id)} and date >= ${first}::date`);
      await tx.execute(sql`
        insert into prices (user_id, holding_id, date, price, currency) values ${sql.join(values, sql`, `)}
        on conflict (holding_id, date) do nothing
      `);
    });
    saved += quotes.length;
  }
  return saved;
}

const lastEnsure = new Map<string, number>();
/** Assegura que hi ha tipus de canvi d'aquestes divises des de `since` fins fa pocs dies. Mai llança cap error. */
export async function ensureFx(currencies: string[], since: string, today: string): Promise<void> {
  for (const base of new Set(currencies.filter((c) => c !== "EUR"))) {
    const [range] = (await adminDb.execute(sql`
      select min(date)::text as first, max(date)::text as last from fx_rates where base = ${base} and quote = 'EUR'
    `)) as unknown as Row[];
    const old = !range?.first || String(range.first) > since;
    if (!old && String(range.last) >= addDays(today, -7)) continue;
    if (Date.now() - (lastEnsure.get(`${base} ${since}`) ?? 0) < 600_000) continue;
    lastEnsure.set(`${base} ${since}`, Date.now());
    await fetchEcbHistory(base, addDays(old ? since : String(range.last), -10)).then(saveFx).catch((e) => console.error("tipus de canvi", base, e));
  }
}

const lastTry = new Map<string, number>();
/** Per cridar-lo des d'una pàgina: com a molt un intent cada 10 minuts, i sense llançar mai cap error. */
export async function backfillFxOnce(userId: string): Promise<void> {
  if (Date.now() - (lastTry.get(userId) ?? 0) < 600_000) return;
  lastTry.set(userId, Date.now());
  await backfillFx(userId).catch((e) => console.error("tipus de canvi", e));
}
