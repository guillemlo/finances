"use client";

import type { ReactNode } from "react";

import { categoryTree } from "@/lib/category-tree";

import { CategoryBadge } from "./category-badge";

type Item = { id: string; name: string; icon: string | null; color: string | null; parentId: string | null };

/** Targetes de la graella: una per a cada categoria amb subcategories (`parent`) i una altra amb la resta. */
export function categorySections<T extends Item>(list: T[]): Array<{ key: string; parent: T | null; items: T[] }> {
  const tree = categoryTree(list);
  const families = tree.filter((n) => n.children.length > 0).map((n) => ({ key: n.category.id, parent: n.category, items: [n.category, ...n.children] }));
  const loose = tree.filter((n) => n.children.length === 0).map((n) => n.category);
  return loose.length ? [...families, { key: "loose", parent: null, items: loose }] : families;
}

export function CategoryCard({ children }: { children: ReactNode }) {
  return <div className="grid shrink-0 grid-cols-4 gap-1 rounded-[20px] bg-surface p-1.5">{children}</div>;
}

const cell = "flex min-w-0 flex-col items-center gap-1 rounded-2xl pt-2 pb-1.5 transition active:opacity-70";
const caption = "line-clamp-2 w-full text-center text-[11px] leading-tight tracking-tight break-words";

export function CategoryCell({ category: c, selected, faded, note, onClick }: { category: Item; selected?: boolean; faded?: boolean; note?: ReactNode; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick} className={`${cell} ${selected ? "bg-accent text-accent-ink" : ""} ${faded ? "opacity-45" : ""}`}>
      <CategoryBadge category={c} size={34} />
      <span className={`${caption} ${c.parentId ? "" : "font-semibold"}`}>{c.name}</span>
      {note && <span className="text-[11px] leading-tight text-ink-2">{note}</span>}
    </button>
  );
}

/** Casella «+» del final d'una família. */
export function AddCell({ label, icon, onClick }: { label: string; icon: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`${cell} text-ink-2`}>
      <span className="flex size-[34px] items-center justify-center rounded-full bg-surface-2">{icon}</span>
      <span className={caption}>{label}</span>
    </button>
  );
}
