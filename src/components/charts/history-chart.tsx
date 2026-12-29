"use client";

import Big from "big.js";
import { useState, type PointerEvent } from "react";

import { LOCALE_TAGS } from "@/i18n/config";
import { useMessages, usePrefs } from "@/i18n/prefs";
import { addDays, dayMonth, formatMoney, ltrIsolate } from "@/lib/format";
import { tradeTiming, verdict, zoneOf, type TradeMark } from "@/lib/trade-timing";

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
  /** Compres i vendes, per marcar-les a la línia. */
  trades?: TradeMark[];
  /** Comparar-les amb el mínim i el màxim del període: només té sentit sobre un preu. */
  compare?: boolean;
};

const RANGES = [
  { key: "1m", days: 31 },
  { key: "3m", days: 92 },
  { key: "6m", days: 183 },
  { key: "1y", days: 366 },
  { key: "all", days: Infinity },
] as const;
type RangeKey = (typeof RANGES)[number]["key"];

/** Compra, triangle cap amunt; venda, cap avall: es distingeixen també sense el color. */
function TradeIcon({ side, size = 11 }: { side: TradeMark["side"]; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
      <path
        d={side === "buy" ? "M6 1.5 L11 10.5 L1 10.5 Z" : "M6 10.5 L11 1.5 L1 1.5 Z"}
        fill={side === "buy" ? "var(--positive)" : "var(--negative)"}
        stroke="var(--surface)"
        strokeWidth="1.5"
        strokeLinejoin="round"
        paintOrder="stroke"
      />
    </svg>
  );
}

const VERDICT = {
  good: { text: "text-positive", dot: "bg-positive" },
  neutral: { text: "text-ink-2", dot: "bg-ink-2" },
  bad: { text: "text-negative", dot: "bg-negative" },
};

