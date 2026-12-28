"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { createTrade } from "@/app/actions/portfolio";
import { CURRENCY_SYMBOLS, LOCALE_TAGS } from "@/i18n/config";
import { FormRow, FormRows, rowDate, rowInput, rowSelect } from "@/components/form-rows";
import { useMessages, usePrefs } from "@/i18n/prefs";
import { isoDate } from "@/lib/format";
import { playSaved, prepareSound } from "@/lib/sound";

type Side = "buy" | "sell" | "transfer" | "reward";
type Currency = "EUR" | "USD" | "CAD" | "GBP" | "CHF";
const CURRENCIES: Currency[] = ["EUR", "USD", "CAD", "GBP", "CHF"];
type HoldingOption = { id: string; name: string; kind: string; currency: string; quantity: string };

const SIDES: Side[] = ["buy", "sell", "transfer", "reward"];

const NEW = "__nova__";

export function TradeForm({
  holdings,
  accounts,
  today,
  preselected,
}: {
  holdings: HoldingOption[];
  accounts: Array<{ id: string; name: string; kind: string }>;
  today: string;
  preselected?: string;
}) {
  const router = useRouter();
  const m = useMessages();
  const t = m.cartera.form;
  const prefs = usePrefs();
  const symbol = CURRENCY_SYMBOLS[prefs.currency];
  const tag = LOCALE_TAGS[prefs.locale];
  const amountLabel = { buy: t.paidTotal(symbol), sell: t.receivedTotal(symbol), reward: t.rewardValue(symbol) };
  const amountHint = { buy: t.hintBuy, sell: t.hintSell, reward: t.hintReward(m.cartera.currencyNames[prefs.currency]) };
  const [side, setSide] = useState<Side>("buy");
  const [holdingId, setHoldingId] = useState(preselected && holdings.some((h) => h.id === preselected) ? preselected : (holdings[0]?.id ?? NEW));
  const [newHolding, setNewHolding] = useState({ name: "", kind: "stock" as "fund" | "stock" | "crypto", code: "", currency: "EUR" as Currency, accountId: accounts[0]?.id ?? "" });
  const [date, setDate] = useState(today);
  const [quantity, setQuantity] = useState("");
  const [amount, setAmount] = useState("");
  const [fees, setFees] = useState("");
  const [destinationId, setDestinationId] = useState("");
  const [destinationQuantity, setDestinationQuantity] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const isNew = holdingId === NEW;
  const selected = holdings.find((h) => h.id === holdingId);
  const funds = holdings.filter((h) => h.kind === "fund" && h.id !== holdingId);
  const canSell = side === "sell" || side === "transfer";
  const sellable = holdings.filter((h) => Number(h.quantity) > 0);
  const options = canSell ? sellable : holdings;

  const submit = () => {
    prepareSound();
    startTransition(async () => {
      setError(null);
      const result = await createTrade({
        side,
        holdingId: isNew ? undefined : holdingId,
        newHolding: isNew ? newHolding : undefined,
        date,
        quantity,
        amountEur: side === "transfer" ? undefined : amount,
        fees: fees || undefined,
        destinationId: side === "transfer" ? destinationId : undefined,
        destinationQuantity: side === "transfer" ? destinationQuantity : undefined,
        notes: notes || undefined,
      });
      if (!result.ok) return setError(result.error);
      navigator.vibrate?.(12);
      playSaved();
      // Next conserva el formulari amagat en canviar de pantalla: s'ha de buidar en desar.
      setQuantity("");
      setAmount("");
      setFees("");
      setNotes("");
      setDestinationId("");
      setDestinationQuantity("");
      setDate(isoDate(new Date()));
      setNewHolding((h) => ({ ...h, name: "", code: "" }));
      router.push(`/cartera/${result.holdingId}`);
    });
  };


  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div role="group" aria-label={t.tradeType} className="flex rounded-full bg-surface p-1">
        {SIDES.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={side === key}
            onClick={() => {
              setSide(key);
              if ((key === "sell" || key === "transfer") && isNew) setHoldingId(sellable[0]?.id ?? NEW);
            }}
            className={`h-9 min-w-0 flex-auto truncate rounded-full px-2 text-[13px] font-semibold ${side === key ? "bg-ink text-ground" : "text-ink-2"}`}
          >
            {t.sides[key]}
          </button>
        ))}
      </div>

      <FormRows>
        <FormRow label={side === "transfer" ? t.sourceFund : t.holding}>
          <select value={holdingId} onChange={(e) => setHoldingId(e.target.value)} className={rowSelect}>
            {options.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
                {Number(h.quantity) > 0 ? ` · ${Number(h.quantity).toLocaleString(tag, { maximumFractionDigits: 6 })}` : ""}
              </option>
            ))}
            {!canSell && <option value={NEW}>{t.newHoldingOption}</option>}
          </select>
        </FormRow>
        {isNew && !canSell && (
          <>
            <FormRow label={t.name}>
              <input value={newHolding.name} onChange={(e) => setNewHolding({ ...newHolding, name: e.target.value })} placeholder={t.namePlaceholder} className={rowInput} />
            </FormRow>
            <FormRow label={m.cartera.holding.edit.code}>
              <input value={newHolding.code} onChange={(e) => setNewHolding({ ...newHolding, code: e.target.value })} placeholder={t.codePlaceholder} autoCapitalize="characters" autoCorrect="off" className={rowInput} />
            </FormRow>
            <FormRow label={m.cartera.holding.edit.currency}>
              <select value={newHolding.currency} onChange={(e) => setNewHolding({ ...newHolding, currency: e.target.value as Currency })} className={rowSelect}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </FormRow>
            <FormRow label={t.account}>
              <select value={newHolding.accountId} onChange={(e) => setNewHolding({ ...newHolding, accountId: e.target.value })} className={rowSelect}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </FormRow>
          </>
        )}
      </FormRows>
      {isNew && !canSell && (
        <>
          <div role="group" className="grid grid-cols-3 gap-1 rounded-full bg-surface p-1">
            {(["stock", "fund", "crypto"] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={newHolding.kind === k}
                onClick={() => setNewHolding({ ...newHolding, kind: k })}
                className={`h-9 rounded-full text-[13px] font-semibold ${newHolding.kind === k ? "bg-ink text-ground" : "text-ink-2"}`}
              >
                {t.kinds[k]}
              </button>
            ))}
          </div>
          <p className="px-1 text-xs text-ink-2">{m.cartera.holding.edit.codeHint}</p>
        </>
      )}

      <FormRows>
        <FormRow label={side === "transfer" ? t.unitsOut : t.units}>
          <input value={quantity} onChange={(e) => setQuantity(e.target.value)} inputMode="decimal" required placeholder="0" className={rowInput} />
        </FormRow>
        {side === "transfer" ? (
          <>
            <FormRow label={t.destinationFund}>
              <select value={destinationId} onChange={(e) => setDestinationId(e.target.value)} required className={rowSelect}>
                <option value="">{t.choose}</option>
                {funds.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </FormRow>
            <FormRow label={t.unitsIn}>
              <input value={destinationQuantity} onChange={(e) => setDestinationQuantity(e.target.value)} inputMode="decimal" required placeholder="0" className={rowInput} />
            </FormRow>
          </>
        ) : (
          <>
            <FormRow label={amountLabel[side]}>
              <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" required placeholder={t.decimalPlaceholder} className={rowInput} />
            </FormRow>
            {side !== "reward" && (
              <FormRow label={t.fees(symbol)}>
                <input value={fees} onChange={(e) => setFees(e.target.value)} inputMode="decimal" placeholder={t.decimalPlaceholder} className={rowInput} />
              </FormRow>
            )}
          </>
        )}
        <FormRow label={t.date}>
          <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className={rowDate} />
        </FormRow>
        <FormRow label={t.notes}>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} className={rowInput} />
        </FormRow>
      </FormRows>
      <p className="px-1 text-xs text-ink-2">
        {selected && canSell && `${t.youHave(Number(selected.quantity).toLocaleString(tag, { maximumFractionDigits: 8 }))} `}
        {side === "transfer" ? t.transferNote : amountHint[side]}
      </p>

      {error && (
        <p role="alert" className="text-sm text-negative">
          {error}
        </p>
      )}

      <button type="submit" disabled={pending} className="h-12 rounded-full bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-50">
        {pending ? m.common.actions.saving : t.submit}
      </button>
    </form>
  );
}
