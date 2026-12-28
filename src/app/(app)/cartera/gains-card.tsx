import Link from "next/link";

import { Money } from "@/components/money";
import { getMessages } from "@/i18n/server";
import { abs, add, gt, isNegative, isZero, ratio, sub } from "@/lib/decimal";
import type { Position, PositionGain } from "@/lib/portfolio";

const tone = (v: string) => (isNegative(v) ? "text-negative" : isZero(v) ? "" : "text-positive");

/** Qui guanya i qui perd, i quina part és del preu i quina del canvi de divisa. */
export async function GainsCard({ positions, gains }: { positions: Position[]; gains: Map<string, PositionGain> }) {
  const m = await getMessages();
  const t = m.estadistiques.gains;
  const rows = positions
    .filter((p) => !p.valuedAtCost)
    .map((p) => ({ id: p.id, name: p.name, gain: sub(p.value, p.cost), split: gains.get(p.id) }))
    .sort((a, b) => (gt(b.gain, a.gain) ? 1 : -1));
  if (rows.length === 0) return null;
  const max = rows.reduce((top, r) => (gt(abs(r.gain), top) ? abs(r.gain) : top), "0.00");
  const splits = rows.flatMap((r) => (r.split ? [r.split] : []));
  const foreign = splits.some((s) => Number(s.fxNow) !== 1);
  // Només si se sap de totes: un total a mitges enganyaria.
  const complete = splits.length === rows.length;

  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-surface p-4">
      <h2 className="text-[17px] font-semibold">{t.title}</h2>
      {foreign && complete && (
        <dl className="grid grid-cols-2 gap-2">
          {([[t.price, add(...splits.map((s) => s.price))], [t.currency, add(...splits.map((s) => s.currency))]] as const).map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-surface-2 px-3 py-2.5">
              <dt className="text-xs text-ink-2">{label}</dt>
              <dd><Money amount={value} signed centsClassName="opacity-60" className={`text-[17px] font-semibold ${tone(value)}`} /></dd>
            </div>
          ))}
        </dl>
      )}
      <ul className="flex flex-col">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/cartera/${r.id}`} className="flex items-center gap-2 py-1.5 text-[13px] transition active:opacity-70">
              <span className="w-[34%] truncate">{r.name}</span>
              <span dir="ltr" aria-hidden="true" className="relative h-3.5 flex-1">
                <span className="absolute inset-y-0 left-1/2 w-px bg-line" />
                <span
                  className={`absolute inset-y-0 ${isNegative(r.gain) ? "right-1/2 rounded-l-[4px]" : "left-1/2 rounded-r-[4px]"}`}
                  style={{ width: `${ratio(abs(r.gain), max) * 50}%`, background: isNegative(r.gain) ? "var(--negative)" : "var(--positive)" }}
                />
              </span>
              <Money amount={r.gain} signed noCents className={`w-[22%] text-end font-semibold ${tone(r.gain)}`} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
