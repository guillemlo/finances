"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { withRls, type JwtClaims } from "@/db";
import { categories, splitGroups, splitLinks, splitMembers } from "@/db/schema";
import { CURRENCIES, isCurrency, type Currency } from "@/i18n/config";
import { requireUser } from "@/lib/auth";
import { changeGroup, getGroup, groupByToken, latestRate, newToken, refreshGroup, setRecorded, type GroupView } from "@/lib/split";
import { todayIso } from "@/lib/format";
import { parseInvite } from "@/lib/split-invite";
import { MAX_MEMBERS, opSchema, type OpError, type SplitOp } from "@/lib/split-math";
import { pingApps } from "@/lib/split-notify";
import { callRemote } from "@/lib/split-remote";

/** Codi d'error: el text el posa la pantalla, en l'idioma de qui mira. */
export type SplitError = OpError | "gone" | "badLink" | "unreachable" | "noCategory";
type ViewResult = { ok: true; view: GroupView } | { ok: false; error: SplitError };
type IdResult = { ok: true; id: string } | { ok: false; error: SplitError };

const uuid = z.uuid();

function revalidate() {
  revalidatePath("/");
  revalidatePath("/grups", "layout");
  revalidatePath("/moviments");
}

const createInput = z.object({
  name: z.string().trim().min(1).max(60),
  currency: z.enum(CURRENCIES),
  me: z.string().trim().min(1).max(40),
  others: z.string().max(1500),
});

export async function createGroup(input: z.input<typeof createInput>): Promise<IdResult> {
  const user = await requireUser();
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { name, currency, me, others } = parsed.data;
  const names = [me, ...others.split(/[,;\n]/).map((n) => n.trim()).filter(Boolean)];
  if (names.length > MAX_MEMBERS || names.some((n) => n.length > 40) || new Set(names.map((n) => n.toLocaleLowerCase())).size !== names.length) return { ok: false, error: "invalid" };
  const id = await withRls(user, async (tx) => {
    const [group] = await tx.insert(splitGroups).values({ name, currency, token: newToken() }).returning({ id: splitGroups.id });
    // Un mil·lisegon entre l'un i l'altre: surten sempre en l'ordre en què s'han escrit.
    const now = Date.now();
    const members = await tx
      .insert(splitMembers)
      .values(names.map((n, i) => ({ groupId: group.id, name: n, createdAt: new Date(now + i) })))
      .returning({ id: splitMembers.id, name: splitMembers.name });
    const [link] = await tx.insert(splitLinks).values({ groupId: group.id, memberId: members.find((x) => x.name === me)!.id }).returning({ id: splitLinks.id });
    return link.id;
  });
  revalidate();
  return { ok: true, id };
}

/** Entrar en un grup amb l'enllaç d'invitació. */
export async function joinGroup(text: string): Promise<IdResult> {
  const user = await requireUser();
  const invite = typeof text === "string" && text.length < 500 ? parseInvite(text, process.env.NODE_ENV !== "production") : null;
  if (!invite) return { ok: false, error: "badLink" };
  // El meu propi enllaç: el grup ja hi és.
  const mine = await groupByToken(invite.token);
  if (mine?.userId === user.sub) {
    const [link] = await withRls(user, (tx) => tx.select({ id: splitLinks.id }).from(splitLinks).where(eq(splitLinks.groupId, mine.id)));
    if (link) return { ok: true, id: link.id };
  }
  const reply = await callRemote(invite.host, invite.token);
  if (reply.status !== "ok") return { ok: false, error: reply.status === "gone" ? "gone" : "unreachable" };
  const id = await withRls(user, async (tx) => {
    // Un enllaç nou d'un grup on ja era (n'han fet un altre): es canvia el secret i es conserva tota la resta.
    const links = await tx.select().from(splitLinks).where(eq(splitLinks.host, invite.host));
    const known = links.find((l) => (l.snapshot as { id?: string } | null)?.id === reply.group.id);
    const values = { token: invite.token, snapshot: reply.group, snapshotAt: new Date() };
    if (known) {
      await tx.update(splitLinks).set(values).where(eq(splitLinks.id, known.id));
      return known.id;
    }
    const [link] = await tx.insert(splitLinks).values({ host: invite.host, ...values }).returning({ id: splitLinks.id });
    return link.id;
  });
  revalidate();
  return { ok: true, id };
}

/** La pantalla el crida en obrir-se i cada pocs segons mentre es mira. */
export async function openGroup(linkId: string): Promise<ViewResult> {
  const user = await requireUser();
  const view = uuid.safeParse(linkId).success ? await refreshGroup(user, linkId) : null;
  return view ? { ok: true, view } : { ok: false, error: "gone" };
}

