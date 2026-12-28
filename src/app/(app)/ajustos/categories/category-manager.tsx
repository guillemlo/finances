"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { saveCategory } from "@/app/actions/categories";
import { CategoryBadge } from "@/components/category-badge";
import { AddCell, CategoryCard, CategoryCell, categorySections } from "@/components/category-grid";
import { FormRow, FormRows, rowInput, rowSelect } from "@/components/form-rows";
import { Icon } from "@/components/icon";
import { Money } from "@/components/money";
import { useMessages } from "@/i18n/prefs";
import { CATEGORY_COLORS, COLOR_NAMES, ICON_NAMES, categoryStyle, type ColorName, type IconName } from "@/lib/category-style";
import type { Category, CategoryKind } from "@/lib/data";

const KINDS: CategoryKind[] = ["expense", "income", "investment"];

type Draft = {
  id?: string;
  name: string;
  kind: CategoryKind;
  icon: IconName;
  color: ColorName;
  monthlyBudget: string;
  isActive: boolean;
  parentId: string | null;
};

export function CategoryManager({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const m = useMessages();
  const t = m.ajustos.categories;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const edited = draft?.id ? categories.find((c) => c.id === draft.id) : undefined;
  const hasChildren = (id?: string) => Boolean(id && categories.some((c) => c.parentId === id));

  /** Nova categoria; amb `parent`, una subcategoria que n'hereta el tipus, la icona i el color. */
  const openNew = (parent?: Category) => {
    setError(null);
    const style = parent ? categoryStyle(parent) : null;
    setDraft({
      name: "",
      kind: parent?.kind ?? "expense",
      icon: style?.icon ?? "tag",
      color: style?.colorName ?? "lime",
      monthlyBudget: "",
      isActive: true,
      parentId: parent?.id ?? null,
    });
  };

  const open = (c?: Category) => {
    setError(null);
    if (!c) return openNew();
    const style = categoryStyle(c);
    setDraft({
      id: c.id,
      name: c.name,
      kind: c.kind,
      icon: style.icon,
      color: style.colorName,
      monthlyBudget: c.monthlyBudget ? c.monthlyBudget.replace(".", ",").replace(/,00$/, "") : "",
      isActive: c.isActive,
      parentId: c.parentId,
    });
  };

  const save = (patch: Partial<Draft> = {}) => {
    if (!draft) return;
    const next = { ...draft, ...patch };
    startTransition(async () => {
      const result = await saveCategory({
        id: next.id,
        name: next.name,
        kind: next.kind,
        icon: next.icon,
        color: next.color,
        monthlyBudget: next.monthlyBudget,
        isActive: next.isActive,
        parentId: next.parentId,
      });
      if (!result.ok) return setError(result.error);
      navigator.vibrate?.(10);
      setDraft(null);
      router.refresh();
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => open()}
        className="flex h-12 items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-semibold text-accent-ink"
      >
        <Icon name="plus" size={20} strokeWidth={2.2} />
        {t.newCategory}
      </button>

      {KINDS.map((key) => {
        const sections = categorySections(categories.filter((c) => c.kind === key));
        if (sections.length === 0) return null;
        return (
          <section key={key} className="flex flex-col gap-2">
            <h2 className="px-1 text-[15px] font-semibold">{m.ajustos.kinds[key].plural}</h2>
            {sections.map(({ key: id, parent, items }) => (
              <CategoryCard key={id}>
                {items.map((c) => (
                  <CategoryCell
                    key={c.id}
                    category={c}
                    faded={!c.isActive}
                    note={!c.isActive ? t.archived : c.monthlyBudget && <Money amount={c.monthlyBudget} noCents />}
                    onClick={() => open(c)}
                  />
                ))}
                {parent && <AddCell label={t.subcategory} icon={<Icon name="plus" size={16} />} onClick={() => openNew(parent)} />}
              </CategoryCard>
            ))}
          </section>
        );
      })}

      {draft && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/50" onClick={() => setDraft(null)}>
          <form
            role="dialog"
            aria-modal="true"
            aria-label={draft.id ? t.editCategory : t.newCategory}
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
            className="mx-auto flex max-h-[88dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-[28px] bg-ground p-5 pb-[calc(env(safe-area-inset-bottom)+20px)]"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{draft.id ? t.editCategory : t.newCategory}</h2>
              <button type="button" aria-label={m.common.actions.close} onClick={() => setDraft(null)} className="flex size-10 items-center justify-center rounded-full bg-surface">
                <Icon name="x" size={18} />
              </button>
            </div>

            <FormRows>
              <div className="flex items-center gap-3 py-2 ps-3">
                <CategoryBadge category={{ name: draft.name, icon: draft.icon, color: draft.color }} size={40} />
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={40} required aria-label={t.name} placeholder={t.namePlaceholder} className="h-10 min-w-0 flex-1 bg-transparent pe-4 text-[17px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-ink-3" />
              </div>
              {!hasChildren(draft.id) && (
                <FormRow label={t.parent}>
                  <select value={draft.parentId ?? ""} onChange={(e) => setDraft({ ...draft, parentId: e.target.value || null })} className={rowSelect}>
                  <option value="">{t.noParent}</option>
                  {categories
                    .filter((c) => c.parentId === null && c.kind === draft.kind && c.id !== draft.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </FormRow>
              )}
              {draft.kind === "expense" && (
                <FormRow label={t.monthlyBudget}>
                  <input value={draft.monthlyBudget} onChange={(e) => setDraft({ ...draft, monthlyBudget: e.target.value })} inputMode="decimal" placeholder={t.budgetPlaceholder} className={rowInput} />
                </FormRow>
              )}
              {edited && edited.parentId === null && (
                <button type="button" onClick={() => openNew(edited)} className="flex h-12 items-center gap-2 px-4 text-[15px] font-medium">
                  <Icon name="plus" size={16} />
                  {t.subcategory}
                </button>
              )}
            </FormRows>

            {!draft.id && (
              <div role="group" aria-label={t.kind} className="flex shrink-0 rounded-full bg-surface p-1">
                {KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={draft.kind === k}
                    onClick={() => setDraft({ ...draft, kind: k, parentId: draft.kind === k ? draft.parentId : null })}
                    className={`h-9 flex-1 rounded-full text-sm font-semibold ${draft.kind === k ? "bg-ink text-ground" : "text-ink-2"}`}
                  >
                    {m.ajustos.kinds[k].label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <span className="text-sm text-ink-2">{t.color}</span>
              <div className="flex flex-wrap gap-2.5">
                {COLOR_NAMES.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={t.colors[color]}
                    aria-pressed={draft.color === color}
                    onClick={() => setDraft({ ...draft, color })}
                    className={`size-8 rounded-full ring-offset-2 ring-offset-ground ${draft.color === color ? "ring-2 ring-ink" : ""}`}
                    style={{ background: CATEGORY_COLORS[color].bg }}
                  />
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm text-ink-2">{t.icon}</span>
              <div className="grid grid-cols-8 gap-1.5">
                {ICON_NAMES.map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    aria-label={t.icons[icon]}
                    aria-pressed={draft.icon === icon}
                    onClick={() => setDraft({ ...draft, icon })}
                    className={`flex aspect-square items-center justify-center rounded-2xl ${draft.icon === icon ? "bg-accent text-accent-ink" : "bg-surface text-ink"}`}
                  >
                    <Icon name={icon} />
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <p role="alert" className="text-sm text-negative">
                {error}
              </p>
            )}

            <button type="submit" disabled={pending} className="h-12 shrink-0 rounded-full bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-50">
              {pending ? m.common.actions.saving : draft.id ? m.common.actions.saveChanges : t.create}
            </button>
            {draft.id && (
              <button
                type="button"
                disabled={pending}
                onClick={() => save({ isActive: !draft.isActive })}
                className="flex h-10 shrink-0 items-center justify-center gap-2 rounded-full text-sm font-semibold text-ink-2"
              >
                <Icon name="archive" size={18} />
                {draft.isActive ? t.archive : t.restore}
              </button>
            )}
          </form>
        </div>
      )}
    </>
  );
}
