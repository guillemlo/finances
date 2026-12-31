/**
 * Grups compartits contra el Supabase local (`supabase start`): l'enllaç només obre el seu grup, i dues apps es
 * mantenen al dia. L'«altra app» és la ruta /api/grups de veritat; només se simula la xarxa que hi ha pel mig.
 */
import { createClient } from "@supabase/supabase-js";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { GET, POST } from "@/app/api/grups/route";
import { POST as AVIS } from "@/app/api/grups/avis/route";
import { adminDb, withRls } from "@/db";
import { categories, pushSubscriptions, splitEntries, splitExpenses, splitGroups, splitLinks, splitMembers, transactions } from "@/db/schema";
import { changeGroup, getGroups, newToken, refreshGroup, setRecorded } from "@/lib/split";
import { pingApps } from "@/lib/split-notify";
import { equalShares, openBalances, type SplitExpense, type SplitOp } from "@/lib/split-math";

const later: Array<() => unknown> = [];
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (fn: () => unknown) => void later.push(fn) }));

const pushed: Array<{ userId: string; title: string; body: string; url?: string }> = [];
vi.mock("@/lib/push", () => ({ sendPushToUser: async (userId: string, p: { title: string; body: string; url?: string }) => (pushed.push({ userId, ...p }), { sent: 1, removed: 0 }) }));
const GUEST_APP = "https://convidada.example.com";
vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "convidada.example.com");
/** El que Vercel fa després de respondre, i el que en surti. */
const flush = async () => {
  while (later.length > 0) await later.shift()!();
};

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const HOST = "https://amiga.example.com";
const user = { host: "", guest: "" };
const as = (sub: string) => ({ sub, role: "authenticated" });
let group = "";
let token = "";
let noa = "";
let guiu = "";
let link = "";
let category = "";
let online = true;
let calls: string[] = [];

const request = (secret: string | null, op?: unknown, version: string | null = "2", app: string | null = null) =>
  new NextRequest(`${HOST}/api/grups`, {
    method: op === undefined ? "GET" : "POST",
    headers: { ...(secret === null ? {} : { Authorization: `Bearer ${secret}` }), ...(version ? { "X-Grups-Version": version } : {}), ...(app ? { "X-Grups-App": app } : {}) },
    body: op === undefined ? undefined : typeof op === "string" ? op : JSON.stringify(op),
  });
const expense = (more: Partial<SplitExpense> = {}): SplitExpense => {
  const id = crypto.randomUUID();
  const amount = more.amount ?? "30.00";
  return { id, kind: "expense", concept: "Sopar", amount, date: "2026-12-20", paidBy: noa, shares: equalShares(amount, [noa, guiu], id), ...more };
};
const save = (e: SplitExpense, isNew = true): SplitOp => ({ op: "save", expense: e, isNew });

beforeAll(async () => {
  for (const who of ["host", "guest"] as const) {
    const { data, error } = await admin.auth.admin.createUser({ email: `grups-${who}-${Date.now()}@test.local`, password: "contrasenya-de-test-local", email_confirm: true });
    if (error) throw error;
    user[who] = data.user.id;
  }
  category = await withRls(as(user.guest), async (tx) => (await tx.insert(categories).values({ name: "Viatges", kind: "expense", icon: "plane", color: "sky" }).returning())[0].id);
});

beforeEach(async () => {
  online = true;
  calls = [];
  later.length = 0;
  pushed.length = 0;
  await adminDb.delete(transactions).where(eq(transactions.userId, user.guest));
  token = newToken();
  await withRls(as(user.host), async (tx) => {
    group = (await tx.insert(splitGroups).values({ name: "Roma", token }).returning())[0].id;
    [noa, guiu] = (await tx.insert(splitMembers).values([{ groupId: group, name: "Noa" }, { groupId: group, name: "Guiu" }]).returning()).map((m) => m.id);
    await tx.insert(splitLinks).values({ groupId: group, memberId: noa });
  });
  link = await withRls(as(user.guest), async (tx) => (await tx.insert(splitLinks).values({ host: HOST, token, memberId: guiu, autoAdd: true, categoryId: category }).returning())[0].id);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push(`${init.method} ${url}`);
    if (!online) throw new TypeError("sense connexió");
    const secret = new Headers(init.headers).get("authorization")!.replace("Bearer ", "");
    const app = new Headers(init.headers).get("x-grups-app");
    if (url === `${GUEST_APP}/api/grups/avis`) return AVIS(new NextRequest(url, { method: "POST", headers: { Authorization: `Bearer ${secret}` } }));
    return init.method === "POST" ? POST(request(secret, init.body as string, "2", app)) : GET(request(secret, undefined, "2", app));
  });
  await refreshGroup(as(user.guest), link);
  calls = [];
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  for (const id of Object.values(user)) await admin.auth.admin.deleteUser(id);
});

