import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { getCategories } from "@/lib/data";
import { todayIso } from "@/lib/format";
import { getGroup } from "@/lib/split";

import { GroupScreen } from "./group-screen";

export async function generateMetadata(): Promise<Metadata> {
  const m = await getMessages();
  return { title: `${m.grups.title} · ${m.common.appName}` };
}

export default function GroupPage({ params }: PageProps<"/grups/[id]">) {
  return (
    <main className="flex flex-col gap-5 px-5 pt-5">
      <Suspense fallback={<div className="h-96 rounded-3xl bg-surface" aria-hidden="true" />}>
        <Group params={params} />
      </Suspense>
    </main>
  );
}

async function Group({ params }: Pick<PageProps<"/grups/[id]">, "params">) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [view, categories] = await Promise.all([getGroup(user, id), getCategories(user)]);
  if (!view) notFound();
  const names = new Map(categories.map((c) => [c.id, c.name]));
  return (
    <GroupScreen
      key={id}
      initial={view}
      today={todayIso()}
      categories={categories
        .filter((c) => c.kind === "expense" && (c.isActive || c.id === view.categoryId))
        .map((c) => ({ id: c.id, name: c.parentId ? `${names.get(c.parentId)} › ${c.name}` : c.name }))
        .sort((a, b) => a.name.localeCompare(b.name))}
    />
  );
}
