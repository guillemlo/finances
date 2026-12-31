/**
 * Despeses compartides: tipus, validació i càlculs. Sense base de dades: ho fan servir el servidor i el navegador.
 * Els imports són text («12.50») i es compten en cèntims sencers (BigInt), mai en coma flotant.
 */
import { z } from "zod";

import { CURRENCIES, type Currency } from "@/i18n/config";

const amount = z.string().regex(/^\d{1,9}\.\d{2}$/);
const signedAmount = z.string().regex(/^-?\d{1,12}\.\d{2}$/);
const isoDate = z.iso.date();
const rate = z.string().regex(/^\d{1,6}(\.\d{1,6})?$/).refine((v) => /[1-9]/.test(v));

/** Versió del que s'envien les apps. 2: cada despesa pot anar en la seva moneda. */
export const GROUP_VERSION = 2;
export const VERSION_HEADER = "X-Grups-Version";

export const expenseSchema = z.object({
  id: z.uuid(),
  /** `exchange`: passa els saldos d'una moneda a una altra. No és cap despesa ni cap pagament. */
  kind: z.enum(["expense", "transfer", "exchange"]),
  concept: z.string().trim().max(80),
  amount,
  /** Sense moneda, la del grup. */
  currency: z.enum(CURRENCIES).optional(),
  date: isoDate,
  paidBy: z.uuid(),
  shares: z.array(z.object({ member: z.uuid(), amount })).min(1).max(30),
  exchange: z.object({ to: z.enum(CURRENCIES), rate, moves: z.array(z.object({ member: z.uuid(), out: signedAmount, in: signedAmount })).max(30) }).optional(),
});
export const memberSchema = z.object({ id: z.uuid(), name: z.string().trim().min(1).max(40) });

/** El que rep qui és al grup. No hi va res més de l'app de qui l'hostatja. */
export const snapshotSchema = z.object({
  id: z.uuid(),
  name: z.string().max(60),
  currency: z.enum(CURRENCIES),
  /** La de l'app que guarda el grup. Si no hi és, encara no sap barrejar monedes. */
  version: z.number().int().optional(),
  members: z.array(memberSchema).max(30),
  expenses: z.array(expenseSchema).max(3000),
});

/** Tot el que pot fer qualsevol persona del grup. */
export const opSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("save"), expense: expenseSchema, isNew: z.boolean() }),
  /** Passar tots els saldos de `from` a `to`. Els imports els calcula qui ho aplica, amb els saldos que hi hagi llavors. */
  z.object({ op: z.literal("convert"), id: z.uuid(), by: z.uuid(), date: isoDate, from: z.enum(CURRENCIES), to: z.enum(CURRENCIES), rate }),
  z.object({ op: z.literal("delete"), id: z.uuid() }),
  z.object({ op: z.literal("rename"), name: z.string().trim().min(1).max(60) }),
  z.object({ op: z.literal("member"), member: memberSchema }),
  z.object({ op: z.literal("removeMember"), id: z.uuid() }),
]);

export type SplitExpense = z.infer<typeof expenseSchema>;
export type SplitMember = z.infer<typeof memberSchema>;
export type SplitSnapshot = z.infer<typeof snapshotSchema>;
export type SplitOp = z.infer<typeof opSchema>;
export type OpError = "invalid" | "memberInUse" | "limit";

export const MAX_MEMBERS = 30;
export const MAX_EXPENSES = 3000;

export const toCents = (v: string): bigint => {
  const negative = v.startsWith("-");
  const [i, d = ""] = v.replace("-", "").split(".");
  const cents = BigInt(i || "0") * BigInt(100) + BigInt((d + "00").slice(0, 2));
  return negative ? -cents : cents;
};
export const fromCents = (c: bigint): string => {
  const a = c < BigInt(0) ? -c : c;
  return `${c < BigInt(0) ? "-" : ""}${a / BigInt(100)}.${String(a % BigInt(100)).padStart(2, "0")}`;
};
const ZERO = BigInt(0);