/** Barra del mínim (esquerra) al màxim (dreta) del període, amb un punt per operació; el text és el de la mitjana. */
function RangeRow({ side, at, marks, label, zones }: { side: TradeMark["side"]; at: number | null; marks: number[]; label: string; zones: Record<"low" | "mid" | "high", string> }) {
  const look = at === null ? null : VERDICT[verdict(side, zoneOf(at))];
  return (
    <li className="flex items-center gap-2">
      <TradeIcon side={side} />
      <span className="w-16 font-medium">{label}</span>
      <span dir="ltr" aria-hidden="true" className="relative h-1 flex-1 rounded-full bg-line">
        {marks.map((mark, i) => (
          <span
            key={i}
            className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface ${VERDICT[verdict(side, zoneOf(mark))].dot}`}
            style={{ left: `${mark}%` }}
          />
        ))}
      </span>
      <span className={`w-28 text-end font-medium ${look?.text ?? "text-ink-2"}`}>{at === null ? "—" : zones[zoneOf(at)]}</span>
    </li>
  );
}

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
  const rangesOf = (days: number) => RANGES.filter((r) => r.key === "all" || r.days < days);
  const available = rangesOf(span);
  // D'entrada, el preu d'un any: el d'una cripto pot venir de molt més enrere.
  // Si alguna sèrie té períodes per triar, la fila hi és sempre: en canviar de sèrie res no es mou.
  const hasRanges = modes.some((m) => m.points.length > 0 && time(m.points[m.points.length - 1].date) - time(m.points[0].date) > RANGES[0].days * 86_400_000);
  const rangeIn = (options: typeof available, m: HistoryMode) => options.find((r) => r.key === (range ?? (m.currency ? "1y" : "all"))) ?? options[options.length - 1];
  const activeRange = rangeIn(available, mode);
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
  const margin = (rawMax - rawMin || Math.abs(rawMax) || 1) * (mode.compare ? 0.16 : 0.08);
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
    return `${n}\u00a0${mode.currency}`;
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

  const tradeSummary = (m: HistoryMode) => {
    const last = m.points[m.points.length - 1].date;
    const { days } = rangeIn(rangesOf((time(last) - time(m.points[0].date)) / 86_400_000), m);
    const seen = days === Infinity ? m.points : m.points.filter((p) => p.date >= addDays(last, -days));
    const found = tradeTiming(seen, m.trades ?? []);
    return (["buy", "sell"] as const).filter((side) => m.trades?.some((k) => k.side === side)).map((side) => ({ side, at: found?.[side] ?? null, marks: (found?.marks ?? []).filter((k) => k.side === side).map((k) => k.at) }));
  };
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const target = t0 + Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * (t1 - t0);
    // Un dit no és gaire precís: a prop d'una operació, es tria l'operació.
    const near = (timing?.marks ?? [])
      .map((k) => ({ index: k.index, px: Math.abs((x(points[k.index]) / W) * rect.width - (e.clientX - rect.left)) }))
      .sort((a, b) => a.px - b.px)[0];
    if (near && near.px <= 9) return setSelected(near.index);
    let best = known[0] ?? 0;
    for (const i of known) if (Math.abs(time(points[i].date) - target) < Math.abs(time(points[best].date) - target)) best = i;
    setSelected(best);
  };
  const timing = mode.trades ? tradeTiming(points, mode.trades) : null;
  // El resum de compres i vendes és sempre el del preu, i hi és a totes les pestanyes: així la targeta no canvia de mida.
  const priced = modes.find((m) => m.compare && m.trades?.length && m.points.length > 0);
  const summary = priced ? tradeSummary(priced) : [];
  const here = selected === null ? [] : (timing?.marks.filter((k) => k.index === active) ?? []);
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
      {/* Alçada fixa: en arrossegar el dit o canviar de període, el gràfic no s'ha de moure. */}
      <figcaption className="flex flex-col whitespace-nowrap" aria-live="polite">
        <span className="flex h-12 items-start justify-between gap-3">
        <span className="flex min-w-0 flex-col">
          <span className="text-[13px] text-ink-2">{date(point.date)}</span>
          <span className={`text-xl font-semibold tracking-tight ${mode.signed && point.value ? tone(point.value) : ""}`}>
            {point.value !== null ? format(point.value, mode.signed) : "—"}
          </span>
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
        </span>
        <span className="flex h-5 items-center gap-3 overflow-hidden">
          {here.map((k) => (
            <span key={k.side} className="flex items-center gap-1.5 text-[13px] font-semibold">
              <TradeIcon side={k.side} />
              <span>
                {t.trades[k.side].one(Number(k.quantity).toLocaleString(tag, { maximumFractionDigits: 6 }))}
                {mode.compare && <span className={VERDICT[verdict(k.side, zoneOf(k.at))].text}> · {t.trades.zones[zoneOf(k.at)]}</span>}
              </span>
            </span>
          ))}
          {delta && here.length === 0 && (
            <span className={`truncate text-[13px] font-semibold ${tone(delta)}`}>
              {format(delta.toString(), true)}
              {deltaPct !== null && ` (${ltrIsolate(`${deltaPct >= 0 ? "+" : "−"}${Math.abs(deltaPct).toLocaleString(tag, { maximumFractionDigits: 1 })}\u00a0%`, prefs.locale)})`}
              <span className="font-normal text-ink-2"> {t.since(new Date(`${first.date}T00:00:00Z`).toLocaleDateString(tag, { day: "numeric", month: "numeric", year: "2-digit", timeZone: "UTC" }))}</span>
            </span>
          )}
        </span>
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
          {timing && mode.compare &&
            ([[timing.high, "-translate-y-[calc(100%+3px)]", t.high], [timing.low, "translate-y-[3px]", t.low]] as const).map(([i, shift, label]) => {
              const at = (x(points[i]) / W) * 100;
              return (
                <span
                  key={label}
                  aria-hidden="true"
                  className={`pointer-events-none absolute text-[10px] whitespace-nowrap text-ink-2 ${shift} ${at < 15 ? "" : at > 85 ? "-translate-x-full" : "-translate-x-1/2"}`}
                  style={{ left: `${at}%`, top: y(Number(points[i].value)) }}
                >
                  {label}
                </span>
              );
            })}
          {timing?.marks.map((k) => (
            <span
              key={`${k.side} ${k.index}`}
              aria-hidden="true"
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${(x(points[k.index]) / W) * 100}%`, top: y(Number(points[k.index].value)) }}
            >
              <TradeIcon side={k.side} size={13} />
            </span>
          ))}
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

      {ranges && hasRanges && (
        <div role="group" aria-label={t.period} className="flex rounded-full bg-surface-2 p-1">
          {available.map((r) => (
            <button key={r.key} type="button" aria-pressed={r.key === activeRange.key} className={pill(r.key === activeRange.key)} onClick={() => { setRange(r.key); setSelected(null); }}>
              {t.ranges[r.key]}
            </button>
          ))}
        </div>
      )}
      {summary.length > 0 && (
        <ul className="flex flex-col gap-1.5 border-t border-line pt-3 text-[13px]">
          {summary.map(({ side, at, marks }) => (
            <RangeRow key={side} side={side} at={at} marks={marks} label={t.trades[side].many} zones={t.trades.zones} />
          ))}
        </ul>
      )}
    </figure>
  );
}
