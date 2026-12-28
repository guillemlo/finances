import type { Metadata } from "next";

import { getMessages } from "@/i18n/server";

import { GuestGroup } from "./guest-group";

export async function generateMetadata(): Promise<Metadata> {
  const m = await getMessages();
  return { title: `${m.grups.card} · ${m.common.appName}`, robots: { index: false, follow: false } };
}

/** Un grup per a qui no té l'app. La pàgina és igual per a tothom: les dades les demana el navegador amb el secret de l'enllaç. */
export default function GuestPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-5 pt-6 pb-10">
      <GuestGroup />
    </main>
  );
}
