import { addDays } from "@/lib/format";

import { toDecimal, USER_AGENT, type PriceProvider, type PriceQuote } from "./quotes";

/**
 * Cripto: preu spot de l'API pública de Coinbase (documentada, sense clau). És el mateix preu que mostra
 * l'app de Coinbase. El ticker de la posició és el parell, p. ex. "ETH-EUR" (o "ETH", que s'entén en euros).
 */
export const coinbaseProvider: PriceProvider = {
  name: "coinbase",
  covers: (h) => h.kind === "crypto",
  async fetch(holdings) {
    const quotes = [];
    const skipped = [];
    for (const h of holdings) {
      const pair = coinbasePair(h.key);
      try {
        const res = await fetch(`https://api.coinbase.com/v2/prices/${encodeURIComponent(pair)}/spot`, {
          headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        });
        const parsed = res.ok ? parseCoinbaseSpot(await res.json()) : null;
        if (parsed) quotes.push({ key: h.key, ...parsed });
        else skipped.push(h.key);
      } catch {
        skipped.push(h.key);
      }
    }
    return { quotes, skipped };
  },
  async history(h, from) {
    const pair = coinbasePair(h.key);
    const quotes: PriceQuote[] = [];
    // L'API pública dona com a molt 300 dies per consulta.
    for (let start = from; start <= new Date().toISOString().slice(0, 10); start = addDays(start, 300)) {
      const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(pair)}/candles?granularity=86400&start=${start}&end=${addDays(start, 299)}`;
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) break;
      quotes.push(...parseCoinbaseCandles(await res.json()).map((c) => ({ key: h.key, ...c, currency: pair.split("-")[1] })));
    }
    return quotes;
  },
};

/** Espelmes diàries: [hora, mínim, màxim, obertura, tancament, volum]. */
export function parseCoinbaseCandles(body: unknown): Array<{ date: string; price: string }> {
  if (!Array.isArray(body)) return [];
  return body.flatMap((row) => {
    const time = Array.isArray(row) && typeof row[0] === "number" ? row[0] : null;
    const price = Array.isArray(row) ? toDecimal(row[4]) : null;
    return time && price ? [{ date: new Date(time * 1000).toISOString().slice(0, 10), price }] : [];
  });
}

export function coinbasePair(key: string): string {
  const k = key.trim().toUpperCase();
  return k.includes("-") ? k : `${k}-EUR`;
}

export function parseCoinbaseSpot(body: unknown): { price: string; currency: string } | null {
  const data = (body as { data?: { amount?: unknown; currency?: unknown } } | null)?.data;
  const price = toDecimal(data?.amount);
  const currency = typeof data?.currency === "string" ? data.currency.toUpperCase() : null;
  return price && currency && /^[A-Z]{3}$/.test(currency) ? { price, currency } : null;
}
