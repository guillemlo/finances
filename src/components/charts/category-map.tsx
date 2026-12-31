"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { CategoryBadge } from "@/components/category-badge";
import { Icon } from "@/components/icon";
import { Money } from "@/components/money";
import { usePrefs } from "@/i18n/prefs";
import { bestLayout, type MapBlock, type Rect } from "@/lib/category-map";
import { categoryStyle } from "@/lib/category-style";
import { formatWhole, type FormatPrefs } from "@/lib/format";
import { textWidth } from "@/lib/text-width";

const HEIGHT = 300;
/** Amplada en un mòbil petit: decideix la forma dels blocs i què hi cap; en una pantalla més ampla només s'estiren. */
const WIDTH = 320;
/** Capçalera de «La resta» un cop oberta. */
const BAR = 47;
const NAME = 13;
const AMOUNTS = [26, 20, 17, 14, 12];

/** Amplada que demana un bloc: la del nom, partit en dues línies si té més d'una paraula, o la de l'import. */
function need(block: MapBlock, prefs: FormatPrefs) {
  const words = block.name.split(/\s+/);
  const halves = words.map((_, i) => Math.max(textWidth(words.slice(0, i).join(" "), NAME), textWidth(words.slice(i).join(" "), NAME)));
  return Math.max(Math.min(...halves), textWidth(formatWhole(block.amount, prefs), 14)) + 24;
}

/** Què hi cap en un bloc, sense tallar res: el nom (en una o dues línies) i l'import, tan gran com es pugui. */
function fit(block: MapBlock, w: number, h: number, prefs: FormatPrefs) {
  const pad = w > 76 ? 10 : 6;
  const room = w - 3 - pad * 2;
  const inner = h - 3 - 12;
  const amount = formatWhole(block.amount, prefs);
  const biggest = w > 140 && h > 110 ? 26 : w > 100 && h > 70 ? 17 : 14;
  const size = AMOUNTS.find((s) => s <= biggest && textWidth(amount, s) <= room) ?? 11;
  const words = block.name.split(/\s+/);
  const lines = words.reduce<string[]>((acc, word) => {
    const joined = acc.length ? `${acc.at(-1)} ${word}` : word;
    return acc.length && textWidth(joined, NAME) <= room ? [...acc.slice(0, -1), joined] : [...acc, word];
  }, []);
  const name = lines.length <= 2 && lines.every((l) => textWidth(l, NAME) <= room) && lines.length * NAME * 1.25 + size * 1.25 <= inner;
  const icon = inner >= (name ? lines.length * NAME * 1.25 : 0) + size * 1.25 + 18 + 4;
  return { pad, size, name, icon: icon || !name, ok: name && textWidth(amount, size) <= room };
}

const EASE = "glide";

/**
 * Despesa per categoria: un bloc per categoria, tan gran com la seva part. En tocar-ne un, a sota en surt el detall.
 * «La resta» creix fins a omplir el mapa i ensenya les seves, també en blocs; la capçalera la torna al seu lloc.
 */