export async function actOnGroup(linkId: string, op: SplitOp): Promise<ViewResult> {
  const user = await requireUser();
  const parsed = opSchema.safeParse(op);
  if (!uuid.safeParse(linkId).success || !parsed.success) return { ok: false, error: "invalid" };
  const result = await changeGroup(user, linkId, parsed.data);
  if ("error" in result) return { ok: false, error: result.error };
  if (result.view.own) after(() => pingApps(result.view.group.id));
  revalidate();
  return { ok: true, view: result.view };
}

/** El canvi oficial més recent, per proposar-lo en passar els saldos a una sola moneda. */
export async function todayRate(from: Currency, to: Currency): Promise<string | null> {
  await requireUser();
  return isCurrency(from) && isCurrency(to) ? latestRate(from, to, todayIso()) : null;
}

const settingsInput = z.object({ linkId: uuid, memberId: uuid.nullable(), autoAdd: z.boolean(), categoryId: uuid.nullable() });

export async function saveGroupSettings(input: z.input<typeof settingsInput>): Promise<ViewResult> {
  const user = await requireUser();
  const parsed = settingsInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { linkId, memberId, autoAdd, categoryId } = parsed.data;
  const current = await getGroup(user, linkId);
  if (!current) return { ok: false, error: "gone" };
  if (memberId && !current.group.members.some((m) => m.id === memberId)) return { ok: false, error: "invalid" };
  if (autoAdd && !categoryId) return { ok: false, error: "noCategory" };
  if (categoryId && !(await setCategory(user, linkId, categoryId))) return { ok: false, error: "noCategory" };
  await withRls(user, (tx) => tx.update(splitLinks).set({ memberId, autoAdd }).where(eq(splitLinks.id, linkId)));
  const view = await refreshGroup(user, linkId);
  revalidate();
  return view ? { ok: true, view } : { ok: false, error: "gone" };
}

const recordInput = z.object({ linkId: uuid, expenseId: uuid, on: z.boolean(), categoryId: uuid.nullable() });

/** La meva part d'una despesa, als moviments o no. `categoryId`: la del grup, si encara no se n'havia triat cap. */
export async function recordShare(input: z.input<typeof recordInput>): Promise<ViewResult> {
  const user = await requireUser();
  const parsed = recordInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { linkId, expenseId, on, categoryId } = parsed.data;
  if (on && categoryId && !(await setCategory(user, linkId, categoryId))) return { ok: false, error: "noCategory" };
  const view = await setRecorded(user, linkId, expenseId, on);
  revalidate();
  return view ? { ok: true, view } : { ok: false, error: "gone" };
}

const setCategory = (user: JwtClaims, linkId: string, categoryId: string) =>
  withRls(user, async (tx) => {
    const [category] = await tx.select({ id: categories.id }).from(categories).where(and(eq(categories.id, categoryId), eq(categories.kind, "expense")));
    if (category) await tx.update(splitLinks).set({ categoryId }).where(eq(splitLinks.id, linkId));
    return Boolean(category);
  });

/** Fa un enllaç nou: qui tenia l'anterior deixa de poder entrar. Només a l'app que guarda el grup. */
export async function rotateInvite(linkId: string): Promise<ViewResult> {
  const user = await requireUser();
  if (!uuid.safeParse(linkId).success) return { ok: false, error: "invalid" };
  await withRls(user, async (tx) => {
    const [link] = await tx.select({ groupId: splitLinks.groupId }).from(splitLinks).where(eq(splitLinks.id, linkId));
    if (link?.groupId) await tx.update(splitGroups).set({ token: newToken(), apps: [] }).where(eq(splitGroups.id, link.groupId));
  });
  const view = await getGroup(user, linkId);
  return view ? { ok: true, view } : { ok: false, error: "gone" };
}

/** Esborra el grup per a tothom (si és d'aquesta app) o en surt. Els moviments ja apuntats es queden. */
export async function leaveGroup(linkId: string): Promise<{ ok: boolean }> {
  const user = await requireUser();
  if (!uuid.safeParse(linkId).success) return { ok: false };
  await withRls(user, async (tx) => {
    const [link] = await tx.select({ groupId: splitLinks.groupId }).from(splitLinks).where(eq(splitLinks.id, linkId));
    if (link?.groupId) await tx.delete(splitGroups).where(eq(splitGroups.id, link.groupId));
    else await tx.delete(splitLinks).where(eq(splitLinks.id, linkId));
  });
  revalidate();
  return { ok: true };
}
