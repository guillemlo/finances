import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { QuickEntry } from "@/app/nou/quick-entry";
import { Icon } from "@/components/icon";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { getCategories, getConceptStats, getTransaction } from "@/lib/data";
import { todayIso } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  const m = await getMessages();
  return { title: `${m.moviments.detail.title} · ${m.common.appName}` };
}

/** Editar un moviment: la mateixa pantalla que apuntar-ne un, amb les dades posades. */
export default function TransactionPage({ params }: PageProps<"/moviments/[id]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-dvh w-full max-w-md bg-ground" />}>
      <Transaction params={params} />
    </Suspense>
  );
}

async function Transaction({ params }: Pick<PageProps<"/moviments/[id]">, "params">) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [tx, categories, concepts, m] = await Promise.all([getTransaction(user, id), getCategories(user), getConceptStats(user), getMessages()]);
  if (!tx) notFound();
  const back = `/moviments?mes=${tx.date.slice(0, 7)}`;

  if (tx.isGenerated) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-5 pt-5">
        <Link href={back} aria-label={m.moviments.detail.back} className="flex size-11 items-center justify-center rounded-full bg-surface">
          <Icon name="chevronLeft" />
        </Link>
        <p className="rounded-3xl bg-surface p-5 text-ink-2">{m.moviments.detail.generatedNotice}</p>
        <Link href="/cartera" className="flex h-14 items-center justify-center rounded-full bg-accent font-semibold text-accent-ink">
          {m.common.nav.portfolio}
        </Link>
      </main>
    );
  }

  const edit = {
    id: tx.id,
    amount: tx.amount ? tx.amount.replace(/^-/, "").replace(".", ",").replace(/,00$/, "") : "",
    concept: tx.concept,
    categoryId: tx.categoryId,
    date: tx.date,
    notes: tx.notes ?? "",
  };
  return (
    <QuickEntry
      // Si el moviment canvia, el formulari comença de nou amb les dades noves.
      key={JSON.stringify(edit)}
      categories={categories
        .filter((c) => c.isActive || c.id === tx.categoryId)
        .map(({ id: categoryId, name, kind, icon, color, parentId }) => ({ id: categoryId, name, kind, icon, color, parentId }))}
      concepts={concepts}
      today={todayIso()}
      edit={edit}
    />
  );
}
