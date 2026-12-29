import Link from "next/link";

import { Icon } from "@/components/icon";
import { Money } from "@/components/money";
import { getMessages } from "@/i18n/server";
import { abs, add, gt, isNegative, isZero, ratio, sub } from "@/lib/decimal";
import type { Position, PositionGain } from "@/lib/portfolio";

const tone = (v: string) => (isNegative(v) ? "text-negative" : isZero(v) ? "" : "text-positive");

function Bars({ rows }: { rows: Array<{ id: string; name: string; gain: string }> }) {
  const max = rows.reduce((top, r) => (gt(abs(r.gain), top) ? abs(r.gain) : top), "0.00");
  return (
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
  );
}

/** Qui guanya i qui perd, i quina part és del preu i quina del canvi de divisa. */
export async function GainsCard({ positions, gains }: { positions: Position[]; gains: Map<string, PositionGain> }) {
  const m = await getMessages();
  const t = m.estadistiques.gains;
  const rows = positions
    .filter((p) => !p.valuedAtCost)
    .map((p) => ({ id: p.id, kind: p.kind, name: p.name, gain: sub(p.value, p.cost), split: gains.get(p.id) }))
    .sort((a, b) => (gt(b.gain, a.gain) ? 1 : -1));
  if (rows.length === 0) return null;
  // La cripto i els fons van a part, cadascun amb el seu total: al costat de les accions, les xifres no es comparen bé.
  const stocks = rows.filter((r) => r.kind === "stock");
  const groups = (["crypto", "fund"] as const).map((kind) => ({ kind, rows: rows.filter((r) => r.kind === kind) })).filter((g) => g.rows.length > 0);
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
      {stocks.length > 0 && <Bars rows={stocks} />}
      {groups.map((g) => {
        const total = add(...g.rows.map((r) => r.gain));
        return (
          <details key={g.kind} open={stocks.length === 0 && groups.length === 1} suppressHydrationWarning className="group border-t border-line pt-2.5">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-[15px] [&::-webkit-details-marker]:hidden">
              <span className="flex-1 font-semibold">{m.cartera.kinds[g.kind]}</span>
              <Money amount={total} signed noCents className={`font-semibold ${tone(total)}`} />
              <Icon name="chevronRight" size={18} className="text-ink-3 transition group-open:rotate-90 rtl:group-open:-rotate-90" />
            </summary>
            <div className="pt-1.5"><Bars rows={g.rows} /></div>
          </details>
        );
      })}
    </section>
  );
}
