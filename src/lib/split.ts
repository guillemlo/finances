import "server-only";

import { and, asc, desc, eq, sql } from "drizzle-orm";
import Big from "big.js";
import { randomBytes, randomUUID } from "node:crypto";

import { adminDb, withRls, type JwtClaims, type Tx } from "@/db";
import { splitExpenses, splitGroups, splitLinks, splitMembers, transactions } from "@/db/schema";
import type { Currency } from "@/i18n/config";
import { getUserPrefs } from "@/i18n/server";

import { conceptKey, tidyConcept } from "./concepts";
import { addDays } from "./format";
import { saveFx } from "./market-history";
import { fetchEcbHistory } from "./prices/ecb";
import { TOKEN } from "./split-invite";
import { notifyExpenses } from "./split-notify";
import { applyOp, GROUP_VERSION, opSchema, planEntries, ratePair, snapshotSchema, type EntryRow, type OpError, type SplitExpense, type SplitOp, type SplitSnapshot, type WantedEntry } from "./split-math";
import { callRemote } from "./split-remote";

type Row = Record<string, unknown>;

export const newToken = () => randomBytes(32).toString("base64url");
const asUser = (id: string): JwtClaims => ({ sub: id, role: "authenticated" });
const cents = (v: string) => new Big(v).toFixed(2);

// ---------------------------------------------------------------------------
// El grup, a l'app que el guarda
// ---------------------------------------------------------------------------

async function readGroup(tx: Tx, groupId: string): Promise<SplitSnapshot | null> {
  const [group] = await tx.select().from(splitGroups).where(eq(splitGroups.id, groupId));
  if (!group) return null;
  const members = await tx
    .select({ id: splitMembers.id, name: splitMembers.name })
    .from(splitMembers)
    .where(eq(splitMembers.groupId, groupId))
    .orderBy(asc(splitMembers.createdAt), asc(splitMembers.id));
  const expenses = await tx
    .select()
    .from(splitExpenses)
    .where(eq(splitExpenses.groupId, groupId))
    .orderBy(desc(splitExpenses.date), desc(splitExpenses.createdAt), asc(splitExpenses.id));
  return {
    id: group.id,
    name: group.name,
    currency: group.currency,
    version: GROUP_VERSION,
    members,
    expenses: expenses.map(({ id, kind, concept, amount, currency, date, paidBy, shares, exchange }) => ({
      id, kind, concept, amount: cents(amount), date, paidBy, shares, ...(currency ? { currency } : {}), ...(exchange ? { exchange } : {}),
    })),
  };
}

/** Grup a què dona accés un enllaç. És l'única consulta que es fa sense saber encara de qui és. */
export async function groupByToken(token: string): Promise<{ id: string; userId: string; token: string; apps: string[] } | null> {
  if (!TOKEN.test(token)) return null;
  const [group] = await adminDb.select({ id: splitGroups.id, userId: splitGroups.userId, token: splitGroups.token, apps: splitGroups.apps }).from(splitGroups).where(eq(splitGroups.token, token));
  return group ?? null;
}

/** Qui té, en aquesta app, un grup d'una altra amb aquest secret. */
export async function linksByToken(token: string): Promise<Array<{ id: string; userId: string }>> {
  if (!TOKEN.test(token)) return [];
  return adminDb.select({ id: splitLinks.id, userId: splitLinks.userId }).from(splitLinks).where(and(eq(splitLinks.token, token), sql`${splitLinks.host} is not null`));
}

export const readHosted = (userId: string, groupId: string) => withRls(asUser(userId), (tx) => readGroup(tx, groupId));

/**
 * Desa un canvi al grup, vingui de qui vingui. Es fa sempre amb els permisos de qui guarda el grup (mai com a
 * administrador) i filtrant per grup: un enllaç no pot tocar res de fora del seu.
 */