export function CategoryMap({ blocks, percentSign }: { blocks: MapBlock[]; /** «%» amb l'espai que toqui en l'idioma. */ percentSign: string }) {
  const prefs = usePrefs();
  const { locale } = prefs;
  const [selected, setSelected] = useState<string | null>(null);
  const [inside, setInside] = useState(false);
  const restButton = useRef<HTMLButtonElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  // Qui va amb teclat o lector de pantalla segueix el mateix camí que la vista.
  useEffect(() => {
    if (moved.current) (inside ? backButton : restButton).current?.focus({ preventScroll: true });
  }, [inside]);

  const restIndex = blocks.findIndex((b) => b.items);
  const rest = blocks[restIndex];
  const items = rest?.items ?? [];
  const [rects, restRects] = useMemo(
    () =>
      ([[blocks, HEIGHT], [blocks.find((b) => b.items)?.items ?? [], HEIGHT - BAR]] as const).map(([list, height]) =>
        list.length === 0 ? [] : bestLayout(list.map((b) => b.share), WIDTH, height, list.map((b) => need(b, prefs)), (sizes) => sizes.filter((s, i) => !fit(list[i], s.w, s.h, prefs).ok).length),
      ),
    [blocks, prefs],
  );
  const open = (inside ? items : blocks).find((b) => b.id === selected);
  const go = (to: boolean) => {
    moved.current = true;
    setSelected(null);
    setInside(to);
  };
  const toggle = (id: string) => setSelected(selected === id ? null : id);

  // La finestra que creix: retallada a la mida del bloc quan és tancada, sencera quan és oberta.
  const clip = (r: Rect) => {
    const [start, end] = [r.x, 100 - r.x - r.w];
    const [left, right] = locale === "he" ? [end, start] : [start, end];
    return `inset(${r.y}% ${right}% ${100 - r.y - r.h}% ${left}% round 12px)`;
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="relative -m-[1.5px]" style={{ height: HEIGHT + 3 }}>
        <div inert={inside} className={`absolute inset-0 transition ${EASE} ${inside ? "scale-[0.96]" : ""}`}>
          {blocks.map((b, i) => (
            <Place key={b.id} rect={rects[i]}>
              <Block
                ref={b.items ? restButton : undefined}
                block={b}
                rect={rects[i]}
                height={HEIGHT}
                pressed={b.items ? undefined : selected === b.id}
                dim={!!open && open.id !== b.id}
                onClick={() => (b.items ? go(true) : toggle(b.id))}
              />
            </Place>
          ))}
        </div>
        {rest && (
          <div
            inert={!inside}
            className={`absolute inset-0 transition-[clip-path,background-color,visibility] ${EASE} ${inside ? "visible" : "invisible"}`}
            style={{ clipPath: inside ? "inset(0% 0% 0% 0% round 12px)" : clip(rects[restIndex]), backgroundColor: inside ? "var(--ground)" : categoryStyle(rest).bg }}
          >
            <div className="absolute inset-x-0 top-0 p-[1.5px]" style={{ height: BAR }}>
              <button
                ref={backButton}
                type="button"
                onClick={() => go(false)}
                className={`flex size-full items-center gap-2 rounded-xl px-2.5 text-start transition active:scale-[0.98] ${EASE} ${inside ? "opacity-100" : "opacity-0"}`}
                style={{ background: categoryStyle(rest).bg, color: categoryStyle(rest).fg }}
              >
                <Icon name="chevronLeft" size={18} />
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{rest.name}</span>
                <Money amount={rest.amount} noCents className="shrink-0 text-[15px] font-semibold" />
              </button>
            </div>
            <div className="absolute inset-x-0 bottom-0" style={{ top: BAR }}>
              {items.map((b, i) => (
                <Place
                  key={b.id}
                  rect={restRects[i]}
                  className={`transition ${EASE} ${inside ? "" : "translate-y-3 scale-75 opacity-0"}`}
                  // En obrir, un darrere l'altre, quan la finestra ja ha crescut; en tancar, tots alhora.
                  delay={inside ? 120 + Math.min(i, 8) * 45 : 0}
                >
                  <Block block={b} rect={restRects[i]} height={HEIGHT - BAR} pressed={selected === b.id} dim={!!open && open.id !== b.id} onClick={() => toggle(b.id)} />
                </Place>
              ))}
            </div>
          </div>
        )}
      </div>
      <div aria-live="polite">
        {open && (
          <div key={open.id} className="flex min-h-14 items-center gap-2.5 rounded-3xl bg-surface px-4 text-sm transition duration-300 motion-reduce:transition-none starting:-translate-y-2 starting:opacity-0">
            <CategoryBadge category={open} size={28} />
            <span className="min-w-0 flex-1 py-2 leading-tight wrap-break-word">{open.name}</span>
            <span className="shrink-0 text-ink-2">
              {open.percent === 0 ? "<1" : open.percent}
              {percentSign}
            </span>
            <Money amount={open.amount} className="shrink-0 ps-2 font-semibold" />
          </div>
        )}
      </div>
    </div>
  );
}

function Place({ rect, className = "", delay, children }: { rect: Rect; className?: string; delay?: number; children: React.ReactNode }) {
  return (
    <div
      className={`absolute p-[1.5px] ${className}`}
      style={{ insetInlineStart: `${rect.x}%`, top: `${rect.y}%`, width: `${rect.w}%`, height: `${rect.h}%`, transitionDelay: delay ? `${delay}ms` : undefined }}
    >
      {children}
    </div>
  );
}

function Block({ ref, block, rect, height, pressed, dim, onClick }: { ref?: React.Ref<HTMLButtonElement>; block: MapBlock; rect: Rect; height: number; pressed?: boolean; dim: boolean; onClick: () => void }) {
  const prefs = usePrefs();
  const { pad, size, name, icon } = fit(block, (rect.w / 100) * WIDTH, (rect.h / 100) * height, prefs);
  const style = categoryStyle(block);
  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={pressed}
      aria-label={name ? undefined : `${block.name}, ${formatWhole(block.amount, prefs)}`}
      onClick={onClick}
      className={`flex size-full flex-col overflow-hidden rounded-xl py-1.5 text-start transition active:scale-[0.97] ${icon ? "justify-between" : "justify-center"} ${dim ? "opacity-35" : ""}`}
      style={{ background: style.bg, color: style.fg, paddingInline: pad }}
    >
      {icon && (
        <span className="flex w-full justify-between">
          <Icon name={style.icon} size={18} />
          {block.items && <Icon name="chevronRight" size={16} />}
        </span>
      )}
      <span className="flex w-full min-w-0 flex-col">
        {name && (
          <span className="leading-tight" style={{ fontSize: NAME }}>
            {block.name}
          </span>
        )}
        <span className="leading-tight font-semibold whitespace-nowrap" style={{ fontSize: size, letterSpacing: size > 20 ? "-0.03em" : undefined }}>
          {formatWhole(block.amount, prefs)}
        </span>
      </span>
    </button>
  );
}
