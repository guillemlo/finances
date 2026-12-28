"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { PrefsProvider, useMessages, usePrefs } from "@/i18n/prefs";
import { dayLabel, formatMoney, moneyParts, parseAmountInput, todayIso } from "@/lib/format";
import {
  applyOp, balances, equalShares, fromCents, isEqualSplit, settlements, shareOf, toCents,
  type Settlement, type SplitExpense, type SplitMember, type SplitOp, type SplitSnapshot,
} from "@/lib/split-math";

import { FormRow, FormRows, FormSheet, rowDate, rowInput, rowSelect } from "./form-rows";
import { Icon } from "./icon";
import { Money } from "./money";
import { Switch } from "./switch";

const POLL_MS = 15_000;

export type BoardResult<V, E extends string> = { ok: true; view: V } | { ok: false; error: E };

/**
 * Estat d'un grup obert: es torna a demanar cada pocs segons mentre es mira i ensenya els canvis propis a l'instant.
 * `load` i `send` diuen d'on surt: de l'app (Server Functions) o de l'enllaç (/api/grups).
 */
export function useGroupBoard<V extends { group: SplitSnapshot }, E extends string>(
  initial: V | null,
  load: () => Promise<BoardResult<V, E>>,
  send: (op: SplitOp, record?: RecordChoice) => Promise<BoardResult<V, E>>,
) {
  const [view, setView] = useState(initial);
  const [error, setError] = useState<E | "offline" | null>(null);
  const [gone, setGone] = useState(false);
  /** Nombre de canvis enviats: una lectura que ha començat abans d'un canvi arriba amb dades velles i es descarta. */
  const changes = useRef(0);
  const inFlight = useRef(0);

  const refresh = useCallback(async () => {
    if (inFlight.current > 0) return;
    const before = changes.current;
    const result = await load().catch(() => null);
    if (!result || before !== changes.current || inFlight.current > 0) return;
    if (result.ok) setView(result.view);
    setGone(!result.ok && result.error === "gone");
  }, [load]);

  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && void refresh();
    // Fora de l'efecte: l'estat només canvia quan arriba la resposta.
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refresh]);

  const act = useCallback(
    async (op: SplitOp, record?: RecordChoice) => {
      setError(null);
      changes.current++;
      inFlight.current++;
      setView((v) => {
        const next = v && applyOp(v.group, op);
        return next && "snapshot" in next ? { ...v, group: next.snapshot } : v;
      });
      const result = await send(op, record).catch(() => ({ ok: false as const, error: "offline" as const }));
      inFlight.current--;
      if (result.ok) {
        if (inFlight.current === 0) setView(result.view);
        navigator.vibrate?.(10);
        return;
      }
      setError(result.error);
      // El que s'havia ensenyat no s'ha desat: es torna al que hi ha de veritat.
      const real = await load().catch(() => null);
      if (real?.ok) setView(real.view);
    },
    [send, load],
  );

  return { view, setView, error, setError, gone, act };
}

/** Només a l'app: què passa amb els moviments de l'usuari. */
export type Records = { auto: boolean; recorded: Record<string, boolean>; categoryId: string | null; categories: Array<{ id: string; name: string }> };
export type RecordChoice = { on: boolean; categoryId: string | null };
type BoardProps = {
  group: SplitSnapshot;
  me: string | null;
  onMe: (id: string) => void;
  onOp: (op: SplitOp, record?: RecordChoice) => void;
  today: string;
  records?: Records;
};

type Draft = {
  id: string;
  isNew: boolean;
  kind: SplitExpense["kind"];
  concept: string;
  amount: string;
  date: string;
  paidBy: string;
  /** Pagament entre dues persones: a qui. */
  to: string;
  mode: "equal" | "exact";
  who: string[];
  exact: Record<string, string>;
  record: boolean;
  categoryId: string;
};

/** Saldos, pagaments i despeses d'un grup. És la mateixa pantalla a l'app i a la pàgina de l'enllaç. */
export function GroupBoard(props: BoardProps) {
  const prefs = usePrefs();
  const { currency } = props.group;
  const inGroup = useMemo(() => ({ ...prefs, currency }), [prefs, currency]);
  return (
    <PrefsProvider prefs={inGroup}>
      <Board {...props} />
    </PrefsProvider>
  );
}

