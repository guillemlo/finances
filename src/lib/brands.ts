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
  renfe: "www.renfe.com", tmb: "tmb.cat", rodalies: "rodalies.gencat.cat", fgc: "fgc.cat", bicing: "bicing.barcelona", vueling: "vueling.com",
  ryanair: "ryanair.com", easyjet: "easyjet.com", iberia: "iberia.com", booking: "booking.com", airbnb: "airbnb.com", blablacar: "blablacar.es",
  repsol: "repsol.es", cepsa: "moeveglobal.com", moeve: "moeveglobal.com", bonarea: "bonarea.com", glovo: "glovoapp.com", "just eat": "just-eat.es",
  "too good to go": "toogoodtogo.com", mcdonalds: "mcdonalds.com", "mcdonald's": "mcdonalds.com", "burger king": "burgerking.es", kfc: "kfc.es",
  starbucks: "starbucks.com", telepizza: "telepizza.es", dominos: "dominospizza.es", "five guys": "fiveguys.es", vodafone: "vodafone.es",
  movistar: "movistar.es", orange: "orange.es", yoigo: "yoigo.com", digi: "digimobil.es", pepephone: "pepephone.com", parlem: "parlem.com",
  endesa: "endesa.com", naturgy: "naturgy.es", iberdrola: "iberdrola.es", holaluz: "holaluz.com", "som energia": "somenergia.coop",
  correos: "correos.es", revolut: "revolut.com", bizum: "bizum.es", paypal: "paypal.com", basicfit: "basic-fit.com", "basic-fit": "basic-fit.com",
  "basic fit": "basic-fit.com", metropolitan: "clubmetropolitan.com", wolt: "wolt.com", shufersal: "shufersal.co.il",
  yego: "rideyego.com", cooltra: "cooltra.com", bm: "bmsupermercados.es", "rema 1000": "rema1000.dk", rema1000: "rema1000.dk", fotex: "foetex.dk",
  "7eleven": "7-eleven.com", "7-eleven": "7-eleven.com", swapfiets: "swapfiets.com", "google workspace": "workspace.google.com", patreon: "patreon.com",
  vercel: "vercel.com", serpapi: "serpapi.com", scrapingbee: "scrapingbee.com", goiko: "goiko.com", "5 guys": "fiveguys.es",
  acciona: "acciona.com", iati: "iatiseguros.com", weward: "wewardapp.com", cocacola: "coca-cola.com", "coca cola": "coca-cola.com", "coca-cola": "coca-cola.com",
  tcasual: "tmb.cat", "t casual": "tmb.cat", "t-casual": "tmb.cat", ouigo: "ouigo.com", iryo: "iryo.eu", flixbus: "flixbus.es", freenow: "free-now.com",
  sephora: "sephora.es", bershka: "bershka.com", "pull&bear": "pullandbear.com", "pull and bear": "pullandbear.com", "massimo dutti": "massimodutti.com",
  temu: "temu.com", asos: "asos.com", "tiger": "flyingtiger.com", "uber eats": "ubereats.com", audible: "audible.com",
};

/** Bancs i brókers (interessos i comptes). Les carteres automàtiques de MyInvestor es diuen com estils de música. */
const BANKS: Record<string, string> = {
  myinvestor: "myinvestor.es", "cartera metal": "myinvestor.es", "cartera rock": "myinvestor.es", "cartera pop": "myinvestor.es", "cartera indie": "myinvestor.es",
  n26: "n26.com", revolut: "revolut.com", wise: "wise.com", "trade republic": "traderepublic.com", degiro: "degiro.com", "interactive brokers": "interactivebrokers.com",
  ibkr: "interactivebrokers.com", indexa: "indexacapital.com", finizens: "finizens.com", inbestme: "inbestme.com", caixabank: "caixabank.es", imagin: "imagin.com",
  "la caixa": "caixabank.es", bbva: "bbva.es", sabadell: "bancsabadell.com", santander: "santander.com", openbank: "openbank.es", ing: "ing.es",
  coinbase: "coinbase.com", "kraken pro": "kraken.com", binance: "binance.com", bit2me: "bit2me.com",
};

/** Gestores: el nom del fons comença o acaba amb el seu. */
const MANAGERS: Record<string, string> = {
  vanguard: "vanguard.com", ishares: "ishares.com", blackrock: "blackrock.com", fidelity: "fidelity.com", amundi: "amundi.com",
};