const movements = () =>
  withRls(as(user.guest), (tx) => tx.select({ id: transactions.id, concept: transactions.concept, amount: transactions.amount, categoryId: transactions.categoryId }).from(transactions).where(eq(transactions.notes, "Roma")));

describe("accés amb l'enllaç", () => {
  test("sense secret, amb un de dolent o amb un d'antic, no hi ha res a veure ni a canviar", async () => {
    for (const bad of [null, "", "x".repeat(43), "' or 1=1 --", token.slice(0, 42), token.toLowerCase()]) {
      expect((await GET(request(bad))).status).toBe(404);
      expect((await POST(request(bad, save(expense())))).status).toBe(404);
    }
    await withRls(as(user.host), (tx) => tx.update(splitGroups).set({ token: newToken() }).where(eq(splitGroups.id, group)));
    expect(await (await GET(request(token))).json()).toEqual({ error: "gone" });
  });

  test("la resposta només porta el grup, sense cap identificador de qui el guarda ni el secret", async () => {
    await POST(request(token, save(expense())));
    const res = await GET(request(token));
    const body = await res.json();
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(Object.keys(body)).toEqual(["group"]);
    expect(Object.keys(body.group).sort()).toEqual(["currency", "expenses", "id", "members", "name", "version"]);
    expect(Object.keys(body.group.expenses[0]).sort()).toEqual(["amount", "concept", "date", "id", "kind", "paidBy", "shares"]);
    expect(JSON.stringify(body)).not.toContain(user.host);
    expect(JSON.stringify(body)).not.toContain(token);
  });

  test("un enllaç no pot tocar les despeses ni la gent d'un altre grup, ni del mateix usuari ni d'un altre", async () => {
    for (const owner of [user.host, user.guest]) {
      const other = await withRls(as(owner), async (tx) => {
        const [g] = await tx.insert(splitGroups).values({ name: "Pis", token: newToken() }).returning();
        const [m] = await tx.insert(splitMembers).values({ groupId: g.id, name: "Laia" }).returning();
        const [e] = await tx.insert(splitExpenses).values({ groupId: g.id, concept: "Llum", amount: "50.00", date: "2026-12-01", paidBy: m.id, shares: [{ member: m.id, amount: "50.00" }] }).returning();
        return { member: m.id, expense: e.id };
      });
      const stolen = expense({ id: other.expense, concept: "Robat" });
      expect((await POST(request(token, save(stolen)))).status).toBe(409);
      await POST(request(token, save(stolen, false)));
      await POST(request(token, { op: "delete", id: other.expense }));
      expect((await POST(request(token, { op: "member", member: { id: other.member, name: "Robada" } }))).status).toBe(409);
      await POST(request(token, { op: "removeMember", id: other.member }));
      expect((await POST(request(token, save(expense({ paidBy: other.member }))))).status).toBe(409);
      const [e] = await adminDb.select().from(splitExpenses).where(eq(splitExpenses.id, other.expense));
      const [m] = await adminDb.select().from(splitMembers).where(eq(splitMembers.id, other.member));
      expect([e.concept, m.name]).toEqual(["Llum", "Laia"]);
    }
  });

  test("rebutja cossos enormes, trencats o amb camps estranys", async () => {
    expect((await POST(request(token, "{"))).status).toBe(400);
    expect((await POST(request(token, "x".repeat(70_000)))).status).toBe(413);
    for (const bad of [{ op: "rotate" }, { op: "delete", id: "1; drop table split_groups" }, save(expense({ amount: "-5.00" })), save({ ...expense(), amount: "1e9" }), save(expense({ concept: "x".repeat(81) }))])
      expect((await POST(request(token, bad))).status).toBe(400);
    expect(await adminDb.select().from(splitExpenses).where(eq(splitExpenses.groupId, group))).toHaveLength(0);
  });

  test("cada usuari només veu els seus grups i enllaços", async () => {
    const seen = await withRls(as(user.guest), async (tx) => [
      ...(await tx.select().from(splitGroups).where(eq(splitGroups.id, group))),
      ...(await tx.select().from(splitMembers).where(eq(splitMembers.groupId, group))),
      ...(await tx.select().from(splitLinks).where(eq(splitLinks.groupId, group))),
    ]);
    expect(seen).toEqual([]);
    await expect(withRls(as(user.guest), (tx) => tx.insert(splitLinks).values({ groupId: group }))).rejects.toThrow();
  });
});

