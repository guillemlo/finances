import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Icon } from "@/components/icon";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { getProfile } from "@/lib/data";
import { isoDate } from "@/lib/format";

import { BackupPanel } from "./backup-panel";

export async function generateMetadata(): Promise<Metadata> {
  const m = await getMessages();
  return { title: `${m.copia.title} · ${m.common.appName}` };
}

export default async function BackupPage() {
  const m = await getMessages();
  return (
    <main className="flex flex-col gap-5 px-5 pt-5">
      <header className="flex items-center gap-3">
        <Link href="/ajustos" aria-label={m.common.actions.back} className="flex size-11 items-center justify-center rounded-full bg-surface">
          <Icon name="chevronLeft" />
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{m.copia.title}</h1>
      </header>
      <Suspense fallback={<div className="h-64 rounded-3xl bg-surface" aria-hidden="true" />}>
        <Backup />
      </Suspense>
    </main>
  );
}

async function Backup() {
  const profile = await getProfile(await requireUser());
  return <BackupPanel last={profile?.lastBackupAt ? isoDate(profile.lastBackupAt) : null} />;
}
