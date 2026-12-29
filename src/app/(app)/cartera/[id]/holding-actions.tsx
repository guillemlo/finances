"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState, useTransition } from "react";

import { deleteTrade, loadHistory, setPrice, updateHolding } from "@/app/actions/portfolio";
import { Icon } from "@/components/icon";
import { FormRow, FormRows, FormSheet, rowInput, rowSelect } from "@/components/form-rows";
import { useMessages } from "@/i18n/prefs";

/** Preu a mà: útil fins que el cron de preus estigui configurat, o per a productes sense cotització. */
export function PriceForm({ holdingId, currency, today, current }: { holdingId: string; currency: string; today: string; current: string | null }) {
  const router = useRouter();
  const m = useMessages();
  const t = m.cartera.holding;
  const [price, setValue] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="flex flex-col gap-2 rounded-3xl bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await setPrice({ holdingId, price, date: today });
          if (!result.ok) return setMessage(result.error ?? t.saveFailed);
          setValue("");
          setMessage(t.priceUpdated);
          router.refresh();
        });
      }}
    >
      <span className="text-sm text-ink-2">{t.lastPrice(current)}</span>
      <div className="flex gap-2">
        <label className="flex h-12 flex-1 items-center gap-2 rounded-2xl bg-surface-2 px-3">
          <span className="sr-only">{t.newPrice}</span>
          <input
            value={price}
            onChange={(e) => setValue(e.target.value)}
            inputMode="decimal"
            placeholder={t.todaysPrice}
            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3"
          />
          <span className="text-sm text-ink-2">{currency}</span>
        </label>
        <button type="submit" disabled={!price || pending} className="h-12 rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink disabled:opacity-40">
          {m.common.actions.save}
        </button>
      </div>
      {message && (
        <span role="status" className="text-xs text-ink-2">
          {message}
        </span>
      )}
    </form>
  );
}

export function DeleteTradeButton({ id }: { id: string }) {
  const router = useRouter();
  const m = useMessages();
  const [confirm, setConfirm] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={confirm ? m.cartera.holding.confirmDeleteTrade : m.cartera.holding.deleteTrade}
      onClick={() => {
        if (!confirm) return setConfirm(true);
        startTransition(async () => {
          const result = await deleteTrade(id);
          if (result.ok) router.refresh();
          setConfirm(false);
        });
      }}
      className={`flex h-9 shrink-0 items-center justify-center gap-1 rounded-full px-2.5 text-xs font-semibold ${confirm ? "bg-negative text-ground" : "text-ink-2"}`}
    >
      <Icon name="trash" size={16} />
      {confirm && m.common.actions.confirmDelete}
    </button>
  );
}

const CURRENCY_OPTIONS = ["EUR", "USD", "CAD", "GBP", "CHF"] as const;

/** Nom, codi i divisa de la posició. Corregir el codi és el que fa que els preus arribin sols. */
export function EditHolding({ holding }: { holding: { id: string; name: string; code: string; currency: string } }) {
  const m = useMessages();
  const t = m.cartera.holding.edit;
  const f = m.cartera.form;
  const [draft, setDraft] = useState<typeof holding | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  useLayoutEffect(() => () => setDraft(null), []);

  return (
    <>
      <button type="button" onClick={() => { setDraft(holding); setError(null); }} className="h-12 w-full rounded-full bg-surface text-[15px] font-semibold">
        {m.common.actions.edit}
      </button>
      {draft && (
        <FormSheet
          title={t.title}
          onClose={() => setDraft(null)}
          onSubmit={() =>
            startTransition(async () => {
              const result = await updateHolding(draft).catch(() => ({ ok: false, error: m.common.errors.generic }));
              if (!result.ok) return setError(result.error ?? m.common.errors.generic);
              setDraft(null);
            })
          }
        >
          <FormRows>
            <FormRow label={f.name}>
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required maxLength={60} className={rowInput} />
            </FormRow>
            <FormRow label={t.code}>
              <input value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} maxLength={30} autoCapitalize="characters" autoCorrect="off" className={rowInput} />
            </FormRow>
            <FormRow label={t.currency}>
              <select value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })} className={rowSelect}>
                {[...new Set([holding.currency, ...CURRENCY_OPTIONS])].map((c) => <option key={c}>{c}</option>)}
              </select>
            </FormRow>
          </FormRows>
          <p className="px-1 text-xs text-ink-2">{t.codeHint}</p>
          {error && <p role="alert" className="text-sm text-negative">{error}</p>}
          <button type="submit" disabled={pending} className="h-12 rounded-full bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-50">
            {pending ? m.common.actions.saving : m.common.actions.save}
          </button>
        </FormSheet>
      )}
    </>
  );
}

const requested = new Set<string>();
/** La primera vegada que s'obre una posició, en carrega l'històric de preus; la pantalla s'actualitza sola quan arriba. */
export function AutoHistory({ holdingId }: { holdingId: string }) {
  useEffect(() => {
    if (requested.has(holdingId)) return;
    requested.add(holdingId);
    loadHistory(holdingId).catch(() => {});
  }, [holdingId]);
  return null;
}

export function LoadHistoryButton({ holdingId, hasCode }: { holdingId: string; hasCode: boolean }) {
  const t = useMessages().cartera.holding.history;
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-surface p-4">
      <p className="text-sm text-ink-2" aria-live="polite">{message ?? (hasCode ? t.missing : t.noCode)}</p>
      {hasCode && (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await loadHistory(holdingId).catch(() => ({ saved: 0 }));
              setMessage(result.saved > 0 ? t.loaded(result.saved) : t.failed);
            })
          }
          className="h-12 rounded-full bg-surface-2 text-sm font-semibold disabled:opacity-50"
        >
          {pending ? t.loading : t.load}
        </button>
      )}
    </section>
  );
}
