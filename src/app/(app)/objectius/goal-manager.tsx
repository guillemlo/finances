"use client";

import { useLayoutEffect, useState, useTransition } from "react";

import { deleteGoal, saveGoal } from "@/app/actions/goals";
import { FormRow, FormRows, FormSheet, rowDate, rowInput, rowSelect } from "@/components/form-rows";
import { GoalBar } from "@/components/goal-bar";
import { Icon } from "@/components/icon";
import { Money } from "@/components/money";
import { useMessages, usePrefs } from "@/i18n/prefs";
import { percent } from "@/lib/decimal";
import { dayMonth, formatWhole, moneyParts } from "@/lib/format";
import type { Goal } from "@/lib/goals";

type Draft = { id?: string; name: string; target: string; saved: string; accountId: string; date: string };
const EMPTY: Draft = { name: "", target: "", saved: "", accountId: "", date: "" };

export function GoalManager({ goals, accounts }: { goals: Goal[]; accounts: Array<{ id: string; name: string }> }) {
  const m = useMessages();
  const t = m.objectius;
  const prefs = usePrefs();
  const decimal = moneyParts("0", prefs).decimals.charAt(0);
  const toInput = (v: string) => v.replace(".", decimal).replace(/[.,]00$/, "");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pending, startTransition] = useTransition();
  // Next conserva la pantalla amagada en sortir-ne: el full no ha de tornar obert.
  useLayoutEffect(() => () => setDraft(null), []);

  const open = (d: Draft) => {
    setDraft(d);
    setError(null);
    setConfirm(false);
  };
  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    startTransition(async () => {
      const result = await action().catch(() => ({ ok: false as const, error: m.common.errors.generic }));
      if (!result.ok) return setError(result.error);
      navigator.vibrate?.(10);
      setDraft(null);
    });

  return (
    <>
      {goals.length === 0 && <p className="rounded-3xl bg-surface p-5 text-[15px] text-ink-2">{t.empty}</p>}
      <ul className="flex flex-col gap-2.5">
        {goals.map((g) => {
          const pct = percent(g.saved, g.target) ?? 0;
          return (
            <li key={g.id}>
              <button
                type="button"
                onClick={() => open({ id: g.id, name: g.name, target: toInput(g.target), saved: g.accountId ? "" : toInput(g.saved), accountId: g.accountId ?? "", date: g.date ?? "" })}
                className="flex w-full flex-col gap-2.5 rounded-3xl bg-surface p-4 text-start transition active:opacity-70"
              >
                <span className="flex w-full items-baseline justify-between gap-3">
                  <span className="truncate text-[17px] font-semibold">{g.name}</span>
                  <span className={`shrink-0 font-semibold ${pct >= 100 ? "text-positive" : ""}`}>{m.avui.percent(pct)}</span>
                </span>
                <span className="w-full"><GoalBar saved={g.saved} target={g.target} /></span>
                <span className="flex w-full justify-between gap-3 text-[13px] text-ink-2">
                  <span>
                    <Money amount={g.saved} noCents className="font-semibold text-ink" /> {m.avui.glance.budgetOf} <Money amount={g.target} noCents />
                  </span>
                  {g.date && <span>{dayMonth(g.date, prefs.locale)} {g.date.slice(0, 4)}</span>}
                </span>
                {(g.monthly || g.accountName) && (
                  <span className="text-[13px] text-ink-2">
                    {[g.monthly && t.monthly(formatWhole(g.monthly, prefs)), g.accountName && t.fromAccount(g.accountName)].filter(Boolean).join(" · ")}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={() => open(EMPTY)} className="flex h-14 items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-semibold text-accent-ink">
        <Icon name="plus" size={18} />
        {t.create}
      </button>

      {draft && (
        <FormSheet
          title={draft.id ? t.editGoal : t.create}
          onClose={() => setDraft(null)}
          onSubmit={() => run(() => saveGoal({ ...draft, accountId: draft.accountId || null, date: draft.date || null }))}
        >
          <FormRows>
            <FormRow label={t.name}>
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required maxLength={60} placeholder={t.namePlaceholder} className={rowInput} />
            </FormRow>
            <FormRow label={t.target}>
              <input value={draft.target} onChange={(e) => setDraft({ ...draft, target: e.target.value })} required inputMode="decimal" placeholder="0" className={rowInput} />
            </FormRow>
            <FormRow label={t.date}>
              <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} className={rowDate} />
            </FormRow>
            <FormRow label={t.source}>
              <select value={draft.accountId} onChange={(e) => setDraft({ ...draft, accountId: e.target.value })} className={rowSelect}>
                <option value="">{t.byHand}</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </FormRow>
            {!draft.accountId && (
              <FormRow label={t.saved}>
                <input value={draft.saved} onChange={(e) => setDraft({ ...draft, saved: e.target.value })} inputMode="decimal" placeholder="0" className={rowInput} />
              </FormRow>
            )}
          </FormRows>
            {error && <p role="alert" className="text-sm text-negative">{error}</p>}
            <div className="flex gap-2">
              {draft.id && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => (confirm ? run(() => deleteGoal(draft.id!)) : setConfirm(true))}
                  className={`h-12 flex-1 rounded-full text-[15px] font-semibold ${confirm ? "bg-negative text-ground" : "bg-surface-2 text-negative"}`}
                >
                  {confirm ? m.common.actions.confirmDelete : m.common.actions.delete}
                </button>
              )}
              <button type="submit" disabled={pending} className="h-12 flex-1 rounded-full bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-50">
                {pending ? m.common.actions.saving : m.common.actions.save}
              </button>
            </div>
        </FormSheet>
      )}
    </>
  );
}
