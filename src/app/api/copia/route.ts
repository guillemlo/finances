import { gunzipSync, gzipSync } from "node:zlib";

import { NextResponse, type NextRequest } from "next/server";

import { getMessages, getPrefs, getUserPrefs, setPrefsCookies } from "@/i18n/server";
import { getClaims } from "@/lib/auth";
import { createBackup, exportSheet, parseBackup, restoreBackup, summarize } from "@/lib/backup";
import { csvStyle } from "@/lib/csv-export";
import { todayIso } from "@/lib/format";

/** Vercel no accepta peticions més grans de 4,5 MB. Comprimida, una còpia de molts anys no hi arriba. */
const MAX_UPLOAD = 4_000_000;
/** Un fitxer petit pot amagar-ne un d'enorme: no se'n descomprimeix més. */
const MAX_TEXT = 80_000_000;

const file = (body: string | Buffer, type: string, name: string) =>
  new NextResponse(typeof body === "string" ? body : new Uint8Array(body), {
    headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });

/** Baixa la còpia sencera, o un full (`?full=moviments` o `?full=operacions`). */
export async function GET(request: NextRequest) {
  const user = await getClaims();
  if (!user) return NextResponse.json({ error: "session" }, { status: 401 });
  const today = todayIso();
  const sheet = request.nextUrl.searchParams.get("full");
  if (sheet === "moviments" || sheet === "operacions") {
    const [m, { locale }] = await Promise.all([getMessages(), getPrefs()]);
    const csv = await exportSheet(user, sheet === "moviments" ? "movements" : "trades", m.copia.sheet, csvStyle(locale));
    return file(csv, "text/csv; charset=utf-8", `finances-${sheet}-${today}.csv`);
  }
  const data = gzipSync(JSON.stringify(await createBackup(user, new Date())));
  return file(data, "application/gzip", `finances-copia-${today}.json.gz`);
}

/** Rep una còpia. Sense `?restaura=1` només diu què hi ha a dins; amb `?restaura=1`, ho substitueix tot. */
export async function POST(request: NextRequest) {
  const user = await getClaims();
  if (!user) return NextResponse.json({ error: "session" }, { status: 401 });
  // Només des de la mateixa app: cap altra pàgina web pot fer que el navegador restauri res.
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.get("host")) return NextResponse.json({ error: "invalid" }, { status: 403 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD) return NextResponse.json({ error: "tooBig" }, { status: 413 });
  const bytes = Buffer.from(await request.arrayBuffer());
  if (bytes.length > MAX_UPLOAD) return NextResponse.json({ error: "tooBig" }, { status: 413 });

  let text: string;
  try {
    text = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes, { maxOutputLength: MAX_TEXT }).toString("utf8") : bytes.toString("utf8");
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const backup = parseBackup(text);
  if (!backup) return NextResponse.json({ error: "invalid" }, { status: 400 });
  if (request.nextUrl.searchParams.get("restaura") !== "1") return NextResponse.json({ summary: summarize(backup) });
  try {
    await restoreBackup(user, backup);
  } catch (e) {
    console.error("restaurar la còpia", e instanceof Error ? e.message.slice(0, 200) : "");
    return NextResponse.json({ error: "failed" }, { status: 422 });
  }
  await setPrefsCookies(await getUserPrefs(user.sub));
  return NextResponse.json({ summary: summarize(backup) });
}