export async function changeHosted(userId: string, groupId: string, op: SplitOp): Promise<{ snapshot: SplitSnapshot } | { error: OpError | "gone" }> {
  return withRls(asUser(userId), async (tx) => {
    // Un canvi cada vegada: si dues persones apunten alhora, la segona es comprova amb el que ha deixat la primera.
    const [lock] = await tx.select({ id: splitGroups.id }).from(splitGroups).where(eq(splitGroups.id, groupId)).for("update");
    const before = lock && (await readGroup(tx, groupId));
    if (!before) return { error: "gone" as const };
    const result = applyOp(before, op);
    if ("error" in result) return result;
    switch (op.op) {
      case "save": {
        const { id, ...rest } = op.expense;
        // Explícit: en passar una despesa de xéquels a la moneda del grup, la d'abans s'ha d'esborrar.
        const e = { ...rest, currency: rest.currency ?? null, exchange: null };
        if (!op.isNew && !before.expenses.some((x) => x.id === id)) break;
        const saved = await tx
          .insert(splitExpenses)
          .values({ id, groupId, ...e })
          .onConflictDoUpdate({ target: splitExpenses.id, set: { ...e, updatedAt: new Date() }, setWhere: eq(splitExpenses.groupId, groupId) })
          .returning({ id: splitExpenses.id });
        if (saved.length === 0) return { error: "invalid" as const };
        break;
      }
      case "convert": {
        const made = result.snapshot.expenses.find((x) => x.id === op.id);
        if (!made || before.expenses.some((x) => x.id === op.id)) break;
        await tx.insert(splitExpenses).values({ groupId, ...made });
        break;
      }
      case "delete":
        await tx.delete(splitExpenses).where(and(eq(splitExpenses.id, op.id), eq(splitExpenses.groupId, groupId)));
        break;
      case "rename":
        await tx.update(splitGroups).set({ name: op.name }).where(eq(splitGroups.id, groupId));
        break;
      case "member": {
        const saved = await tx
          .insert(splitMembers)
          .values({ id: op.member.id, groupId, name: op.member.name })
          .onConflictDoUpdate({ target: splitMembers.id, set: { name: op.member.name }, setWhere: eq(splitMembers.groupId, groupId) })
          .returning({ id: splitMembers.id });
        if (saved.length === 0) return { error: "invalid" as const };
        break;
      }
      case "removeMember":
        await tx.delete(splitMembers).where(and(eq(splitMembers.id, op.id), eq(splitMembers.groupId, groupId)));
        break;
    }
    return { snapshot: (await readGroup(tx, groupId))! };
  }).catch((e: unknown) => {
    // Un identificador que ja fa servir una altra persona: la RLS no deixa ni veure'l.
    const code = (e as { cause?: { code?: string }; code?: string }).cause?.code ?? (e as { code?: string }).code;
    if (code === "42501" || code === "23505") return { error: "invalid" as const };
    throw e;
  });
}

// ---------------------------------------------------------------------------
// Els grups de l'usuari: els seus i els d'altres apps
// ---------------------------------------------------------------------------

type Link = typeof splitLinks.$inferSelect;
type Queued = { q: string; op: SplitOp };

export type GroupStatus = "ok" | "offline" | "gone";
export type GroupView = {
  linkId: string;
  own: boolean;
  status: GroupStatus;
  /** Canvis que encara no s'han pogut enviar a l'altra app. */
  pending: number;
  group: SplitSnapshot;
  me: string | null;
  autoAdd: boolean;
  categoryId: string | null;
  /** Despeses que l'usuari té (true) o no vol (false) als seus moviments. */
  recorded: Record<string, boolean>;
  /** `host` null: l'enllaç és d'aquesta mateixa app. */
  invite: { host: string | null; token: string } | null;
};

const parseQueue = (raw: unknown[]): Queued[] =>
  raw.flatMap((item) => {
    const { q, op } = (item ?? {}) as { q?: unknown; op?: unknown };
    const parsed = opSchema.safeParse(op);
    return typeof q === "string" && parsed.success ? [{ q, op: parsed.data }] : [];
  });