describe("dues apps", () => {
  test("el que apunta una surt a l'altra, i la part de cadascú va als seus moviments", async () => {
    const e = expense();
    const result = await changeGroup(as(user.guest), link, save(e));
    expect(result).toHaveProperty("view.status", "ok");
    const [mine] = (await getGroups(as(user.host))).filter((g) => g.group.id === group);
    expect(mine.group.expenses).toEqual([e]);
    expect(await movements()).toMatchObject([{ concept: "Sopar", amount: "-15.00", categoryId: category }]);

    // Qui guarda el grup la canvia i després l'esborra: a l'altra banda també.
    await POST(request(token, save({ ...e, amount: "50.00", shares: equalShares("50.00", [noa, guiu]) }, false)));
    await refreshGroup(as(user.guest), link);
    expect(await movements()).toMatchObject([{ amount: "-25.00" }]);
    await POST(request(token, { op: "delete", id: e.id }));
    await refreshGroup(as(user.guest), link);
    expect(await movements()).toEqual([]);
  });

  test("sense connexió es guarda a la cua, es veu igualment i s'envia un sol cop quan torna", async () => {
    await refreshGroup(as(user.guest), link);
    online = false;
    const [a, b] = [expense({ concept: "Taxi" }), expense({ concept: "Gelat", amount: "4.00" })];
    await changeGroup(as(user.guest), link, save(a));
    const offline = await changeGroup(as(user.guest), link, save(b));
    expect(offline).toMatchObject({ view: { status: "offline", pending: 2 } });
    expect((offline as { view: { group: { expenses: unknown[] } } }).view.group.expenses).toHaveLength(2);
    expect(await adminDb.select().from(splitExpenses).where(eq(splitExpenses.groupId, group))).toHaveLength(0);

    online = true;
    // Dues pantalles alhora: res per duplicat, ni al grup ni als moviments.
    const views = await Promise.all([refreshGroup(as(user.guest), link), refreshGroup(as(user.guest), link)]);
    expect(views.map((v) => v!.pending)).toEqual([0, 0]);
    expect(await adminDb.select().from(splitExpenses).where(eq(splitExpenses.groupId, group))).toHaveLength(2);
    expect(await movements()).toHaveLength(2);
  });

  test("un moviment que has esborrat tu no torna, i si l'enllaç deixa de valer no es toca res", async () => {
    await changeGroup(as(user.guest), link, save(expense()));
    await changeGroup(as(user.guest), link, save(expense({ concept: "Museu" })));
    const [first] = await movements();
    await withRls(as(user.guest), (tx) => tx.delete(transactions).where(eq(transactions.id, first.id)));
    await refreshGroup(as(user.guest), link);
    expect(await movements()).toHaveLength(1);

    await withRls(as(user.host), (tx) => tx.delete(splitGroups).where(eq(splitGroups.id, group)));
    expect(await refreshGroup(as(user.guest), link)).toMatchObject({ status: "gone" });
    expect(await movements()).toHaveLength(1);
    expect(await adminDb.select().from(splitEntries).where(eq(splitEntries.linkId, link))).toHaveLength(2);
  });

  test("a cada despesa es pot decidir si va als moviments", async () => {
    const [a, b, forNoa] = [expense(), expense({ concept: "Museu" }), expense({ concept: "Regal", paidBy: guiu, shares: [{ member: noa, amount: "30.00" }] })];
    for (const e of [a, b, forNoa]) await changeGroup(as(user.guest), link, save(e));
    expect((await movements()).map((m) => m.concept).sort()).toEqual(["Museu", "Sopar"]);
    expect((await setRecorded(as(user.guest), link, a.id, false))!.recorded).toMatchObject({ [a.id]: false, [b.id]: true });
    await refreshGroup(as(user.guest), link);
    expect((await movements()).map((m) => m.concept)).toEqual(["Museu"]);
    await setRecorded(as(user.guest), link, a.id, true);
    expect(await movements()).toHaveLength(2);

    // Sense l'opció del grup: només les que es demanen, i segueixen els canvis de l'import.
    await withRls(as(user.guest), (tx) => tx.update(splitLinks).set({ autoAdd: false }).where(eq(splitLinks.id, link)));
    const taxi = expense({ concept: "Taxi" });
    await changeGroup(as(user.guest), link, save(taxi));
    expect(await movements()).toHaveLength(2);
    await setRecorded(as(user.guest), link, taxi.id, true);
    await changeGroup(as(user.guest), link, save({ ...taxi, amount: "80.00", shares: equalShares("80.00", [noa, guiu]) }, false));
    expect((await movements()).find((m) => m.concept === "Taxi")).toMatchObject({ amount: "-40.00" });
  });

  test("passats 30 dies, res del que passi al grup toca el moviment; i sortir del grup tampoc", async () => {
    const [old, recent] = [expense({ concept: "Lloguer" }), expense({ concept: "Pa" })];
    await changeGroup(as(user.guest), link, save(old));
    await changeGroup(as(user.guest), link, save(recent));
    await adminDb.execute(sql`update transactions set created_at = now() - interval '31 days' where user_id = ${user.guest} and concept = 'Lloguer'`);
    await POST(request(token, save({ ...old, amount: "2.00", shares: equalShares("2.00", [noa, guiu]) }, false)));
    await refreshGroup(as(user.guest), link);
    expect((await movements()).find((m) => m.concept === "Lloguer")).toMatchObject({ amount: "-15.00" });
    for (const e of [old, recent]) await POST(request(token, { op: "delete", id: e.id }));
    await refreshGroup(as(user.guest), link);
    expect((await movements()).map((m) => m.concept)).toEqual(["Lloguer"]);
    await withRls(as(user.guest), (tx) => tx.delete(splitLinks).where(eq(splitLinks.id, link)));
    expect(await movements()).toHaveLength(1);
  });

  test("una adreça interna desada a la base de dades no es truca mai", async () => {
    await adminDb.update(splitLinks).set({ host: "https://169.254.169.254" }).where(eq(splitLinks.id, link));
    await refreshGroup(as(user.guest), link);
    expect(calls).toEqual([]);
  });
});

