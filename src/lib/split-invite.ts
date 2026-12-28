/**
 * Enllaç d'invitació: `https://app-de-qui-crea-el-grup/g#<secret>`. El secret va darrere de «#» perquè els navegadors
 * no l'envien mai al servidor: no queda a cap registre ni a la capçalera Referer.
 */
export const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const isIp = (host: string) => host.startsWith("[") || /^[\d.]+$/.test(host);

export const inviteUrl = (origin: string, token: string) => `${origin}/g#${token}`;

/**
 * Adreça a què es podrà connectar el servidor, o null. Només webs públics amb https: així un enllaç manipulat no pot
 * fer que l'app truqui a la seva pròpia xarxa interna. `allowLocal`, només en desenvolupament.
 */
export function parseInvite(text: string, allowLocal = false): { host: string; token: string } | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  const token = url.hash.slice(1);
  if (url.pathname.replace(/\/$/, "") !== "/g" || !TOKEN.test(token) || url.username || url.password) return null;
  const name = url.hostname.toLowerCase();
  if (allowLocal && name === "localhost") return { host: url.origin, token };
  if (url.protocol !== "https:" || url.port || isIp(name) || !name.includes(".") || /\.(local|localhost|internal|lan|home|arpa)\.?$/.test(name)) return null;
  return { host: url.origin, token };
}
