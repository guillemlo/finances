import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Icon } from "@/components/icon";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { getGroups } from "@/lib/split";
import { balances } from "@/lib/split-math";

import { GroupList } from "./group-list";

export async function generateMetadata(): Promise<Metadata> {
  const m = await getMessages();
  return { title: `${m.grups.title} · ${m.common.appName}` };
}

export default async function GroupsPage() {
  const m = await getMessages();
  return (
    <main className="flex flex-col gap-5 px-5 pt-5">
      <header className="flex items-center gap-3">
        <Link href="/" aria-label={m.common.actions.back} className="flex size-11 items-center justify-center rounded-full bg-surface">
          <Icon name="chevronLeft" />
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{m.grups.card}</h1>
      </header>
      <Suspense fallback={<div className="h-48 rounded-3xl bg-surface" aria-hidden="true" />}>
        <Groups />
      </Suspense>
    </main>
  );
}

async function Groups() {
  const groups = await getGroups(await requireUser());
  return (
    <GroupList
      groups={groups.map((g) => ({
        id: g.linkId,
        name: g.group.name,
        currency: g.group.currency,
        people: g.group.members.length,
        balance: g.me ? balances(g.group).get(g.me)! : null,
      }))}
    />
  );
}