/** L'última còpia rebuda més els canvis propis que encara no s'han enviat. */
function withQueue(snapshot: SplitSnapshot, queue: Queued[]): SplitSnapshot {
  return queue.reduce((s, { op }) => {
    const next = applyOp(s, op);
    return "error" in next ? s : next.snapshot;
  }, snapshot);
}

async function toView(tx: Tx, link: Link, status: GroupStatus = "ok"): Promise<GroupView | null> {
  let group: SplitSnapshot | null;
  let invite: GroupView["invite"] = null;
  let pending = 0;
  if (link.groupId) {
    group = await readGroup(tx, link.groupId);
    const [own] = await tx.select({ token: splitGroups.token }).from(splitGroups).where(eq(splitGroups.id, link.groupId));
    invite = own ? { host: null, token: own.token } : null;
  } else {
    const parsed = snapshotSchema.safeParse(link.snapshot);
    const queue = parseQueue(link.outbox);
    pending = queue.length;
    group = parsed.success ? withQueue(parsed.data, queue) : null;
    invite = { host: link.host!, token: link.token! };
  }
  if (!group) return null;
  const recorded = (await tx.execute(sql`
    select e.expense_id::text as id, t.id is not null as on from split_entries e left join transactions t on t.id = e.transaction_id where e.link_id = ${link.id}
  `)) as unknown as Array<{ id: string; on: boolean }>;
  return {
    linkId: link.id,
    own: link.groupId !== null,
    status,
    pending,
    group,
    me: group.members.some((m) => m.id === link.memberId) ? link.memberId : null,
    autoAdd: link.autoAdd,
    categoryId: link.categoryId,
    recorded: Object.fromEntries(recorded.map((r) => [r.id, r.on])),
    invite,
  };
}

const findLink = async (tx: Tx, id: string) => (await tx.select().from(splitLinks).where(eq(splitLinks.id, id)))[0] as Link | undefined;

/** Tots els grups tal com es coneixen ara, sense esperar cap altra app. */
export function getGroups(user: JwtClaims): Promise<GroupView[]> {
  return withRls(user, async (tx) => {
    const links = await tx.select().from(splitLinks).orderBy(desc(splitLinks.createdAt));
    const views: GroupView[] = [];
    for (const link of links) {
      const view = await toView(tx, link);
      if (view) views.push(view);
    }
    return views;
  });
}

export function getGroup(user: JwtClaims, linkId: string): Promise<GroupView | null> {
  return withRls(user, async (tx) => {
    const link = await findLink(tx, linkId);
    return link ? toView(tx, link) : null;
  });
}

/** Envia els canvis pendents a l'altra app, per ordre, i en guarda la còpia més nova. */
async function exchange(user: JwtClaims, link: Link): Promise<{ status: GroupStatus; errors: Map<string, OpError>; fresh: SplitExpense[] }> {
  const errors = new Map<string, OpError>();
  const done: string[] = [];
  let status: GroupStatus = "ok";
  let latest: SplitSnapshot | null = null;
  const queue = parseQueue(link.outbox);
  for (const { q, op } of queue) {
    const reply = await callRemote(link.host!, link.token!, op);
    if (reply.status === "offline" || reply.status === "gone") {
      status = reply.status;
      break;
    }
    done.push(q);
    if (reply.status === "ok") latest = reply.group;
    else {
      errors.set(q, reply.error);
      latest = null;
    }
  }
  if (status === "ok" && !latest) {
    const reply = await callRemote(link.host!, link.token!);
    if (reply.status === "ok") latest = reply.group;
    else status = reply.status === "gone" ? "gone" : "offline";
  }
  let fresh: SplitExpense[] = [];
  if (done.length > 0 || latest) {
    await withRls(user, async (tx) => {
      if (latest) {
        // Es compara amb el que hi ha ara, no amb el d'abans d'esperar la resposta: el que acabo d'apuntar jo ja hi és,
        // o a la còpia o a la cua, i no se me n'ha d'avisar.
        const [now] = await tx.select().from(splitLinks).where(eq(splitLinks.id, link.id)).for("update");
        const known = snapshotSchema.safeParse(now?.snapshot);
        const mine = [...queue, ...parseQueue(now?.outbox ?? [])].flatMap(({ op }) => (op.op === "save" ? [op.expense.id] : []));
        const seen = new Set([...mine, ...(known.success ? known.data.expenses.map((e) => e.id) : [])]);
        if (known.success) fresh = latest.expenses.filter((e) => !seen.has(e.id));
      }
      await tx
        .update(splitLinks)
        .set({
          ...(latest ? { snapshot: latest, snapshotAt: new Date() } : {}),
          // Es treuen només els enviats: mentrestant se'n pot haver afegit algun altre.
          outbox: sql`(select coalesce(jsonb_agg(x order by n), '[]'::jsonb) from jsonb_array_elements(${splitLinks.outbox}) with ordinality as o(x, n)
            where not (x->>'q' = any(string_to_array(${done.join(",")}, ','))))`,
        })
        .where(eq(splitLinks.id, link.id));
    });
  }
  return { status, errors, fresh };
}