function Board({ group, me, onMe, onOp, today, records }: BoardProps) {
  const m = useMessages();
  const t = m.grups;
  const prefs = usePrefs();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [people, setPeople] = useState(false);
  const [settling, setSettling] = useState<string | null>(null);
  // Next conserva la pantalla amagada en sortir-ne: els fulls no han de tornar oberts.
  useLayoutEffect(
    () => () => {
      setDraft(null);
      setPeople(false);
      setSettling(null);
    },
    [],
  );

  const name = (id: string) => (id === me ? t.you : (group.members.find((x) => x.id === id)?.name ?? "?"));
  const saldo = useMemo(() => balances(group), [group]);
  const payments = useMemo(() => settlements(saldo), [saldo]);
  const mine = me ? (saldo.get(me) ?? "0.00") : null;
  const spent = fromCents(group.expenses.filter((e) => e.kind === "expense").reduce((acc, e) => acc + toCents(e.amount), BigInt(0)));
  const days = [...Map.groupBy(group.expenses, (e) => e.date)];
  const decimal = moneyParts("0", prefs).decimals.charAt(0);
  const toInput = (v: string) => v.replace(".", decimal).replace(/[.,]00$/, "");

  const openNew = () =>
    setDraft({
      id: crypto.randomUUID(), isNew: true, kind: "expense", concept: "", amount: "", date: todayIso(),
      paidBy: me ?? group.members[0]?.id ?? "", to: "", mode: "equal", who: group.members.map((x) => x.id), exact: {},
      record: records?.auto ?? false, categoryId: records?.categoryId ?? "",
    });
  const openExisting = (e: SplitExpense) =>
    setDraft({
      id: e.id, isNew: false, kind: e.kind, concept: e.concept, amount: toInput(e.amount), date: e.date, paidBy: e.paidBy,
      to: e.kind === "transfer" ? e.shares[0].member : "", mode: isEqualSplit(e) ? "equal" : "exact", who: e.shares.map((s) => s.member),
      exact: Object.fromEntries(e.shares.map((s) => [s.member, toInput(s.amount)])),
      record: records?.recorded[e.id] ?? false, categoryId: records?.categoryId ?? "",
    });
  const markPaid = (p: Settlement) => {
    const key = `${p.from}${p.to}`;
    if (settling !== key) return setSettling(key);
    setSettling(null);
    onOp({
      op: "save", isNew: true,
      expense: { id: crypto.randomUUID(), kind: "transfer", concept: "", amount: p.amount, date: todayIso(), paidBy: p.from, shares: [{ member: p.to, amount: p.amount }] },
    });
  };

  return (
    <>
      {me === null ? (
        <section className="flex flex-col gap-3 rounded-3xl bg-surface p-4">
          <div>
            <h2 className="text-[17px] font-semibold">{t.whoAreYou}</h2>
            <p className="text-sm text-ink-2">{t.whoAreYouHint}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {group.members.map((x) => (
              <button key={x.id} type="button" onClick={() => onMe(x.id)} className="h-11 rounded-full bg-surface-2 px-4 text-[15px] font-semibold">
                {x.name}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section className="flex flex-col gap-1.5">
          <span className="text-[15px] text-ink-2">{mine === "0.00" ? t.even : mine!.startsWith("-") ? t.owe : t.owed}</span>
          <Money
            amount={mine!.replace("-", "")}
            className={`text-[52px] leading-none font-semibold tracking-[-0.045em] ${mine === "0.00" ? "" : mine!.startsWith("-") ? "text-negative" : "text-positive"}`}
            centsClassName="opacity-60"
          />
          <span className="text-sm text-ink-2">{t.total(formatMoney(spent, prefs))}</span>
        </section>
      )}

      <button type="button" onClick={openNew} className="flex h-14 shrink-0 items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-semibold text-accent-ink">
        <Icon name="plus" size={18} />
        {t.newExpense}
      </button>

      {payments.length > 0 && (
        <section className="flex flex-col rounded-3xl bg-surface px-4 py-3">
          <h2 className="pb-1 text-[17px] font-semibold">{t.settle}</h2>
          {payments.map((p) => {
            const key = `${p.from}${p.to}`;
            return (
              <div key={key} className="flex items-center gap-2 border-t border-line py-2 text-[15px]">
                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                  <span className="truncate">{name(p.from)}</span>
                  <Icon name="chevronRight" size={14} className="shrink-0 text-ink-3" />
                  <span className="truncate">{name(p.to)}</span>
                </span>
                <Money amount={p.amount} className="shrink-0 font-semibold" />
                <button
                  type="button"
                  onClick={() => markPaid(p)}
                  className={`h-9 shrink-0 rounded-full px-3.5 text-[13px] font-semibold ${settling === key ? "bg-accent text-accent-ink" : "bg-surface-2"}`}
                >
                  {settling === key ? t.confirmPaid : t.paid}
                </button>
              </div>
            );
          })}
        </section>
      )}

      <section className="flex flex-col rounded-3xl bg-surface px-4 py-3">
        <button type="button" onClick={() => setPeople(true)} className="flex items-center justify-between pb-1">
          <h2 className="text-[17px] font-semibold">{t.balances}</h2>
          <span className="flex items-center gap-1 text-[13px] text-ink-2">
            {t.members}
            <Icon name="chevronRight" size={16} />
          </span>
        </button>
        {group.members.map((x) => (
          <div key={x.id} className="flex justify-between gap-3 border-t border-line py-2 text-sm">
            <span className="truncate">{x.name}</span>
            <Money amount={saldo.get(x.id)} signed className="shrink-0 font-semibold" />
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-[17px] font-semibold">{t.expenses}</h2>
        {days.length === 0 && <p className="rounded-3xl bg-surface p-4 text-[15px] text-ink-2">{t.noExpenses}</p>}
        {days.map(([date, items]) => {
          const label = dayLabel(date, today, prefs.locale);
          return (
            <div key={date} className="flex flex-col rounded-3xl bg-surface px-4 py-1.5">
              <span className="flex items-baseline gap-2 pt-1.5 pb-1">
                <span className="text-[13px] font-semibold">{label.title}</span>
                <span className="text-[13px] text-ink-3">{label.subtitle}</span>
              </span>
              {items.map((e) => {
                const share = shareOf(e, me);
                const detail = e.kind === "transfer" ? null : [e.paidBy === me ? t.youPaid : t.paidBy(name(e.paidBy)), me && (share === "0.00" ? t.notYou : t.yourShare(formatMoney(share, prefs)))];
                return (
                  <button key={e.id} type="button" onClick={() => openExisting(e)} className="flex items-center gap-3 border-t border-line py-2.5 text-start transition active:opacity-70">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[15px] font-semibold">{e.kind === "transfer" ? t.transfer(name(e.paidBy), name(e.shares[0].member)) : e.concept}</span>
                      {detail && <span className="truncate text-[13px] text-ink-2">{detail.filter(Boolean).join(" · ")}</span>}
                    </span>
                    <Money amount={e.amount} className={`shrink-0 text-[15px] font-semibold ${e.kind === "transfer" ? "text-ink-2" : ""}`} />
                  </button>
                );
              })}
            </div>
          );
        })}
      </section>

      {draft && (
        <ExpenseSheet
          draft={draft}
          setDraft={setDraft}
          members={group.members}
          name={name}
          me={me}
          records={records}
          onOp={(op, record) => {
            setDraft(null);
            onOp(op, record);
          }}
        />
      )}
      {people && <PeopleSheet group={group} onClose={() => setPeople(false)} onOp={onOp} />}
    </>
  );
}

function ExpenseSheet({ draft, setDraft, members, name, me, records, onOp }: Pick<BoardProps, "me" | "records" | "onOp"> & { draft: Draft; setDraft: (d: Draft | null) => void; members: SplitMember[]; name: (id: string) => string }) {
  const m = useMessages();
  const t = m.grups;
  const prefs = usePrefs();
  const [confirm, setConfirm] = useState(false);
  const transfer = draft.kind === "transfer";
  const amount = parseAmountInput(draft.amount);
  const who = members.filter((x) => draft.who.includes(x.id)).map((x) => x.id);
  const equal = amount ? equalShares(amount, who, draft.id) : [];
  const exact = members.flatMap((x) => {
    const v = parseAmountInput(draft.exact[x.id] ?? "");
    return v && v !== "0.00" ? [{ member: x.id, amount: v }] : [];
  });
  const shares = transfer ? (amount ? [{ member: draft.to, amount }] : []) : draft.mode === "equal" ? equal.filter((s) => s.amount !== "0.00") : exact;
  const rest = amount ? toCents(amount) - shares.reduce((acc, s) => acc + toCents(s.amount), BigInt(0)) : BigInt(0);
  const mine = shares.find((s) => s.member === me)?.amount ?? "0.00";
  const canRecord = records && me && !transfer && mine !== "0.00";
  const valid =
    !(canRecord && draft.record && !draft.categoryId) &&
    amount && amount !== "0.00" && draft.date && shares.length > 0 && rest === BigInt(0) && (transfer ? draft.to && draft.to !== draft.paidBy : draft.concept.trim());
  const toggle = (id: string) => setDraft({ ...draft, who: draft.who.includes(id) ? draft.who.filter((x) => x !== id) : [...draft.who, id] });
  const select = (value: string, onChange: (v: string) => void) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={rowSelect}>
      {members.map((x) => (
        <option key={x.id} value={x.id}>{name(x.id)}</option>
      ))}
    </select>
  );

  return (
    <FormSheet
      title={draft.isNew ? t.newExpense : transfer ? t.editTransfer : t.editExpense}
      onClose={() => setDraft(null)}
      onSubmit={() => {
        if (!valid) return;
        onOp({ op: "save", isNew: draft.isNew, expense: { id: draft.id, kind: draft.kind, concept: transfer ? "" : draft.concept.trim(), amount, date: draft.date, paidBy: draft.paidBy, shares } }, canRecord ? { on: draft.record, categoryId: draft.categoryId || null } : undefined);
      }}
    >
      <FormRows>
        {!transfer && (
          <FormRow label={t.concept}>
            <input value={draft.concept} onChange={(e) => setDraft({ ...draft, concept: e.target.value })} required maxLength={80} placeholder={t.conceptPlaceholder} className={rowInput} />
          </FormRow>
        )}
        <FormRow label={t.amount}>
          <input value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} required inputMode="decimal" placeholder="0" className={rowInput} />
        </FormRow>
        <FormRow label={t.date}>
          <input type="date" value={draft.date} required onChange={(e) => setDraft({ ...draft, date: e.target.value })} className={rowDate} />
        </FormRow>
        <FormRow label={transfer ? t.from : t.payer}>{select(draft.paidBy, (paidBy) => setDraft({ ...draft, paidBy }))}</FormRow>
        {transfer && <FormRow label={t.to}>{select(draft.to, (to) => setDraft({ ...draft, to }))}</FormRow>}
      </FormRows>

      {!transfer && (
        <>
          <div className="flex items-center justify-between gap-3 px-1">
            <span className="text-[15px] font-semibold">{t.splitBetween}</span>
            <div className="flex rounded-full bg-surface p-1">
              {(["equal", "exact"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={draft.mode === mode}
                  onClick={() => setDraft({ ...draft, mode })}
                  className={`h-8 rounded-full px-3 text-[13px] font-semibold ${draft.mode === mode ? "bg-nav-active text-nav-active-ink" : "text-ink-2"}`}
                >
                  {t[mode]}
                </button>
              ))}
            </div>
          </div>
          <FormRows>
            {members.map((x) =>
              draft.mode === "exact" ? (
                <FormRow key={x.id} label={name(x.id)}>
                  <input value={draft.exact[x.id] ?? ""} onChange={(e) => setDraft({ ...draft, exact: { ...draft.exact, [x.id]: e.target.value } })} inputMode="decimal" placeholder="0" className={rowInput} />
                </FormRow>
              ) : (
                <button key={x.id} type="button" role="checkbox" aria-checked={draft.who.includes(x.id)} onClick={() => toggle(x.id)} className="flex min-h-12 items-center gap-3 px-4 text-start">
                  <span className={`flex size-6 items-center justify-center rounded-full ${draft.who.includes(x.id) ? "bg-accent text-accent-ink" : "bg-surface-2"}`}>
                    {draft.who.includes(x.id) && <Icon name="check" size={14} strokeWidth={2.6} />}
                  </span>
                  <span className="flex-1 truncate text-[15px]">{name(x.id)}</span>
                  <Money amount={equal.find((s) => s.member === x.id)?.amount ?? "0.00"} className="text-sm text-ink-2" />
                </button>
              ),
            )}
          </FormRows>
          {draft.mode === "exact" && rest !== BigInt(0) && (
            <p className="px-1 text-sm text-ink-2">{rest > BigInt(0) ? t.missing(formatMoney(fromCents(rest), prefs)) : t.excess(formatMoney(fromCents(-rest), prefs))}</p>
          )}
        </>
      )}

      {canRecord && (
        <FormRows>
          <div className="flex min-h-14 items-center gap-3 px-4">
            <span className="flex-1 text-[15px]">{t.record}</span>
            <Money amount={mine} className={`text-[15px] font-semibold ${draft.record ? "" : "text-ink-3 line-through"}`} />
            <Switch on={draft.record} label={t.record} onChange={(record) => setDraft({ ...draft, record })} />
          </div>
          {draft.record && !records.categoryId && (
            <FormRow label={t.category}>
              <select value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })} required className={rowSelect}>
                <option value="">{t.pickCategory}</option>
                {records.categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </FormRow>
          )}
        </FormRows>
      )}
      {records && me && amount && !canRecord && rest === BigInt(0) && <p className="px-1 text-[13px] text-ink-2">{transfer ? t.transferHint : t.notMine}</p>}

      <div className="flex gap-2">
        {!draft.isNew && (
          <button
            type="button"
            onClick={() => (confirm ? onOp({ op: "delete", id: draft.id }) : setConfirm(true))}
            className={`h-12 flex-1 rounded-full text-[15px] font-semibold ${confirm ? "bg-negative text-ground" : "bg-surface-2 text-negative"}`}
          >
            {confirm ? m.common.actions.confirmDelete : m.common.actions.delete}
          </button>
        )}
        <button type="submit" disabled={!valid} className="h-12 flex-1 rounded-full bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-50">
          {m.common.actions.save}
        </button>
      </div>
    </FormSheet>
  );
}

function PeopleSheet({ group, onClose, onOp }: { group: SplitSnapshot; onClose: () => void; onOp: (op: SplitOp) => void }) {
  const m = useMessages();
  const t = m.grups;
  const [fresh, setFresh] = useState("");
  const [names, setNames] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<"invalid" | "memberInUse" | "limit" | null>(null);
  const run = (op: SplitOp) => {
    const result = applyOp(group, op);
    if ("error" in result) return setFailed(result.error);
    setFailed(null);
    onOp(op);
  };
  const rename = (x: SplitMember) => {
    const next = (names[x.id] ?? x.name).trim();
    if (next && next !== x.name) run({ op: "member", member: { id: x.id, name: next } });
  };
  const add = () => {
    if (!fresh.trim()) return onClose();
    run({ op: "member", member: { id: crypto.randomUUID(), name: fresh.trim() } });
    setFresh("");
  };
  return (
    <FormSheet title={t.members} onClose={onClose} onSubmit={add}>
      <FormRows>
        {group.members.map((x) => (
          <div key={x.id} className="flex min-h-12 items-center gap-3 ps-4 pe-2">
            <input
              aria-label={t.name}
              value={names[x.id] ?? x.name}
              maxLength={40}
              onChange={(e) => setNames({ ...names, [x.id]: e.target.value })}
              onBlur={() => rename(x)}
              className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none"
            />
            <button type="button" aria-label={`${m.common.actions.delete}: ${x.name}`} onClick={() => run({ op: "removeMember", id: x.id })} className="flex size-10 items-center justify-center rounded-full text-ink-3">
              <Icon name="trash" size={18} />
            </button>
          </div>
        ))}
        <FormRow label={t.addMember}>
          <input value={fresh} onChange={(e) => setFresh(e.target.value)} maxLength={40} placeholder={t.name} className={rowInput} />
        </FormRow>
      </FormRows>
      {failed && <p role="alert" className="text-sm text-negative">{t.errors[failed]}</p>}
      <button type="submit" className="h-12 shrink-0 rounded-full bg-accent text-[15px] font-semibold text-accent-ink">
        {fresh.trim() ? m.common.actions.add : m.common.actions.save}
      </button>
    </FormSheet>
  );
}

/** Compartir l'enllaç: el full del sistema al mòbil; on no n'hi ha, es copia. */
export function InviteButton({ url, name, className }: { url: string; name: string; className: string }) {
  const t = useMessages().grups;
  const [copied, setCopied] = useState(false);
  const share = async () => {
    if (navigator.share) {
      await navigator.share({ text: t.inviteText(name), url }).catch(() => {});
      return;
    }
    await navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button type="button" onClick={share} className={className}>
      <Icon name={copied ? "check" : "share"} size={18} />
      {copied ? t.copied : t.invite}
    </button>
  );
}
