import "server-only";

import { sql } from "drizzle-orm";

import { adminDb } from "@/db";
import { getUserPrefs } from "@/i18n/server";

import { planEveningNotice } from "./notifications";
import { sendPushToUser } from "./push";
import { syncAllGroups } from "./split";

type Row = Record<string, unknown>;

/**
 * Recordatori del vespre: a qui té les notificacions i el recordatori activats i avui no ha apuntat res a mà
 * (no hi compten els recurrents ni les operacions de la cartera).
 */
export async function runEvening(today: string): Promise<{ date: string; sent: number }> {
  const users = (await adminDb.execute(sql`
    select pr.user_id::text,
           (${today}::date - (select max((t.created_at at time zone 'Europe/Madrid')::date) from transactions t
             where t.user_id = pr.user_id and t.trade_id is null and t.recurring_id is null)) as days,
           (select count(*)::int from transactions t where t.user_id = pr.user_id and t.status = 'pending') as pending
    from profiles pr
    where pr.evening_reminder
      and exists (select 1 from push_subscriptions s where s.user_id = pr.user_id)
      and not exists (select 1 from notification_log n where n.user_id = pr.user_id and n.key = ${`vespre:${today}`})
  `)) as unknown as Row[];
  await syncAllGroups().catch((e) => console.error("grups", e));
  let sent = 0;
  for (const u of users) {
    const userId = String(u.user_id);
    const { locale } = await getUserPrefs(userId);
    const notice = planEveningNotice(u.days === null ? null : Number(u.days), today, locale);
    if (!notice) continue;
    const result = await sendPushToUser(userId, { title: notice.title, body: notice.body, url: notice.url, tag: notice.tag, badge: Number(u.pending) });
    if (result.sent === 0) continue;
    await adminDb.execute(sql`insert into notification_log (user_id, key) values (${userId}, ${notice.key}) on conflict (user_id, key) do nothing`);
    sent++;
  }
  return { date: today, sent };
}