/** Empreses cotitzades, per si la font de logos no té el ticker (p. ex. una acció americana comprada a Alemanya). */
const COMPANIES: Record<string, string> = {
  microsoft: "microsoft.com", "novo nordisk": "novonordisk.com", uber: "uber.com", cipher: "ciphermining.com", "ast spacemobile": "ast-science.com",
  centrus: "centrusenergy.com", apple: "apple.com", alphabet: "google.com", google: "google.com", amazon: "amazon.com", mastercard: "mastercard.com",
  visa: "visa.com", nvidia: "nvidia.com", tesla: "tesla.com", meta: "meta.com", netflix: "netflix.com", asml: "asml.com", santander: "santander.com",
  inditex: "inditex.com", iberdrola: "iberdrola.com", bbva: "bbva.com", palantir: "palantir.com", amd: "amd.com", intel: "intel.com", "kraken robotics": "krakenrobotics.com",
  coinbase: "coinbase.com", paypal: "paypal.com", disney: "disney.com", "coca cola": "coca-cola.com", "coca-cola": "coca-cola.com",
};

const COINS: Record<string, string> = {
  BTC: "bitcoin.org", ETH: "ethereum.org", SOL: "solana.com", ADA: "cardano.org", XRP: "ripple.com", DOT: "polkadot.com", LINK: "chain.link",
  LTC: "litecoin.org", DOGE: "dogecoin.com", POL: "polygon.technology", MATIC: "polygon.technology", AVAX: "avax.network",
};
const COIN_NAMES: Record<string, string> = { bitcoin: "BTC", ethereum: "ETH", solana: "SOL", cardano: "ADA", ripple: "XRP" };

export const LOGO_DOMAINS: ReadonlySet<string> = new Set([DOMAINS, BANKS, MANAGERS, COMPANIES, COINS].flatMap((d) => Object.values(d)));

// Els noms més llargs primer: «som energia» abans que cap paraula solta.
const byLength = (d: Record<string, string>) => Object.keys(d).sort((a, b) => b.length - a.length);
const NAMES = byLength(DOMAINS);
/** Domini de la primera marca que surt sencera dins del nom («iShares US Index» → iShares). */
function find(list: Record<string, string>, name: string): string | null {
  const words = ` ${conceptKey(name)} `;
  const hit = byLength(list).find((n) => words.includes(` ${n} `));
  return hit ? list[hit] : null;
}
const webLogo = (domain: string | null | undefined) => (domain ? `/api/logo?web=${domain}` : null);
/** Noms que també són paraules corrents: només si són el concepte sencer («Dia», però no «Menú del dia»). */
const WHOLE_ONLY = new Set(["dia", "mango", "orange", "apple", "bolt", "consum", "google", "metropolitan", "uber", "steam", "bm", "tiger"]);

/** Logo del comerç d'un moviment, o null si no se'n reconeix cap. */
export function merchantLogo(concept: string): string | null {
  const key = conceptKey(concept);
  const words = ` ${key} `;
  const name = NAMES.find((n) => key === n || (!WHOLE_ONLY.has(n) && words.includes(` ${n} `)));
  if (name) return webLogo(DOMAINS[name]);
  // «Dividend Novo Nordisk» i «Interessos N26»: el logo de qui paga.
  if (/^dividends? /.test(key)) return webLogo(find(COMPANIES, key));
  return webLogo(find(BANKS, key));
}

/** Logo d'un compte pel seu nom («MyInvestor Cartera Metal»). */
export const accountLogo = (name: string): string | null => webLogo(find(BANKS, name));

/**
 * Logo d'una posició. Accions: pel ticker («NASDAQ:AAPL») i, si la font no el té, pel nom de l'empresa. Fons: el de la
 * gestora. Criptomonedes: el de la moneda. Si no se sap, es queden les inicials.
 */
export function holdingLogo(p: { name: string; ticker: string | null; kind: string }): string | null {
  if (p.kind === "fund") return webLogo(find(MANAGERS, p.name));
  if (p.kind === "crypto") {
    const coin = p.ticker?.split(":").pop()!.split("-")[0].toUpperCase() ?? "";
    return webLogo(COINS[coin] ?? COINS[COIN_NAMES[conceptKey(p.name)] ?? ""]);
  }
  if (p.kind !== "stock") return null;
  const symbol = p.ticker ? eodhdSymbol({ key: p.ticker, kind: "stock" }) : null;
  const web = find(COMPANIES, p.name);
  // `v`: els navegadors guarden un dia els logos que no hi havia; en canviar la manera de buscar-los, s'ha de canviar.
  return symbol ? `/api/logo?v=2&accio=${symbol}${web ? `&web=${web}` : ""}` : webLogo(web);
}