/**
 * Reparteix a parts iguals sense perdre cap cèntim: 10,00 entre tres són 3,34 + 3,33 + 3,33. `seed` (l'id de la
 * despesa) decideix a qui li toquen els cèntims que sobren, perquè no els pagui sempre la mateixa persona.
 */
export function equalShares(total: string, members: string[], seed = ""): Array<{ member: string; amount: string }> {
  const n = BigInt(members.length);
  if (n === ZERO) return [];
  const cents = toCents(total);
  const base = cents / n;
  const extra = Number(cents % n);
  const start = [...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 0) % members.length;
  return members.map((member, i) => ({
    member,
    amount: fromCents(base + ((i - start + members.length) % members.length < extra ? BigInt(1) : ZERO)),
  }));
}

export const isEqualSplit = (e: SplitExpense): boolean => {
  const parts = e.shares.map((s) => toCents(s.amount));
  const max = parts.reduce((a, b) => (a > b ? a : b));
  const min = parts.reduce((a, b) => (a < b ? a : b));
  return max - min <= BigInt(1);
};

type Ledger = Pick<SplitSnapshot, "members" | "expenses" | "currency">;
export const currencyOf = (e: SplitExpense, s: Pick<SplitSnapshot, "currency">): Currency => e.currency ?? s.currency;
export const canMix = (s: SplitSnapshot): boolean => (s.version ?? 1) >= GROUP_VERSION;

/** Les monedes que surten al grup, amb la del grup primer. */
export function currenciesOf(s: Ledger): Currency[] {
  const used = new Set(s.expenses.flatMap((e) => [currencyOf(e, s), ...(e.exchange ? [e.exchange.to] : [])]));
  return [s.currency, ...CURRENCIES.filter((c) => c !== s.currency && used.has(c))];
}

/** Saldo de cada persona en una moneda: positiu si li deuen diners, negatiu si en deu. Sempre sumen zero. */
export function balances(s: Ledger, currency: Currency = s.currency): Map<string, string> {
  const out = new Map(s.members.map((m) => [m.id, ZERO]));
  for (const e of s.expenses) {
    for (const x of e.exchange?.moves ?? []) {
      if (currencyOf(e, s) === currency) out.set(x.member, (out.get(x.member) ?? ZERO) - toCents(x.out));
      if (e.exchange!.to === currency) out.set(x.member, (out.get(x.member) ?? ZERO) + toCents(x.in));
    }
    if (e.exchange || currencyOf(e, s) !== currency) continue;
    out.set(e.paidBy, (out.get(e.paidBy) ?? ZERO) + toCents(e.amount));
    for (const p of e.shares) out.set(p.member, (out.get(p.member) ?? ZERO) - toCents(p.amount));
  }
  return new Map([...out].map(([id, c]) => [id, fromCents(c)]));
}

/** El saldo d'una persona a cada moneda on no està en paus. */
export const openBalances = (s: Ledger, member: string): Array<{ currency: Currency; amount: string }> =>
  currenciesOf(s).flatMap((currency) => {
    const amount = balances(s, currency).get(member) ?? "0.00";
    return amount === "0.00" ? [] : [{ currency, amount }];
  });

/** El canvi entre dues monedes s'escriu sempre igual: quant val 1 `base` en `quote` («1 € = 4,02 ₪»). */
export const ratePair = (a: Currency, b: Currency): { base: Currency; quote: Currency } =>
  CURRENCIES.indexOf(a) < CURRENCIES.indexOf(b) ? { base: a, quote: b } : { base: b, quote: a };

