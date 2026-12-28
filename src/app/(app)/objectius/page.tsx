import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Icon } from "@/components/icon";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { getAccountBalances } from "@/lib/balances";
import { todayIso } from "@/lib/format";
import { getGoals } from "@/lib/goals";

import { GoalManager } from "./goal-manager";

export async function generateMetadata(): Promise<Metadata> {
  const m = await getMessages();
  return { title: `${m.objectius.title} · ${m.common.appName}` };
}

export default async function GoalsPage() {
  const m = await getMessages();
  return (
    <main className="flex flex-col gap-5 px-5 pt-5">
      <header className="flex items-center gap-3">
        <Link href="/" aria-label={m.common.actions.back} className="flex size-11 items-center justify-center rounded-full bg-surface">
          <Icon name="chevronLeft" />
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{m.objectius.title}</h1>
      </header>
      <Suspense fallback={<div className="h-48 rounded-3xl bg-surface" aria-hidden="true" />}>
        <Goals />
      </Suspense>
    </main>
  );
}

async function Goals() {
  const user = await requireUser();
  const [goals, accounts] = await Promise.all([getGoals(user, todayIso()), getAccountBalances(user)]);
  return <GoalManager goals={goals} accounts={accounts.map(({ id, name }) => ({ id, name }))} />;
}
