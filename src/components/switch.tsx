"use client";

export function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition ${on ? "justify-end bg-accent" : "justify-start bg-surface-2"}`}
    >
      <span className={`size-6 rounded-full ${on ? "bg-accent-ink" : "bg-ink-3"}`} />
    </button>
  );
}
