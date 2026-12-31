import { percent, ratio } from "@/lib/decimal";

/** Barra de progrés d'un objectiu; plena, en verd. */
export function GoalBar({ saved, target }: { saved: string; target: string }) {
  const done = (percent(saved, target) ?? 0) >= 100;
  return (
    <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-surface-2">
      <div className="glide h-full origin-left rounded-full transition-[scale,width] rtl:origin-right starting:scale-x-0" style={{ width: `${Math.min(1, ratio(saved, target)) * 100}%`, background: done ? "var(--positive)" : "var(--accent)" }} />
    </div>
  );
}
