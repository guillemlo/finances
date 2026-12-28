import Link from "next/link";

import { PrefsProvider } from "@/i18n/prefs";
import { getMessages, getPrefs } from "@/i18n/server";
import type { GroupView } from "@/lib/split";
import { balances } from "@/lib/split-math";

import { Icon } from "./icon";
import { Money } from "./money";

/** Què et deuen o deus a cada grup. Només surt si n'hi ha algun: per crear-ne, hi ha l'entrada d'Ajustos. */
export async function GroupsCard({ groups }: { groups: GroupView[] }) {
  if (groups.length === 0) return null;
  const [m, prefs] = await Promise.all([getMessages(), getPrefs()]);
  return (
    <Link href="/grups" className="flex flex-col gap-2 rounded-3xl bg-surface px-4 py-3 transition active:opacity-70">
      <span className="flex items-center gap-2">
        <Icon name="users" size={18} />
        <h2 className="flex-1 text-[15px] font-semibold">{m.grups.card}</h2>
        <Icon name="chevronRight" size={16} className="text-ink-3" />
      </span>
      {groups.slice(0, 3).map((g) => {
        const mine = g.me ? balances(g.group).get(g.me)! : null;
        return (
          <span key={g.linkId} className="flex justify-between gap-2 text-sm">
            <span className="truncate">{g.group.name}</span>
            {mine && (
              <PrefsProvider prefs={{ ...prefs, currency: g.group.currency }}>
                {mine === "0.00" ? <span className="text-ink-2">{m.grups.even}</span> : <Money amount={mine} signed className="shrink-0 font-semibold" />}
              </PrefsProvider>
            )}
          </span>
        );
      })}
    </Link>
  );
}