describe("dues monedes", () => {
  test("xéquels i euros es guarden com són, es canvien quan es demana i es pot desfer", async () => {
    const ils = expense({ amount: "200.00", currency: "ILS", paidBy: guiu });
    expect(await changeGroup(as(user.guest), link, save(expense()))).toHaveProperty("view");
    expect(await changeGroup(as(user.guest), link, save(ils))).toHaveProperty("view");
    const open = async () => openBalances((await getGroups(as(user.guest)))[0].group, guiu);
    expect(await open()).toEqual([{ currency: "EUR", amount: "-15.00" }, { currency: "ILS", amount: "100.00" }]);

    const id = crypto.randomUUID();
    const convert: SplitOp = { op: "convert", id, by: guiu, date: "2026-12-30", from: "ILS", to: "EUR", rate: "4" };
    await changeGroup(as(user.guest), link, convert);
    expect(await open()).toEqual([{ currency: "EUR", amount: "10.00" }]);
    await changeGroup(as(user.guest), link, { op: "delete", id });
    expect(await open()).toEqual([{ currency: "EUR", amount: "-15.00" }, { currency: "ILS", amount: "100.00" }]);

    // Passar-la a la moneda del grup, sense dir-ne cap: no s'hi ha de quedar la d'abans.
    await changeGroup(as(user.guest), link, save({ ...ils, currency: undefined }, false));
    expect(await open()).toEqual([{ currency: "EUR", amount: "85.00" }]);
  });

  test("una app antiga no rep un grup amb dues monedes, però sí els de sempre", async () => {
    expect((await GET(request(token, undefined, null))).status).toBe(200);
    await changeGroup(as(user.guest), link, save(expense({ currency: "ILS" })));
    expect((await GET(request(token, undefined, null))).status).toBe(426);
    expect((await POST(request(token, save(expense()), null))).status).toBe(426);
    expect((await GET(request(token))).status).toBe(200);
  });
});

