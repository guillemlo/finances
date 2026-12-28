import Link from "next/link";

import { getMessages } from "@/i18n/server";
import { percent } from "@/lib/decimal";
import type { Goal } from "@/lib/goals";

import { GoalBar } from "./goal-bar";
import { Icon } from "./icon";

export async function GoalsCard({ goals }: { goals: Goal[] }) {
  const m = await getMessages();
  return (
    <Link href="/objectius" className="flex flex-col gap-2.5 rounded-3xl bg-surface px-4 py-3 transition active:opacity-70">
      <span className="flex items-center gap-2">
        <Icon name="target" size={18} />
        <h2 className="flex-1 text-[15px] font-semibold">{goals.length ? m.objectius.title : m.objectius.create}</h2>
        <Icon name="chevronRight" size={16} className="text-ink-3" />
      </span>
      {goals.slice(0, 3).map((g) => (
        <span key={g.id} className="flex flex-col gap-1.5">
          <span className="flex justify-between gap-2 text-sm">
            <span className="truncate">{g.name}</span>
            <span className="font-semibold">{m.avui.percent(percent(g.saved, g.target) ?? 0)}</span>
          </span>
          <GoalBar saved={g.saved} target={g.target} />
        </span>
      ))}
    </Link>
  );
}
