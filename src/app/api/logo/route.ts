import type { NextRequest } from "next/server";

import { LOGO_DOMAINS } from "@/lib/brands";
import { USER_AGENT } from "@/lib/prices/quotes";

/** Per sota d'aquesta mida, la resposta és la icona genèrica de «sense logo». */
const MIN_BYTES = 500;

/**
 * Logos d'accions i de comerços. Els demana el servidor, no el mòbil: la font no veu ni qui els mira ni des d'on. Només
 * accepta tickers i els webs de la llista. El navegador els guarda un mes.
 */
export async function GET(request: NextRequest) {
  const web = request.nextUrl.searchParams.get("web");
  const stock = request.nextUrl.searchParams.get("accio")?.match(/^([A-Z0-9-]{1,12})\.([A-Z]{1,8})$/);
  const url = stock
    ? `https://eodhd.com/img/logos/${stock[2]}/${stock[2] === "US" ? stock[1].toLowerCase() : stock[1]}.png`
    : web && LOGO_DOMAINS.has(web)
      ? `https://www.google.com/s2/favicons?domain=${web}&sz=128`
      : null;
  const missing = (seconds: number) => new Response(null, { status: 404, headers: { "Cache-Control": `private, max-age=${seconds}` } });
  if (!url) return missing(86_400);
  try {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(6_000) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(png|jpeg|webp|x-icon|vnd\.microsoft\.icon)/.test(type)) return missing(86_400);
    const body = await res.arrayBuffer();
    if (body.byteLength < MIN_BYTES) return missing(86_400);
    return new Response(body, {
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=2592000", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return missing(300);
  }
}
