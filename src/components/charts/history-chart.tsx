"use client";

import Big from "big.js";
import { useState, type PointerEvent } from "react";

import { LOCALE_TAGS } from "@/i18n/config";
import { useMessages, usePrefs } from "@/i18n/prefs";
import { addDays, dayMonth, formatMoney, ltrIsolate } from "@/lib/format";

/** `ref`: segona línia (cost, any anterior). `flow`: diners posats menys retirats, per separar-los del que ha fet el mercat. */
export type HistoryPoint = { date: string; value: string | null; ref?: string | null; flow?: string | null };
export type HistoryMode = {
  key: string;
  label: string;
  points: HistoryPoint[];
  refLabel?: string;
  /** Preu en la divisa del producte: es mostra amb el codi («184,52 USD»). Sense, és la divisa de l'usuari. */
  currency?: string;
  /** Una xifra que ja és un guany: amb signe i color. */
  signed?: boolean;
};

const RANGES = [
  { key: "1m", days: 31 },
  { key: "3m", days: 92 },
  { key: "6m", days: 183 },
  { key: "1y", days: 366 },
  { key: "all", days: Infinity },
] as const;
type RangeKey = (typeof RANGES)[number]["key"];

const W = 320;
const time = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/**
 * Gràfic d'evolució: període, sèrie i lectura exacta arrossegant el dit. L'escala s'ajusta al que es veu, i la
 * capçalera diu quant ha canviat en el període triat.
 */