/** Posa un grup al dia (enviar, rebre i passar la meva part als moviments) i el retorna. */
export async function refreshGroup(user: JwtClaims, linkId: string): Promise<GroupView | null> {
  const link = await withRls(user, (tx) => findLink(tx, linkId));
  if (!link) return null;
  const status = link.host ? (await exchange(user, link)).status : "ok";
  return finish(user, linkId, status);
}

/** El mateix, però sense ningú mirant la pantalla: si algú altre hi ha apuntat despeses, s'envia una notificació. */
export async function refreshAndNotify(userId: string, linkId: string): Promise<GroupView | null> {
  const user = asUser(userId);
  const link = await withRls(user, (tx) => findLink(tx, linkId));
  if (!link) return null;
  const { status, fresh } = link.host ? await exchange(user, link) : { status: "ok" as const, fresh: [] };
  const view = await finish(user, linkId, status);
  if (view) await notifyExpenses(userId, linkId, view.group, view.me, fresh).catch((e) => console.error("grups: notificació", e));
  return view;
}

async function finish(user: JwtClaims, linkId: string, status: GroupStatus): Promise<GroupView | null> {
  const read = () =>
    withRls(user, async (tx) => {
      const link = await findLink(tx, linkId);
      return link ? toView(tx, link, status) : null;
    });
  const view = await read();
  const changed = view && (await syncMovements(user, view).catch((e) => console.error("grups: moviments", e)));
  return changed ? read() : view;
}

const MAX_QUEUE = 200;

export async function changeGroup(user: JwtClaims, linkId: string, op: SplitOp): Promise<{ view: GroupView } | { error: OpError | "gone" }> {
  const link = await withRls(user, (tx) => findLink(tx, linkId));
  if (!link) return { error: "gone" };
  if (link.groupId) {
    const result = await changeHosted(user.sub, link.groupId, op);
    if ("error" in result) return result;
    const view = await finish(user, linkId, "ok");
    return view ? { view } : { error: "gone" };
  }
  const q = randomUUID();
  const queued = await withRls(user, async (tx) => {
    const [current] = await tx.select().from(splitLinks).where(eq(splitLinks.id, linkId)).for("update");
    const snapshot = snapshotSchema.safeParse(current?.snapshot);
    if (!current || !snapshot.success) return { error: "gone" as const };
    const queue = parseQueue(current.outbox);
    if (queue.length >= MAX_QUEUE) return { error: "limit" as const };
    const check = applyOp(withQueue(snapshot.data, queue), op);
    if ("error" in check) return check;
    const outbox = [...queue, { q, op }];
    await tx.update(splitLinks).set({ outbox }).where(eq(splitLinks.id, linkId));
    return { link: { ...current, outbox } };
  });
  if ("error" in queued) return { error: queued.error! };
  const { status, errors } = await exchange(user, queued.link);
  const error = errors.get(q);
  if (error) return { error };
  const view = await finish(user, linkId, status);
  return view ? { view } : { error: "gone" };
}

// ---------------------------------------------------------------------------
// La meva part, als meus moviments
// ---------------------------------------------------------------------------

