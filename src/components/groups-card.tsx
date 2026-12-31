import Link from "next/link";

import type { Currency } from "@/i18n/config";
import { PrefsProvider } from "@/i18n/prefs";
import { getMessages, getPrefs } from "@/i18n/server";
import type { GroupView } from "@/lib/split";
import { openBalances } from "@/lib/split-math";

import { Icon } from "./icon";
import { Money } from "./money";

/**
 * Què et deuen o deus a cada grup. Només surt si n'hi ha algun: per crear-ne, hi ha l'entrada d'Ajustos. Amb diners
 * pendents, la icona s'encén i els imports van en verd (et deuen) o vermell (deus).
 */
export async function GroupsCard({ groups }: { groups: GroupView[] }) {
  if (groups.length === 0) return null;
  const [m, prefs] = await Promise.all([getMessages(), getPrefs()]);
  const t = m.grups;
  const items = groups.map((g) => ({ id: g.linkId, name: g.group.name, open: g.me ? openBalances(g.group, g.me) : null }));
  // Primer els que tenen alguna cosa pendent.
  const shown = [...items.filter((g) => g.open?.length), ...items.filter((g) => !g.open?.length)].slice(0, 3);
  const pending = items.some((g) => g.open?.length);
  const only = items.length === 1 ? items[0] : null;
  const amount = (currency: Currency, value: string, className: string) => (
    <PrefsProvider prefs={{ ...prefs, currency }}>
      <Money amount={value.replace("-", "")} className={`${className} ${value.startsWith("-") ? "text-negative" : "text-positive"}`} centsClassName="opacity-60" />
    </PrefsProvider>
  );
  return (
    <section className="flex flex-col rounded-3xl bg-surface px-4 pt-3.5 pb-4">
      <Link href={only ? `/grups/${only.id}` : "/grups"} className="flex items-center gap-3 transition active:opacity-70">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${pending ? "bg-accent text-accent-ink" : "bg-surface-2"}`}>
          <Icon name="users" size={20} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <h2 className="truncate text-[17px] leading-tight font-semibold">{only ? only.name : t.card}</h2>
          {only && <span className="text-[13px] text-ink-2">{only.open?.length === 0 ? t.even : t.card}</span>}
        </span>
        <Icon name="chevronRight" size={18} className="text-ink-3" />
      </Link>
      {only && pending && (
        <Link href={`/grups/${only.id}`} className="flex flex-wrap gap-x-7 gap-y-2 pt-3.5 transition active:opacity-70">
          {only.open!.map((b) => (
            <span key={b.currency} className="flex flex-col gap-1">
              <span className="text-[13px] text-ink-2">{b.amount.startsWith("-") ? t.owe : t.owed}</span>
              {amount(b.currency, b.amount, "text-[32px] leading-none font-semibold tracking-[-0.04em]")}
            </span>
          ))}
        </Link>
      )}
      {!only && (
        <div className="flex flex-col pt-2">
          {shown.map((g) => (
            <Link key={g.id} href={`/grups/${g.id}`} className="flex min-h-11 items-center justify-between gap-3 border-t border-line py-1.5 transition active:opacity-70">
              <span className="truncate text-[15px] font-medium">{g.name}</span>
              {g.open?.length === 0 && <span className="shrink-0 text-[13px] text-ink-2">{t.even}</span>}
              {g.open && g.open.length > 0 && (
                <span className="flex shrink-0 flex-col items-end">
                  {g.open.map((b) => (
                    <span key={b.currency} className="flex items-baseline gap-1.5">
                      <span className="text-[13px] text-ink-2">{b.amount.startsWith("-") ? t.owe : t.owed}</span>
                      {amount(b.currency, b.amount, "text-[17px] font-semibold")}
                    </span>
                  ))}
                </span>
              )}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