export function HistoryChart({ modes, height = 170, ranges = true, monthly = false }: { modes: HistoryMode[]; height?: number; ranges?: boolean; monthly?: boolean }) {
  const t = useMessages().estadistiques.chart;
  const prefs = usePrefs();
  const tag = LOCALE_TAGS[prefs.locale];
  const [modeKey, setModeKey] = useState(modes[0]?.key);
  const [range, setRange] = useState<RangeKey | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const mode = modes.find((m) => m.key === modeKey) ?? modes[0];
  if (!mode || mode.points.length === 0) return null;

  const all = mode.points;
  const end = all[all.length - 1].date;
  const span = (time(end) - time(all[0].date)) / 86_400_000;
  // Només els períodes que mostren menys que tot l'històric.
  const available = RANGES.filter((r) => r.key === "all" || r.days < span);
  // D'entrada, el preu d'un any: el d'una cripto pot venir de molt més enrere.
  const activeRange = available.find((r) => r.key === (range ?? (mode.currency ? "1y" : "all"))) ?? available[available.length - 1];
  const from = activeRange.days === Infinity ? all[0].date : addDays(end, -activeRange.days);
  const points = all.filter((p) => p.date >= from);

  const known = points.flatMap((p, i) => (p.value === null ? [] : [i]));
  const lastKnown = known[known.length - 1] ?? 0;
  const active = Math.min(selected ?? lastKnown, points.length - 1);
  const point = points[active];
  const first = points[known[0] ?? 0];

  const numbers = points.flatMap((p) => [p.value, p.ref ?? null]).filter((v): v is string => v !== null).map(Number);
  const rawMin = Math.min(...numbers);
  const rawMax = Math.max(...numbers);
  const margin = (rawMax - rawMin || Math.abs(rawMax) || 1) * 0.08;
  const min = rawMin - margin;
  const max = rawMax + margin;
  const t0 = time(points[0].date);
  const t1 = time(end);
  const x = (p: HistoryPoint) => (t1 === t0 ? W : ((time(p.date) - t0) / (t1 - t0)) * W);
  const y = (v: number) => ((max - v) / (max - min)) * height;
  const line = (get: (p: HistoryPoint) => string | null | undefined) => {
    const xs = points.filter((p) => get(p) != null);
    return xs.map((p, k) => `${k === 0 ? "M" : "L"}${x(p).toFixed(1)} ${y(Number(get(p))).toFixed(1)}`).join(" ");
  };
  const valueLine = line((p) => p.value);
  const firstX = x(first);
  const lastX = x(points[lastKnown]);

  const format = (v: string, signed = false) => {
    if (!mode.currency) return formatMoney(new Big(v).toFixed(2), { signed, ...prefs });
    const n = Number(v).toLocaleString(tag, { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(Number(v)) < 10 ? 4 : 2, signDisplay: signed ? "exceptZero" : "auto" });
    return `${n} ${mode.currency}`;
  };
  const compact = (v: number) => v.toLocaleString(tag, { notation: Math.abs(v) >= 10_000 ? "compact" : "standard", maximumFractionDigits: Math.abs(v) >= 10_000 ? 1 : Math.abs(v) < 10 ? 2 : 0 });
  const date = (iso: string) => (monthly ? t.months[Number(iso.slice(5, 7)) - 1] : `${dayMonth(iso, prefs.locale)} ${iso.slice(0, 4)}`);

  // Canvi des del començament del període fins al punt que es mira. Amb aportacions, només el que ha fet el mercat.
  let delta: Big | null = null;
  let deltaPct: number | null = null;
  if (!monthly && point.value !== null && first.value !== null && active > (known[0] ?? 0)) {
    delta = new Big(point.value).minus(first.value);
    const added = point.flow != null && first.flow != null ? new Big(point.flow).minus(first.flow) : new Big(0);
    delta = delta.minus(added);
    const base = new Big(first.value).plus(added.gt(0) ? added : 0);
    if (!mode.signed && base.gt(0)) deltaPct = delta.div(base).times(100).toNumber();
  }

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const target = t0 + Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * (t1 - t0);
    let best = known[0] ?? 0;
    for (const i of known) if (Math.abs(time(points[i].date) - target) < Math.abs(time(points[best].date) - target)) best = i;
    setSelected(best);
  };
  const tone = (v: Big | string) => (new Big(v).lt(0) ? "text-negative" : "text-positive");
  const pill = (on: boolean) => `h-8 flex-1 rounded-full text-[13px] font-semibold transition ${on ? "bg-ink text-ground" : "text-ink-2"}`;

  return (
    <figure className="flex flex-col gap-3">
      {modes.length > 1 && (
        <div role="group" aria-label={t.series} className="flex rounded-full bg-surface-2 p-1">
          {modes.map((m) => (
            <button key={m.key} type="button" aria-pressed={m.key === mode.key} className={pill(m.key === mode.key)} onClick={() => { setModeKey(m.key); setSelected(null); }}>
              {m.label}
            </button>
          ))}
        </div>
      )}
      <figcaption className="flex min-h-[62px] items-start justify-between gap-3" aria-live="polite">
        <span className="flex flex-col">
          <span className="text-[13px] text-ink-2">{date(point.date)}</span>
          <span className={`text-xl font-semibold tracking-tight ${mode.signed && point.value ? tone(point.value) : ""}`}>
            {point.value !== null ? format(point.value, mode.signed) : "—"}
          </span>
          {delta && (
            <span className={`text-[13px] font-semibold ${tone(delta)}`}>
              {format(delta.toString(), true)}
              {deltaPct !== null && ` (${ltrIsolate(`${deltaPct >= 0 ? "+" : "−"}${Math.abs(deltaPct).toLocaleString(tag, { maximumFractionDigits: 1 })} %`, prefs.locale)})`}
              <span className="font-normal text-ink-2"> {point.flow != null ? t.marketInPeriod : t.inPeriod}</span>
            </span>
          )}
        </span>
        {mode.refLabel && (
          <span className="flex shrink-0 flex-col items-end text-xs text-ink-2">
            <span className="flex items-center gap-1.5">
              <svg width="14" height="4" aria-hidden="true"><line x1="0" y1="2" x2="14" y2="2" stroke="var(--ink-2)" strokeWidth="1.8" strokeDasharray="3 3" /></svg>
              {mode.refLabel}
            </span>
            <span className="text-[13px]">{point.ref != null ? format(point.ref) : ""}</span>
          </span>
        )}
      </figcaption>

      <div dir="ltr" className="relative" style={{ height }}>
        <div
          role="img"
          aria-label={t.aria(mode.label)}
          className="absolute inset-y-0 start-0 end-10 touch-pan-y"
          onPointerDown={pick}
          onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons > 0) && pick(e)}
          onPointerLeave={(e) => e.pointerType === "mouse" && setSelected(null)}
        >
          <svg viewBox={`0 0 ${W} ${height}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
            {[0.1, 0.5, 0.9].map((f) => (
              <line key={f} x1="0" x2={W} y1={height * f} y2={height * f} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
            ))}
            {min < 0 && max > 0 && <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="var(--ink-3)" vectorEffect="non-scaling-stroke" />}
            {known.length > 1 && <path d={`${valueLine} L${lastX} ${height} L${firstX} ${height} Z`} fill="var(--ink)" opacity="0.07" />}
            <path d={line((p) => p.ref)} fill="none" stroke="var(--ink-2)" strokeWidth="1.6" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            <path d={valueLine} fill="none" stroke="var(--ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {point.value !== null && (
            <>
              {selected !== null && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-ink-3" style={{ left: `${(x(point) / W) * 100}%` }} />}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-accent"
                style={{ left: `${(x(point) / W) * 100}%`, top: y(Number(point.value)) }}
              />
            </>
          )}
        </div>
        {[0.1, 0.5, 0.9].map((f) => (
          <span key={f} aria-hidden="true" className="absolute end-0 -translate-y-1/2 text-[10px] text-ink-3" style={{ top: height * f }}>
            {compact(max - f * (max - min))}
          </span>
        ))}
      </div>

      <div dir="ltr" className="flex justify-between pe-10 text-[11px] text-ink-2" aria-hidden="true">
        <span>{date(points[0].date)}</span>
        <span>{date(end)}</span>
      </div>

      {ranges && available.length > 1 && (
        <div role="group" aria-label={t.period} className="flex rounded-full bg-surface-2 p-1">
          {available.map((r) => (
            <button key={r.key} type="button" aria-pressed={r.key === activeRange.key} className={pill(r.key === activeRange.key)} onClick={() => { setRange(r.key); setSelected(null); }}>
              {t.ranges[r.key]}
            </button>
          ))}
        </div>
      )}
    </figure>
  );
}