test("canviar el nom del grup ho veuen totes dues apps, i no en toca cap altre", async () => {
  const other = await withRls(as(user.host), async (tx) => (await tx.insert(splitGroups).values({ name: "Pis", token: newToken() }).returning())[0].id);
  expect(await changeGroup(as(user.guest), link, { op: "rename", name: "Roma 2027" })).toMatchObject({ view: { group: { name: "Roma 2027" } } });
  const names = await adminDb.select({ id: splitGroups.id, name: splitGroups.name }).from(splitGroups).where(eq(splitGroups.userId, user.host));
  expect(names.find((g) => g.id === group)?.name).toBe("Roma 2027");
  expect(names.find((g) => g.id === other)?.name).toBe("Pis");
  expect((await POST(request(token, { op: "rename", name: "   " }))).status).toBe(400);
});

describe("avisos de despeses noves", () => {
  beforeEach(async () => {
    for (const userId of [user.host, user.guest]) await adminDb.insert(pushSubscriptions).values({ userId, endpoint: `https://push.example.com/${userId}`, p256dh: "x", auth: "x" }).onConflictDoNothing();
    // En obrir el grup, l'app convidada ja s'ha presentat.
    await flush();
    pushed.length = 0;
  });
  const apps = async () => (await adminDb.select({ apps: splitGroups.apps }).from(splitGroups).where(eq(splitGroups.id, group)))[0].apps;

  test("qui guarda el grup rep el que apunta l'altra persona, i qui ho apunta no rep res", async () => {
    expect(await apps()).toEqual([GUEST_APP]);
    const e = expense({ paidBy: guiu });
    await changeGroup(as(user.guest), link, save(e));
    await flush();
    expect(pushed).toMatchObject([{ userId: user.host, title: "Sopar · 30,00\u00a0€", body: "Roma · Ha pagat Guiu · la teva part, 15,00\u00a0€" }]);
    // Editar-la o tornar-la a enviar no torna a avisar.
    await changeGroup(as(user.guest), link, save({ ...e, concept: "Sopar al port" }, false));
    await POST(request(token, save(e)));
    await flush();
    expect(pushed).toHaveLength(1);
  });

  test("l'app convidada se n'assabenta de seguida, posa el grup al dia i avisa un sol cop", async () => {
    const [own] = (await getGroups(as(user.host))).filter((g) => g.group.id === group);
    const e = expense({ amount: "200.00", currency: "ILS" });
    await changeGroup(as(user.host), own.linkId, save(e));
    await Promise.all([pingApps(group), pingApps(group)]);
    await flush();
    expect(pushed).toMatchObject([{ userId: user.guest, title: "Sopar · 200,00\u00a0₪", body: "Roma · Ha pagat Noa · la teva part, 100,00\u00a0₪", url: `/grups/${link}` }]);
    expect((await getGroups(as(user.guest))).find((g) => g.linkId === link)!.group.expenses).toEqual([e]);
  });

  test("un avís sense secret bo no fa res, i qui marxa del grup deixa de rebre'n", async () => {
    const avis = (secret: string) => AVIS(new NextRequest(`${GUEST_APP}/api/grups/avis`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } }));
    expect((await avis(newToken())).status).toBe(404);
    expect(later).toHaveLength(0);
    await withRls(as(user.guest), (tx) => tx.delete(splitLinks).where(eq(splitLinks.id, link)));
    await pingApps(group);
    expect(await apps()).toEqual([]);
  });

  test("no es pot fer que l'app truqui a una adreça interna", async () => {
    for (const bad of ["http://169.254.169.254", "https://10.0.0.1", "https://localhost", "https://db.internal", "https://a.com:8443", "javascript:alert(1)", "https://a.com/x"]) {
      await GET(request(token, undefined, "2", bad));
      await flush();
    }
    expect(await apps()).toEqual([GUEST_APP]);
  });
});
