import { after, NextResponse, type NextRequest } from "next/server";

import { changeHosted, groupByToken, readHosted, syncOwner } from "@/lib/split";
import { opSchema, type OpError, type SplitSnapshot } from "@/lib/split-math";

/**
 * Accés a un grup amb el secret de l'enllaç d'invitació, des de l'app d'una altra persona o des del navegador (/g).
 * Només es mira la capçalera Authorization, mai cap galeta: una altra pàgina web no pot fer servir la sessió de ningú.
 * Només en surt el grup de l'enllaç; res dels comptes ni dels moviments de qui el guarda.
 */
const MAX_BODY = 64_000;

const reply = (body: { group: SplitSnapshot } | { error: OpError | "gone" }, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

const find = (request: NextRequest) => groupByToken(request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1] ?? "");

export async function GET(request: NextRequest) {
  const target = await find(request);
  const group = target && (await readHosted(target.userId, target.id));
  return group ? reply({ group }) : reply({ error: "gone" }, 404);
}

export async function POST(request: NextRequest) {
  const target = await find(request);
  if (!target) return reply({ error: "gone" }, 404);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return reply({ error: "invalid" }, 413);
  const text = await request.text();
  if (text.length > MAX_BODY) return reply({ error: "invalid" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return reply({ error: "invalid" }, 400);
  }
  const op = opSchema.safeParse(body);
  if (!op.success) return reply({ error: "invalid" }, 400);
  const result = await changeHosted(target.userId, target.id, op.data);
  if ("error" in result) return reply(result, result.error === "gone" ? 404 : 409);
  after(() => syncOwner(target.userId, target.id));
  return reply({ group: result.snapshot });
}
