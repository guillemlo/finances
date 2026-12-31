/**
 * Quins avisos toca enviar avui (funció pura). Cada avís té una clau única: si ja consta com a enviat, no es repeteix.
 * Els textos surten del diccionari de l'idioma de l'usuari i els imports, en la seva divisa.
 */
import Big from "big.js";

import { DEFAULT_PREFS, type Locale, type Prefs } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";

import { formatMoney } from "./format";
import { currencyOf, shareOf, type SplitExpense, type SplitSnapshot } from "./split-math";

export type Notice = { key: string; title: string; body: string; url: string; tag: string };

export type NoticeState = {
  today: string;
  /** Moviments pendents d'import creats avui pels recurrents variables. */
  newPending: string[];
  /** Categories principals amb pressupost i el que portes gastat aquest mes. */
  budgets: Array<{ id: string; name: string; spent: string; budget: string }>;
  /** Comptes que encara no tenen el saldo d'aquest mes. */
  staleBalances: number;
  /** Fa més de 30 dies de l'última còpia de seguretat (o no n'hi ha cap) i ja hi ha prou dades per perdre. */
  backupDue: boolean;
  alreadySent: Set<string>;
};

export function planNotices(s: NoticeState, prefs: Pick<Prefs, "locale" | "currency"> = DEFAULT_PREFS): Notice[] {
  const t = MESSAGES[prefs.locale].server.notices;
  const notices: Notice[] = [];
  const month = s.today.slice(0, 7);
  const monthNumber = Number(s.today.slice(5, 7));
  const year = Number(s.today.slice(0, 4));
  const add = (n: Notice) => {
    if (!s.alreadySent.has(n.key)) notices.push(n);
  };

  if (s.newPending.length > 0) {
    add({
      key: `pendents:${s.today}`,
      title: t.pending.title,
      body: t.pending.body(t.list(s.newPending)),
      url: "/",
      tag: "pendents",
    });
  }

  for (const b of s.budgets) {
    const budget = new Big(b.budget);
    if (budget.lte(0)) continue;
    const ratio = new Big(b.spent).div(budget);
    const level = ratio.gte(1) ? 100 : ratio.gte(0.8) ? 80 : null;
    if (!level) continue;
    // Si ja s'ha superat, l'avís del 80 % no cal.
    if (level === 80 && s.alreadySent.has(`pressupost:${b.id}:${month}:100`)) continue;
    const pct = Math.round(ratio.times(100).toNumber());
    add({
      key: `pressupost:${b.id}:${month}:${level}`,
      title: level === 100 ? t.budget.over(b.name) : t.budget.near(b.name, pct),
      body: t.budget.body(formatMoney(b.spent, prefs), formatMoney(b.budget, prefs)),
      url: `/moviments?mes=${month}&categoria=${b.id}`,
      tag: `pressupost-${b.id}`,
    });
  }

  if (s.staleBalances > 0) {
    add({
      key: `saldos:${month}`,
      title: t.balances.title,
      body: t.balances.body(s.staleBalances, monthNumber),
      url: "/ajustos/saldos",
      tag: "saldos",
    });
  }

  if (s.backupDue) add({ key: `copia:${month}`, title: t.backup.title, body: t.backup.body, url: "/ajustos/copia", tag: "copia" });

  if (monthNumber === 12) {
    add({
      key: `wrapped:${year}`,
      title: t.wrapped.title(year),
      body: t.wrapped.body,
      url: `/wrapped/${year}`,
      tag: "wrapped",
    });
  } else if (monthNumber === 1) {
    add({
      key: `wrapped-final:${year - 1}`,
      title: t.wrappedFinal.title(year - 1),
      body: t.wrappedFinal.body(year - 1),
      url: `/wrapped/${year - 1}`,
      tag: "wrapped",
    });
  }

  return notices;
}

/**
 * Recordatori del vespre. `days`: dies des de l'últim moviment apuntat a mà (0 = avui; null = mai cap). Si fa més de
 * dues setmanes, només un cop per setmana: insistir cada dia a qui ha deixat de fer servir l'app no ajuda.
 */
export function planEveningNotice(days: number | null, today: string, locale: Locale): Notice | null {
  if (days === null || days <= 0) return null;
  if (days > 14 && days % 7 !== 0) return null;
  const t = MESSAGES[locale].server.notices.evening;
  return {
    key: `vespre:${today}`,
    title: days < 3 ? t.title : t.missedTitle(days),
    body: days < 3 ? t.body : t.missedBody,
    url: "/nou",
    tag: "vespre",
  };
}

/** Més d'aquestes alhora (l'altra app ha estat sense connexió, per exemple) van en un sol avís. */
const MAX_GROUP_NOTICES = 3;

/** Despeses i pagaments que algú altre ha apuntat en un grup compartit. Cada import, en la moneda en què s'ha pagat. */
export function planGroupNotices(linkId: string, group: SplitSnapshot, me: string | null, expenses: SplitExpense[], locale: Locale): Array<Omit<Notice, "key">> {
  const t = MESSAGES[locale].grups;
  const url = `/grups/${linkId}`;
  const name = (id: string) => (id === me ? t.you : (group.members.find((m) => m.id === id)?.name ?? "?"));
  const title = (e: SplitExpense) => (e.kind === "transfer" ? t.transfer(name(e.paidBy), name(e.shares[0].member)) : e.concept);
  const news = expenses.filter((e) => e.kind !== "exchange");
  if (news.length > MAX_GROUP_NOTICES) return [{ title: group.name, body: news.map(title).join(", ").slice(0, 200), url, tag: `grup-${linkId}` }];
  return news.map((e) => {
    const money = (amount: string) => formatMoney(amount, { locale, currency: currencyOf(e, group) });
    const share = shareOf(e, me);
    const detail = e.kind === "transfer" ? [] : [e.paidBy === me ? t.youPaid : t.paidBy(name(e.paidBy)), ...(me ? [share === "0.00" ? t.notYou : t.yourShare(money(share))] : [])];
    return { title: `${title(e)} · ${money(e.amount)}`, body: [group.name, ...detail].join(" · "), url, tag: `grup-${e.id}` };
  });
}
