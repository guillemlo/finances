import Link from "next/link";

import { getMessages, getPrefs } from "@/i18n/server";
import type { AccountBalance } from "@/lib/balances";
import { accountLogo } from "@/lib/brands";
import { add } from "@/lib/decimal";
import { dayMonth } from "@/lib/format";

import { Icon } from "./icon";
import { Logo } from "./logo";
import { Money } from "./money";

/** Què hi ha a cada compte, amb la data de l'últim saldo i el total. */
export async function AccountsCard({ accounts }: { accounts: AccountBalance[] }) {
  const [m, { locale }] = await Promise.all([getMessages(), getPrefs()]);
  const t = m.estadistiques.accounts;
  const known = accounts.filter((a) => a.balance !== null);
  if (accounts.length === 0) return null;
  return (
    <Link href="/ajustos/saldos" className="flex flex-col rounded-3xl bg-surface px-4 py-3 transition active:opacity-70">
      <span className="flex items-center justify-between pb-1">
        <h2 className="text-[17px] font-semibold">{t.title}</h2>
        <span className="flex items-center gap-1 text-[13px] text-ink-2">
          {t.update}
          <Icon name="chevronRight" size={16} />
        </span>
      </span>
      {known.map((a) => (
        <span key={a.id} className="flex items-center gap-2.5 border-t border-line py-2 text-sm">
          <Logo src={accountLogo(a.name)} size={30}>
            <span aria-hidden="true" className="flex size-[30px] shrink-0 items-center justify-center rounded-full bg-surface-2">
              <Icon name="wallet" size={14} />
            </span>
          </Logo>
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="truncate">{a.name}</span>
            <span className="text-xs text-ink-3">{a.date && dayMonth(a.date, locale)}</span>
          </span>
          <Money amount={a.balance} className={`shrink-0 font-semibold ${a.balance?.startsWith("-") ? "text-negative" : ""}`} />
        </span>
      ))}
      {known.length > 1 && (
        <span className="flex justify-between border-t border-line pt-2 text-sm font-semibold">
          <span>{t.total}</span>
          <Money amount={add(...known.map((a) => a.balance!))} />
        </span>
      )}
      {known.length === 0 && <span className="border-t border-line pt-2 text-sm text-ink-2">{t.empty}</span>}
    </Link>
  );
}
