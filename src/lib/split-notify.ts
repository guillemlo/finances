import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { adminDb } from "@/db";
import { splitGroups } from "@/db/schema";
import { getUserPrefs } from "@/i18n/server";

import { planGroupNotices } from "./notifications";
import { sendPushToUser } from "./push";
import { parseInvite } from "./split-invite";
import type { SplitExpense, SplitSnapshot } from "./split-math";

/** Amb quina adreça es presenta aquesta app quan parla amb la que guarda el grup: és on li ha d'avisar dels canvis. */
export const APP_HEADER = "X-Grups-App";
export const ownOrigin = (): string | null => (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null);

const MAX_APPS = 30;

type Target = { id: string; userId: string; token: string; apps: string[] };

/** Recorda quina app fa servir l'enllaç. Només adreces públiques: qui té l'enllaç no pot fer trucar a una xarxa interna. */
export async function rememberApp(target: Target, origin: string | null): Promise<void> {
  const app = origin && origin.length < 200 ? parseInvite(`${origin}/g#${target.token}`)?.host : null;
  if (!app || target.apps.includes(app) || target.apps.length >= MAX_APPS) return;
  await adminDb
    .update(splitGroups)
    .set({ apps: sql`${splitGroups.apps} || ${JSON.stringify([app])}::jsonb` })
    .where(and(eq(splitGroups.id, target.id), sql`not ${splitGroups.apps} ? ${app}`));
}

/**
 * Diu a les altres apps que el grup ha canviat. L'avís no porta cap dada: qui el rep torna a demanar el grup a l'adreça
 * que ja tenia desada. Si alguna no respon, ja ho veurà en obrir-se o quan passi el seu cron.
 */
export async function pingApps(groupId: string): Promise<void> {
  const [group] = await adminDb.select({ token: splitGroups.token, apps: splitGroups.apps }).from(splitGroups).where(eq(splitGroups.id, groupId));
  if (!group) return;
  await Promise.all(
    group.apps.map(async (app) => {
      const target = parseInvite(`${app}/g#${group.token}`);
      if (!target) return;
      const res = await fetch(`${target.host}/api/grups/avis`, {
        method: "POST",
        headers: { Authorization: `Bearer ${group.token}` },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
      }).catch(() => null);
      await res?.body?.cancel().catch(() => {});
      // Ja no hi té ningú aquest grup. Si hi tornen, es tornarà a apuntar sola.
      if (res?.status === 404) await adminDb.update(splitGroups).set({ apps: sql`${splitGroups.apps} - ${app}::text` }).where(eq(splitGroups.id, groupId));
    }),
  );
}

/** Avisa l'usuari de despeses noves que ha apuntat algú altre. Cada despesa, un sol cop, vingui per on vingui. */
export async function notifyExpenses(userId: string, linkId: string, group: SplitSnapshot, me: string | null, expenses: SplitExpense[]): Promise<number> {
  if (expenses.length === 0) return 0;
  const claimed = (await adminDb.execute(sql`
    insert into notification_log (user_id, key)
    select ${userId}::uuid, k from unnest(string_to_array(${expenses.map((e) => `grup:${e.id}`).join(",")}, ',')) as k
    where exists (select 1 from push_subscriptions s where s.user_id = ${userId}::uuid)
    on conflict (user_id, key) do nothing returning key
  `)) as unknown as Array<{ key: string }>;
  const fresh = expenses.filter((e) => claimed.some((c) => c.key === `grup:${e.id}`));
  const prefs = await getUserPrefs(userId);
  let sent = 0;
  for (const n of planGroupNotices(linkId, group, me, fresh, prefs.locale)) {
    sent += (await sendPushToUser(userId, { title: n.title, body: n.body, url: n.url, tag: n.tag })).sent;
  }
  return sent;
}