/** Un tipus de canvi de fa més dies no val: es demana el que falta al BCE. */
const MAX_FX_AGE = 10;

/** Quants euros val una unitat de cada moneda en una data, amb el canvi oficial del BCE. Null si no se sap. */
async function euroRates(currencies: string[], dates: string[]) {
  const needed = [...new Set(currencies)].filter((c) => c !== "EUR");
  if (needed.length === 0 || dates.length === 0) return (base: string): string | null => (base === "EUR" ? "1" : null);
  const load = async () =>
    (await adminDb.execute(sql`
      select base, date::text, rate::text from fx_rates where quote = 'EUR' and base in (${sql.join(needed.map((c) => sql`${c}`), sql`, `)}) order by date
    `)) as unknown as Array<{ base: string; date: string; rate: string }>;
  let rates = await load();
  const rateAt = (base: string, date: string): string | null => {
    if (base === "EUR") return "1";
    const hit = rates.findLast((r) => r.base === base && r.date <= date);
    return hit && hit.date >= addDays(date, -MAX_FX_AGE) ? hit.rate : null;
  };
  const first = dates.reduce((a, b) => (a < b ? a : b));
  const missing = needed.filter((c) => dates.some((d) => !rateAt(c, d)));
  for (const c of missing) await saveFx(await fetchEcbHistory(c, addDays(first, -MAX_FX_AGE)).catch(() => []));
  if (missing.length > 0) rates = await load();
  return rateAt;
}

/** L'últim canvi oficial entre dues monedes, com s'escriu a la pantalla («1 € = 4,02 ₪» → "4.02"). */
export async function latestRate(a: Currency, b: Currency, today: string): Promise<string | null> {
  const { base, quote } = ratePair(a, b);
  const rateAt = await euroRates([a, b], [today]);
  const [x, y] = [rateAt(base, today), rateAt(quote, today)];
  return x && y ? new Big(x).div(y).round(4).toFixed() : null;
}

/** Passats aquests dies des que es va apuntar, el moviment és només de l'usuari: res del que passi al grup el toca. */
const FIXED_AFTER_DAYS = 30;

/** Crea, actualitza o esborra els moviments que surten del grup, si l'usuari ho té activat. */
async function syncMovements(user: JwtClaims, view: GroupView, wants?: string): Promise<boolean> {
  if (!view.me || view.status === "gone") return false;
  const rows = await withRls(user, async (tx) =>
    (await tx.execute(sql`
      select e.expense_id::text as "expenseId", e.transaction_id::text as "transactionId", e.fingerprint,
             coalesce(t.created_at < now() - make_interval(days => ${FIXED_AFTER_DAYS}), false) as fixed
      from split_entries e left join transactions t on t.id = e.transaction_id where e.link_id = ${view.linkId}
    `)) as unknown as EntryRow[],
  );
  const plan = planEntries(view.group, view.me, rows, view.autoAdd || wants !== undefined);
  if (wants) plan.create = plan.create.filter((w) => w.expenseId === wants);
  if (plan.create.length + plan.update.length + plan.remove.length === 0) return false;
  const { currency } = await getUserPrefs(user.sub);
  const wanted = [...plan.create, ...plan.update].filter((w) => w.currency !== currency);
  const rateAt = await euroRates([currency, ...wanted.map((w) => w.currency)], wanted.map((w) => w.date));
  const convert = (w: WantedEntry): string | null => {
    if (w.currency === currency) return w.share;
    const [a, b] = [rateAt(w.currency, w.date), rateAt(currency, w.date)];
    return a && b ? new Big(w.share).times(a).div(b).toFixed(2) : null;
  };

  return withRls(user, async (tx) => {
    // Un concepte que ja has fet servir va a la seva categoria de sempre; la resta, a la que has triat per al grup.
    const used = (await tx.execute(sql`
      select distinct on (t.concept) t.concept, t.category_id::text as category from transactions t join categories c on c.id = t.category_id
      where c.kind = 'expense' order by t.concept, t.date desc, t.created_at desc
    `)) as unknown as Row[];
    const known = new Map(used.map((u) => [conceptKey(String(u.concept)), { concept: String(u.concept), category: String(u.category) }]));
    for (const w of plan.create) {
      const share = convert(w);
      if (!share || share === "0.00") continue;
      const match = known.get(conceptKey(w.concept));
      const categoryId = match?.category ?? view.categoryId;
      if (!categoryId) continue;
      const id = randomUUID();
      // La marca va primer: si dues sincronitzacions coincideixen, només una crea el moviment.
      const claimed = (await tx.execute(sql`
        insert into split_entries (link_id, expense_id, transaction_id, fingerprint) values (${view.linkId}, ${w.expenseId}, ${id}, ${w.fingerprint})
        on conflict do nothing returning 1
      `)) as unknown as Row[];
      if (claimed.length === 0) continue;
      await tx.insert(transactions).values({
        id,
        date: w.date,
        concept: match?.concept ?? tidyConcept(w.concept),
        amount: `-${share}`,
        categoryId,
        notes: view.group.name,
      });
    }
    for (const w of plan.update) {
      const share = convert(w);
      if (!share || share === "0.00") continue;
      const concept = known.get(conceptKey(w.concept))?.concept ?? tidyConcept(w.concept);
      await tx.update(transactions).set({ date: w.date, concept, amount: `-${share}`, updatedAt: new Date() }).where(eq(transactions.id, w.transactionId));
      await tx.execute(sql`update split_entries set fingerprint = ${w.fingerprint} where link_id = ${view.linkId} and expense_id = ${w.expenseId}`);
    }
    for (const r of plan.remove) {
      if (r.transactionId) await tx.delete(transactions).where(eq(transactions.id, r.transactionId));
      await tx.execute(sql`delete from split_entries where link_id = ${view.linkId} and expense_id = ${r.expenseId}`);
    }
    return true;
  });
}

