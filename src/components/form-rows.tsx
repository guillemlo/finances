"use client";

import type { ReactNode } from "react";

import { useMessages } from "@/i18n/prefs";

import { Icon } from "./icon";

/** Camps d'una fila (16 px com a mínim: amb menys, l'iPhone fa zoom en tocar-los). */
export const rowInput = "h-12 min-w-0 flex-1 bg-transparent text-end text-base text-ink outline-none placeholder:text-ink-3";
export const rowDate = "ms-auto h-12 min-w-0 bg-transparent text-end text-base text-ink outline-none";
export const rowSelect = "row-select ms-auto h-12 max-w-[65%] min-w-0 bg-transparent text-base text-ink outline-none disabled:opacity-60";

/** Targeta amb un camp per fila: el nom a l'inici i el valor al final. */
export function FormRows({ children }: { children: ReactNode }) {
  return <div className="flex shrink-0 flex-col divide-y divide-line overflow-hidden rounded-[20px] bg-surface">{children}</div>;
}

export function FormRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-h-12 items-center gap-3 px-4 has-[:focus-visible]:bg-surface-2">
      <span className="shrink-0 text-[15px] text-ink-2">{label}</span>
      {children}
    </label>
  );
}

/** Full que puja des de baix amb un formulari. */
export function FormSheet({ title, onClose, onSubmit, children }: { title: string; onClose: () => void; onSubmit: () => void; children: ReactNode }) {
  const close = useMessages().common.actions.close;
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="mx-auto flex max-h-[88dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-[28px] bg-ground px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+16px)]"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" aria-label={close} onClick={onClose} className="flex size-9 items-center justify-center rounded-full bg-surface">
            <Icon name="x" size={18} />
          </button>
        </div>
        {children}
      </form>
    </div>
  );
}
