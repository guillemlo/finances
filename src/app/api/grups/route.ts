import { after, NextResponse, type NextRequest } from "next/server";

import { isCurrency } from "@/i18n/config";
import { todayIso } from "@/lib/format";
import { changeHosted, groupByToken, latestRate, readHosted, syncOwner } from "@/lib/split";
import { APP_HEADER, pingApps, rememberApp } from "@/lib/split-notify";
import { currenciesOf, GROUP_VERSION, opSchema, VERSION_HEADER, type OpError, type SplitSnapshot } from "@/lib/split-math";

/**
 * Accés a un grup amb el secret de l'enllaç d'invitació, des de l'app d'una altra persona o des del navegador (/g).
 * Només es mira la capçalera Authorization, mai cap galeta: una altra pàgina web no pot fer servir la sessió de ningú.
 * Només en surt el grup de l'enllaç; res dels comptes ni dels moviments de qui el guarda.
 */
const MAX_BODY = 64_000;

const reply = (body: { group: SplitSnapshot } | { error: OpError | "gone" }, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

const find = (request: NextRequest) => groupByToken(request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1] ?? "");

/**
 * Una app d'abans de les dues monedes llegiria 200 ₪ com 200 €. Quan el grup en barreja, no se li dona res: ho veu com
 * si no hi hagués connexió, guarda els seus canvis i els envia quan s'actualitza.
 */
const outdated = (request: NextRequest, group: SplitSnapshot) => Number(request.headers.get(VERSION_HEADER) ?? 1) < GROUP_VERSION && currenciesOf(group).length > 1;
const askUpdate = () => NextResponse.json({ error: "outdated" }, { status: 426, headers: { "Cache-Control": "no-store" } });

export async function GET(request: NextRequest) {
  const target = await find(request);
  const [from, to] = ["from", "to"].map((k) => request.nextUrl.searchParams.get(k));
  // El canvi d'avui, per a qui mira el grup amb l'enllaç: també cal el secret.
  if (target && isCurrency(from) && isCurrency(to)) return NextResponse.json({ rate: await latestRate(from, to, todayIso()) }, { headers: { "Cache-Control": "no-store" } });
  const group = target && (await readHosted(target.userId, target.id));
  if (group && outdated(request, group)) return askUpdate();
  if (target && group) after(() => rememberApp(target, request.headers.get(APP_HEADER)));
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
  const before = await readHosted(target.userId, target.id);
  if (before && outdated(request, before)) return askUpdate();
  const result = await changeHosted(target.userId, target.id, op.data);
  if ("error" in result) return reply(result, result.error === "gone" ? 404 : 409);
  const { op: kind } = op.data;
  const added = result.snapshot.expenses.filter((e) => kind === "save" && e.id === op.data.expense.id && !before?.expenses.some((x) => x.id === e.id));
  after(async () => {
    await rememberApp(target, request.headers.get(APP_HEADER));
    await Promise.all([syncOwner(target.userId, target.id, added), pingApps(target.id)]);
  });
  return reply({ group: result.snapshot });
}
