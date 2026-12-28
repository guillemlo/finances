/**
 * Logos de comerços i d'accions. Un comerç es reconeix pel concepte del moviment («Mercadona», «Spotify família»); si no
 * és a la llista, es queda la icona de la categoria. La llista també és la que limita quins webs pot demanar `/api/logo`.
 */
import { conceptKey } from "./concepts";
import { eodhdSymbol } from "./prices/eodhd";

const DOMAINS: Record<string, string> = {
  mercadona: "mercadona.es", lidl: "lidl.es", aldi: "aldi.es", carrefour: "carrefour.es", "bon preu": "bonpreuesclat.cat", bonpreu: "bonpreuesclat.cat",
  esclat: "bonpreuesclat.cat", caprabo: "caprabo.com", consum: "consum.es", condis: "condis.es", ametller: "ametllerorigen.com", dia: "dia.es",
  alcampo: "alcampo.es", eroski: "eroski.es", "el corte ingles": "elcorteingles.es", "corte ingles": "elcorteingles.es", veritas: "veritas.es",
  netto: "netto.dk", amazon: "amazon.es", aliexpress: "aliexpress.com", ikea: "ikea.com", decathlon: "decathlon.es", zara: "zara.com", "h&m": "hm.com",
  uniqlo: "uniqlo.com", mango: "mango.com", nike: "nike.com", adidas: "adidas.es", primark: "primark.com", shein: "shein.com", vinted: "vinted.es",
  wallapop: "wallapop.com", mediamarkt: "mediamarkt.es", "media markt": "mediamarkt.es", fnac: "fnac.es", abacus: "abacus.coop", "leroy merlin": "leroymerlin.es",
  spotify: "spotify.com", netflix: "netflix.com", hbo: "hbomax.com", disney: "disneyplus.com", filmin: "filmin.es", youtube: "youtube.com",
  icloud: "icloud.com", apple: "apple.com", google: "google.com", openai: "openai.com", chatgpt: "openai.com", claude: "claude.ai", anthropic: "anthropic.com",
  github: "github.com", notion: "notion.so", dropbox: "dropbox.com", adobe: "adobe.com", microsoft: "microsoft.com", canva: "canva.com",
  playstation: "playstation.com", nintendo: "nintendo.com", steam: "steampowered.com", uber: "uber.com", cabify: "cabify.com", bolt: "bolt.eu",
  renfe: "renfe.com", tmb: "tmb.cat", rodalies: "rodalies.gencat.cat", fgc: "fgc.cat", bicing: "bicing.barcelona", vueling: "vueling.com",
  ryanair: "ryanair.com", easyjet: "easyjet.com", iberia: "iberia.com", booking: "booking.com", airbnb: "airbnb.com", blablacar: "blablacar.es",
  repsol: "repsol.es", cepsa: "moeveglobal.com", moeve: "moeveglobal.com", bonarea: "bonarea.com", glovo: "glovoapp.com", "just eat": "just-eat.es",
  "too good to go": "toogoodtogo.com", mcdonalds: "mcdonalds.com", "mcdonald's": "mcdonalds.com", "burger king": "burgerking.es", kfc: "kfc.es",
  starbucks: "starbucks.com", telepizza: "telepizza.es", dominos: "dominospizza.es", "five guys": "fiveguys.es", vodafone: "vodafone.es",
  movistar: "movistar.es", orange: "orange.es", yoigo: "yoigo.com", digi: "digimobil.es", pepephone: "pepephone.com", parlem: "parlem.com",
  endesa: "endesa.com", naturgy: "naturgy.es", iberdrola: "iberdrola.es", holaluz: "holaluz.com", "som energia": "somenergia.coop",
  correos: "correos.es", revolut: "revolut.com", bizum: "bizum.es", paypal: "paypal.com", basicfit: "basic-fit.com", "basic-fit": "basic-fit.com",
  "basic fit": "basic-fit.com", metropolitan: "clubmetropolitan.com", wolt: "wolt.com", shufersal: "shufersal.co.il",
};
export const LOGO_DOMAINS: ReadonlySet<string> = new Set(Object.values(DOMAINS));

// Els noms més llargs primer: «som energia» abans que cap paraula solta.
const NAMES = Object.keys(DOMAINS).sort((a, b) => b.length - a.length);
/** Noms que també són paraules corrents: només si són el concepte sencer («Dia», però no «Menú del dia»). */
const WHOLE_ONLY = new Set(["dia", "mango", "orange", "apple", "bolt", "consum", "google", "metropolitan", "uber", "steam"]);

/** Logo del comerç d'un moviment, o null si no se'n reconeix cap. */
export function merchantLogo(concept: string): string | null {
  const key = conceptKey(concept);
  const words = ` ${key} `;
  const name = NAMES.find((n) => key === n || (!WHOLE_ONLY.has(n) && words.includes(` ${n} `)));
  return name ? `/api/logo?web=${DOMAINS[name]}` : null;
}

/** Logo d'una acció a partir del ticker («NASDAQ:AAPL»). Els fons i les criptomonedes es queden amb les inicials. */
export function stockLogo(p: { ticker: string | null; kind: string }): string | null {
  if (p.kind !== "stock" || !p.ticker) return null;
  const symbol = eodhdSymbol({ key: p.ticker, kind: "stock" });
  return symbol ? `/api/logo?accio=${symbol}` : null;
}
