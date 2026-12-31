import { after, NextResponse, type NextRequest } from "next/server";

import { linksByToken, refreshAndNotify } from "@/lib/split";

/**
 * L'app que guarda un grup avisa que ha canviat. Només s'hi arriba amb el secret de l'enllaç, no se'n llegeix cap dada
 * i no diu res de qui hi ha: fa que aquesta app torni a demanar el grup on sempre i, si hi ha despeses noves, ho digui.
 */
export async function POST(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1] ?? "";
  const links = await linksByToken(token);
  if (links.length > 0) after(() => Promise.all(links.map((l) => refreshAndNotify(l.userId, l.id).catch((e) => console.error("grups: avís", e)))));
  return new NextResponse(null, { status: links.length > 0 ? 202 : 404, headers: { "Cache-Control": "no-store" } });
}
