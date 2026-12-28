/**
 * Només permet redireccions internes (evita que `next` porti a un altre domini). Es resol com ho faria el navegador,
 * que ignora tabulacions i salts de línia i tracta «\\» com «/»: «/<tab>/altre.com» també és un altre domini.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (!next?.startsWith("/")) return "/";
  const base = "https://app.invalid";
  try {
    const url = new URL(next, base);
    const path = url.pathname + url.search + url.hash;
    return url.origin === base && !path.startsWith("//") ? path : "/";
  } catch {
    return "/";
  }
}