/** Què surt i què entra a cadascú. El que sobra d'arrodonir va a l'import més gros, perquè segueixin sumant zero. */
export function exchangeMoves(saldo: Map<string, string>, from: Currency, to: Currency, value: string) {
  const [i, d = ""] = value.split(".");
  const scale = BigInt(1_000_000);
  const r = BigInt(i + d.padEnd(6, "0"));
  const [mul, div] = ratePair(from, to).base === from ? [r, scale] : [scale, r];
  const convert = (c: bigint) => {
    const abs = ((c < ZERO ? -c : c) * mul * BigInt(2) + div) / (div * BigInt(2));
    return c < ZERO ? -abs : abs;
  };
  const moves = [...saldo].map(([member, v]) => ({ member, out: toCents(v), in: convert(toCents(v)) })).filter((x) => x.out !== ZERO);
  const extra = moves.reduce((acc, x) => acc + x.in, ZERO);
  if (extra !== ZERO) {
    const size = (x: { in: bigint }) => (x.in < ZERO ? -x.in : x.in);
    moves.reduce((a, b) => (size(b) > size(a) ? b : a)).in -= extra;
  }
  return moves.map((x) => ({ member: x.member, out: fromCents(x.out), in: fromCents(x.in) }));
}
const received = (values: string[]) => fromCents(values.map(toCents).reduce((acc, c) => (c > ZERO ? acc + c : acc), ZERO));
/** Total que ha canviat de moneda, en la nova. */
export const exchangedTotal = (e: SplitExpense): string => received(e.exchange?.moves.map((x) => x.in) ?? []);

export type Settlement = { from: string; to: string; amount: string };

/** Pagaments per quedar en paus: qui més deu paga a qui més li deuen, fins que tothom és a zero. */
export function settlements(b: Map<string, string>): Settlement[] {
  const all = [...b].map(([id, v]) => ({ id, c: toCents(v) }));
  const by = (x: { id: string; c: bigint }, y: { id: string; c: bigint }) => (x.c === y.c ? x.id.localeCompare(y.id) : x.c > y.c ? -1 : 1);
  const owed = all.filter((x) => x.c > ZERO).sort(by);
  const owes = all.filter((x) => x.c < ZERO).map((x) => ({ id: x.id, c: -x.c })).sort(by);
  const out: Settlement[] = [];
  let i = 0;
  let j = 0;
  while (i < owes.length && j < owed.length) {
    const c = owes[i].c < owed[j].c ? owes[i].c : owed[j].c;
    out.push({ from: owes[i].id, to: owed[j].id, amount: fromCents(c) });
    owes[i].c -= c;
    owed[j].c -= c;
    if (owes[i].c === ZERO) i++;
    if (owed[j].c === ZERO) j++;
  }
  return out;
}

/** Què li toca pagar a una persona d'una despesa («0.00» si no hi entra). */
export const shareOf = (e: SplitExpense, member: string | null): string => e.shares.find((s) => s.member === member)?.amount ?? "0.00";

/**
 * Aplica un canvi a una còpia del grup, amb les mateixes regles per a tothom: el servidor que el desa, l'app
 * convidada quan l'altra no respon i el navegador.
 */