/** Decidir una despesa concreta: la meva part als moviments, o fora, digui el que digui l'opció del grup. */
export async function setRecorded(user: JwtClaims, linkId: string, expenseId: string, on: boolean): Promise<GroupView | null> {
  const view = await getGroup(user, linkId);
  if (!view) return null;
  if ((view.recorded[expenseId] ?? false) !== on || (!on && !(expenseId in view.recorded))) {
    await withRls(user, async (tx) => {
      await tx.execute(sql`
        delete from transactions where id in (select transaction_id from split_entries where link_id = ${linkId} and expense_id = ${expenseId})
      `);
      await tx.execute(sql`delete from split_entries where link_id = ${linkId} and expense_id = ${expenseId}`);
      if (!on) await tx.execute(sql`insert into split_entries (link_id, expense_id, fingerprint) values (${linkId}, ${expenseId}, '')`);
    });
    if (on) await syncMovements(user, view, expenseId);
  }
  return getGroup(user, linkId);
}

/** Després que algú canviï un grup amb l'enllaç: els moviments de qui el guarda. */
export async function syncOwner(userId: string, groupId: string, added: SplitExpense[] = []): Promise<void> {
  const user = asUser(userId);
  const [link] = await withRls(user, (tx) => tx.select({ id: splitLinks.id }).from(splitLinks).where(eq(splitLinks.groupId, groupId)));
  const view = link && (await finish(user, link.id, "ok"));
  if (view) await notifyExpenses(userId, link.id, view.group, view.me, added);
}

/** Feina dels crons: enviar el que hagi quedat pendent i portar el que hi hagi de nou, encara que no s'obri l'app. */
export async function syncAllGroups(): Promise<{ groups: number; offline: number }> {
  const links = await adminDb
    .select({ id: splitLinks.id, userId: splitLinks.userId })
    .from(splitLinks)
    .where(sql`${splitLinks.host} is not null or ${splitLinks.autoAdd}`);
  const views = await Promise.all(links.map((l) => refreshAndNotify(l.userId, l.id).catch(() => null)));
  return { groups: links.length, offline: views.filter((v) => v?.status !== "ok").length };
}
