import type { NextRequest } from "next/server";

import { LOGO_DOMAINS } from "@/lib/brands";
import { USER_AGENT } from "@/lib/prices/quotes";

const IMAGE = /^image\/(png|jpeg|webp|x-icon|vnd\.microsoft\.icon)/;

async function download(url: string): Promise<{ body: ArrayBuffer; type: string } | null> {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(5_000) });
  const type = res.headers.get("content-type") ?? "";
  return res.ok && IMAGE.test(type) ? { body: await res.arrayBuffer(), type } : null;
}

/**
 * Logos d'accions i de comerços. Els demana el servidor, no el mòbil: la font no veu ni qui els mira ni des d'on. Només
 * accepta tickers i els webs de la llista. El navegador els guarda un mes.
 */
export async function GET(request: NextRequest) {
  const web = request.nextUrl.searchParams.get("web");
  const stock = request.nextUrl.searchParams.get("accio")?.match(/^([A-Z0-9-]{1,12})\.([A-Z]{1,8})$/);
  const urls: string[] = [];
  if (stock) {
    // EODHD guarda la majoria de logos amb el ticker en majúscules (MSFT.png), però alguns en minúscules (aapl.png).
    const base = `https://eodhd.com/img/logos/${stock[2]}/`;
    urls.push(`${base}${stock[1]}.png`, `${base}${stock[1].toLowerCase()}.png`);
  }
  if (web && LOGO_DOMAINS.has(web)) urls.push(`https://www.google.com/s2/favicons?domain=${web}&sz=128`);
  let failed = false;
  for (const url of urls) {
    try {
      const logo = await download(url);
      if (logo) {
        return new Response(logo.body, {
          headers: { "Content-Type": logo.type, "Cache-Control": "private, max-age=2592000", "X-Content-Type-Options": "nosniff" },
        });
      }
    } catch {
      failed = true;
    }
  }
  return new Response(null, { status: 404, headers: { "Cache-Control": `private, max-age=${failed ? 300 : 86_400}` } });
}