export function applyOp(s: SplitSnapshot, op: SplitOp): { snapshot: SplitSnapshot } | { error: OpError } {
  switch (op.op) {
    case "save": {
      const e = op.expense;
      const ids = new Set(s.members.map((m) => m.id));
      const people = new Set(e.shares.map((x) => x.member));
      const sum = e.shares.reduce((acc, x) => acc + toCents(x.amount), ZERO);
      const previous = s.expenses.find((x) => x.id === e.id);
      const exists = previous !== undefined;
      // Un canvi de moneda només es fa amb «convert»; i una app antiga llegiria els xéquels com si fossin euros.
      if (e.kind === "exchange" || e.exchange || previous?.kind === "exchange") return { error: "invalid" };
      if (currencyOf(e, s) !== s.currency && !canMix(s)) return { error: "invalid" };
      if (!ids.has(e.paidBy) || people.size !== e.shares.length || [...people].some((p) => !ids.has(p))) return { error: "invalid" };
      if (sum !== toCents(e.amount) || e.shares.some((x) => toCents(x.amount) === ZERO)) return { error: "invalid" };
      if (e.kind === "expense" ? !e.concept : e.shares.length !== 1 || people.has(e.paidBy)) return { error: "invalid" };
      // Algú altre l'ha esborrada mentre s'editava: es queda esborrada.
      if (!exists && !op.isNew) return { snapshot: s };
      if (!exists && s.expenses.length >= MAX_EXPENSES) return { error: "limit" };
      const rest = s.expenses.filter((x) => x.id !== e.id);
      return { snapshot: { ...s, expenses: [e, ...rest].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)) } };
    }
    case "convert": {
      if (!canMix(s) || op.from === op.to || !s.members.some((m) => m.id === op.by)) return { error: "invalid" };
      const moves = exchangeMoves(balances(s, op.from), op.from, op.to, op.rate);
      // Repetit, o algú altre ho ha fet abans: ja no queda res per canviar.
      if (moves.length === 0 || s.expenses.some((x) => x.id === op.id)) return { snapshot: s };
      if (s.expenses.length >= MAX_EXPENSES) return { error: "limit" };
      const amount = received(moves.map((x) => x.out));
      const e: SplitExpense = {
        id: op.id, kind: "exchange", concept: "", amount, currency: op.from, date: op.date, paidBy: op.by,
        shares: [{ member: op.by, amount }], exchange: { to: op.to, rate: op.rate, moves },
      };
      if (!expenseSchema.safeParse(e).success) return { error: "invalid" };
      return { snapshot: { ...s, expenses: [e, ...s.expenses].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)) } };
    }
    case "delete":
      return { snapshot: { ...s, expenses: s.expenses.filter((x) => x.id !== op.id) } };
    case "rename":
      return { snapshot: { ...s, name: op.name } };
    case "member": {
      const exists = s.members.some((m) => m.id === op.member.id);
      const same = (n: string) => n.trim().toLocaleLowerCase() === op.member.name.toLocaleLowerCase();
      if (s.members.some((m) => m.id !== op.member.id && same(m.name))) return { error: "invalid" };
      if (!exists && s.members.length >= MAX_MEMBERS) return { error: "limit" };
      return { snapshot: { ...s, members: exists ? s.members.map((m) => (m.id === op.member.id ? op.member : m)) : [...s.members, op.member] } };
    }
    case "removeMember":
      if (s.expenses.some((e) => e.paidBy === op.id || e.shares.some((x) => x.member === op.id) || e.exchange?.moves.some((x) => x.member === op.id))) return { error: "memberInUse" };
      return { snapshot: { ...s, members: s.members.filter((m) => m.id !== op.id) } };
  }
}

export type EntryRow = { expenseId: string; transactionId: string | null; fingerprint: string; /** Ja no es pot tocar des del grup. */ fixed?: boolean };
export type WantedEntry = { expenseId: string; share: string; currency: Currency; date: string; concept: string; fingerprint: string };

/**
 * Quins moviments s'han de crear, canviar o esborrar perquè reflecteixin la part de `me` a cada despesa. Només compta
 * el que li toca: si ho ha pagat tot per a algú altre, no és cap despesa seva. Els pagaments entre persones, tampoc.
 * Sense `auto` no se'n creen de nous, però els que ja hi ha se segueixen actualitzant.
 */
export function planEntries(s: SplitSnapshot, me: string, rows: EntryRow[], auto: boolean) {
  const wanted: WantedEntry[] = s.expenses
    .filter((e) => e.kind === "expense" && shareOf(e, me) !== "0.00")
    .map((e) => ({
      expenseId: e.id, share: shareOf(e, me), currency: currencyOf(e, s), date: e.date, concept: e.concept,
      fingerprint: `${shareOf(e, me)}|${e.date}|${e.concept}${currencyOf(e, s) === s.currency ? "" : `|${e.currency}`}`,
    }));
  const known = new Map(rows.map((r) => [r.expenseId, r]));
  const alive = new Set(wanted.map((w) => w.expenseId));
  return {
    create: auto ? wanted.filter((w) => !known.has(w.expenseId)) : [],
    update: wanted.flatMap((w) => {
      const row = known.get(w.expenseId);
      return row?.transactionId && !row.fixed && row.fingerprint !== w.fingerprint ? [{ ...w, transactionId: row.transactionId }] : [];
    }),
    remove: rows.filter((r) => !r.fixed && !alive.has(r.expenseId)),
  };
}
