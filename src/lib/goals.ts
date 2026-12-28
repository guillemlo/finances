import "server-only";

import { sql } from "drizzle-orm";

import { withRls, type JwtClaims } from "@/db";

import { monthlyNeeded } from "./goal-pace";

type Row = Record<string, unknown>;

export type Goal = {
  id: string;
  name: string;
  target: string;
  saved: string;
  accountId: string | null;
  accountName: string | null;
  date: string | null;
  /** El que caldria estalviar cada mes per arribar-hi a temps. Null si no hi ha data, ja ha passat o ja hi és. */
  monthly: string | null;
};

export async function getGoals(user: JwtClaims, today: string): Promise<Goal[]> {
  const rows = (await withRls(user, (tx) =>
    tx.execute(sql`
      select g.id::text, g.name, g.target_amount::text as target, g.account_id::text, a.name as account_name, g.target_date::text as date,
             (case when g.account_id is null then g.saved_amount
                   else greatest(coalesce((select b.balance from account_balances b where b.account_id = g.account_id order by b.date desc limit 1), 0), 0)
              end)::text as saved
      from savings_goals g left join accounts a on a.id = g.account_id
      order by g.target_date nulls last, g.created_at
    `),
  )) as unknown as Row[];
  return rows.map((r) => {
    const goal = {
      id: String(r.id),
      name: String(r.name),
      target: String(r.target),
      saved: String(r.saved),
      accountId: (r.account_id as string | null) ?? null,
      accountName: (r.account_name as string | null) ?? null,
      date: (r.date as string | null) ?? null,
    };
    return { ...goal, monthly: monthlyNeeded(goal, today) };
  });
}
