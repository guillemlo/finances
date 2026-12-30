"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useState, useTransition } from "react";

import { createGroup, joinGroup } from "@/app/actions/split";
import { FormRow, FormRows, FormSheet, rowInput, rowSelect } from "@/components/form-rows";
import { Icon } from "@/components/icon";
import { Money } from "@/components/money";
import { CURRENCIES, CURRENCY_SYMBOLS, type Currency } from "@/i18n/config";
import { PrefsProvider, useMessages, usePrefs } from "@/i18n/prefs";

type Item = { id: string; name: string; people: number; /** Null si encara no ha dit qui és. */ open: Array<{ currency: Currency; amount: string }> | null };
type Sheet = { type: "create"; name: string; currency: Currency; me: string; others: string } | { type: "join"; link: string };

export function GroupList({ groups }: { groups: Item[] }) {
  const m = useMessages();
  const t = m.grups;
  const prefs = usePrefs();
  const router = useRouter();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  useLayoutEffect(() => () => setSheet(null), []);

  const open = (s: Sheet) => {
    setError(null);
    setSheet(s);
  };
  const submit = () =>
    startTransition(async () => {
      if (!sheet) return;
      const result = await (sheet.type === "create" ? createGroup(sheet) : joinGroup(sheet.link)).catch(() => null);
      if (!result?.ok) return setError(result ? t.errors[result.error] : m.common.errors.generic);
      setSheet(null);
      router.push(`/grups/${result.id}`);
    });

  return (
    <>
      {groups.length === 0 && <p className="rounded-3xl bg-surface p-5 text-[15px] text-ink-2">{t.empty}</p>}
      <ul className="flex flex-col gap-2.5">
        {groups.map((g) => (
          <li key={g.id}>
            <Link href={`/grups/${g.id}`} className="flex items-center gap-3 rounded-3xl bg-surface p-4 transition active:opacity-70">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-2">
                <Icon name="users" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[17px] font-semibold">{g.name}</span>
                <span className="text-[13px] text-ink-2">{t.people(g.people)}</span>
              </span>
              {g.open?.length === 0 && <span className="shrink-0 text-[13px] text-ink-2">{t.even}</span>}
              {g.open && g.open.length > 0 && (
                <span className="flex shrink-0 flex-col items-end gap-0.5">
                  {g.open.map((b) => (
                    <span key={b.currency} className="flex items-baseline gap-1.5">
                      <span className="text-[13px] text-ink-2">{b.amount.startsWith("-") ? t.owe : t.owed}</span>
                      <PrefsProvider prefs={{ ...prefs, currency: b.currency }}>
                        <Money amount={b.amount.replace("-", "")} className={`font-semibold ${b.amount.startsWith("-") ? "text-negative" : "text-positive"}`} centsClassName="opacity-60" />
                      </PrefsProvider>
                    </span>
                  ))}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <button type="button" onClick={() => open({ type: "join", link: "" })} className="h-14 flex-1 rounded-full bg-surface text-[15px] font-semibold">
          {t.join}
        </button>
        <button
          type="button"
          onClick={() => open({ type: "create", name: "", currency: prefs.currency, me: "", others: "" })}
          className="flex h-14 flex-1 items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-semibold text-accent-ink"
        >
          <Icon name="plus" size={18} />
          {t.create}
        </button>
      </div>

      {sheet && (
        <FormSheet title={sheet.type === "create" ? t.create : t.join} onClose={() => setSheet(null)} onSubmit={submit}>
          {sheet.type === "create" ? (
            <>
              <FormRows>
                <FormRow label={t.name}>
                  <input value={sheet.name} onChange={(e) => setSheet({ ...sheet, name: e.target.value })} required maxLength={60} placeholder={t.namePlaceholder} className={rowInput} />
                </FormRow>
                <FormRow label={t.currency}>
                  <select value={sheet.currency} onChange={(e) => setSheet({ ...sheet, currency: e.target.value as Currency })} className={rowSelect}>
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>{`${CURRENCY_SYMBOLS[c]} ${c}`}</option>
                    ))}
                  </select>
                </FormRow>
                <FormRow label={t.myName}>
                  <input value={sheet.me} onChange={(e) => setSheet({ ...sheet, me: e.target.value })} required maxLength={40} className={rowInput} />
                </FormRow>
                <FormRow label={t.others}>
                  <input value={sheet.others} onChange={(e) => setSheet({ ...sheet, others: e.target.value })} maxLength={1500} placeholder={t.othersPlaceholder} className={rowInput} />
                </FormRow>
              </FormRows>
              <p className="px-1 text-[13px] text-ink-2">{t.othersHint}</p>
            </>
          ) : (
            <>
              <FormRows>
                <FormRow label={t.link}>
                  <input value={sheet.link} onChange={(e) => setSheet({ type: "join", link: e.target.value })} required type="url" autoCapitalize="none" autoCorrect="off" placeholder="https://…/g#…" className={rowInput} />
                </FormRow>
              </FormRows>
              <p className="px-1 text-[13px] text-ink-2">{t.joinHint}</p>
            </>
          )}
          {error && <p role="alert" className="text-sm text-negative">{error}</p>}
          <button type="submit" disabled={pending} className="h-12 shrink-0 rounded-full bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-50">
            {sheet.type === "create" ? (pending ? m.common.actions.saving : t.create) : t.enter}
          </button>
        </FormSheet>
      )}
    </>
  );
}
