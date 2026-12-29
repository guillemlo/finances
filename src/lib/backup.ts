import "server-only";

import { getTableColumns, sql } from "drizzle-orm";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";

import { withRls, type JwtClaims, type Tx } from "@/db";
import * as s from "@/db/schema";

import { csvTable, type CsvStyle } from "./csv-export";
import { regenerateTaxLots } from "./tax-lots";

/**
 * Còpia de seguretat: totes les files de l'usuari, taula per taula, en un sol fitxer.
 *
 * - L'ordre és el de restaurar: cada taula va després de les que necessita. Per esborrar, al revés.
 * - `user_id` no surt al fitxer: les dades es poden restaurar en un altre compte o en una base de dades nova.
 * - Queden fora els lots fiscals (es tornen a calcular), els tipus de canvi (són públics i es tornen a baixar), les
 *   subscripcions de les notificacions i els secrets de la instal·lació.
 */
const TABLES: PgTable[] = [
  s.profiles, s.categories, s.accounts, s.accountBalances, s.savingsGoals, s.recurringRules, s.holdings, s.trades, s.transactions,
  s.conceptAliases, s.fiscalYears, s.prices, s.netWorthSnapshots, s.splitGroups, s.splitMembers, s.splitExpenses, s.splitLinks, s.splitEntries,
];
/** El nom real de cada columna a la base de dades; `user_id` el posa sempre Postgres amb l'usuari autenticat. */
const snake = (name: string) => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const INFO = TABLES.map((table) => ({
  name: getTableConfig(table).name,
  columns: Object.entries(getTableColumns(table)).filter(([, c]) => !c.generated).map(([key]) => snake(key)).filter((c) => c !== "user_id"),
}));

const backupSchema = z.object({
  format: z.literal("finances"),
  version: z.literal(1),
  createdAt: z.iso.datetime(),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown())).max(300_000)),
});
export type Backup = z.infer<typeof backupSchema>;
export type BackupSummary = { createdAt: string; movements: number; trades: number; accounts: number; groups: number; from: string | null; to: string | null };

export async function createBackup(user: JwtClaims, now: Date): Promise<Backup> {
  const tables = await withRls(user, async (tx) => {
    const out: Backup["tables"] = {};
    for (const { name } of INFO) {
      // Els números, com a text: JavaScript n'arrodoniria alguns.
      const rows = (await tx.execute(sql`
        select (
          select jsonb_object_agg(e.key, case when jsonb_typeof(e.value) = 'number' then to_jsonb(e.value #>> '{}') else e.value end)
          from jsonb_each(to_jsonb(t) - 'user_id') e
        ) as row from ${sql.identifier(name)} t where t.user_id = ${user.sub}
      `)) as unknown as Array<{ row: Record<string, unknown> }>;
      out[name] = rows.map((r) => r.row);
    }
    return out;
  });
  return { format: "finances", version: 1, createdAt: now.toISOString(), tables };
}

export async function markBackup(user: JwtClaims, at: Date): Promise<void> {
  await withRls(user, (tx) => tx.insert(s.profiles).values({ lastBackupAt: at }).onConflictDoUpdate({ target: s.profiles.userId, set: { lastBackupAt: at } }));
}

/** Null si el text no és una còpia d'aquesta app. */
export function parseBackup(text: string): Backup | null {
  try {
    const parsed = backupSchema.safeParse(JSON.parse(text));
    return parsed.success && parsed.data.tables.transactions && parsed.data.tables.categories ? parsed.data : null;
  } catch {
    return null;
  }
}

export function summarize(b: Backup): BackupSummary {
  const dates = b.tables.transactions.map((t) => String(t.date)).sort();
  const count = (name: string) => b.tables[name]?.length ?? 0;
  return {
    createdAt: b.createdAt,
    movements: dates.length,
    trades: count("trades"),
    accounts: count("accounts"),
    groups: count("split_links"),
    from: dates[0] ?? null,
    to: dates.at(-1) ?? null,
  };
}

const BATCH = 1000;

async function insertRows(tx: Tx, name: string, allowed: string[], rows: Array<Record<string, unknown>>) {
  // Una còpia antiga pot no tenir columnes que s'han afegit després: aquelles es queden amb el valor per defecte.
  const present = new Set(rows.flatMap((r) => Object.keys(r)));
  const columns = allowed.filter((c) => present.has(c));
  if (columns.length === 0) return;
  const list = sql.join(columns.map((c) => sql.identifier(c)), sql`, `);
  // Les subcategories van després de les categories principals, que han d'existir abans.
  const sorted = name === "categories" ? [...rows].sort((a, b) => Number(Boolean(a.parent_id)) - Number(Boolean(b.parent_id))) : rows;
  for (let i = 0; i < sorted.length; i += BATCH) {
    await tx.execute(sql`
      insert into ${sql.identifier(name)} (${list})
      select ${list} from jsonb_populate_recordset(null::${sql.identifier(name)}, ${JSON.stringify(sorted.slice(i, i + BATCH))}::text::jsonb)
    `);
  }
}

/**
 * Substitueix TOTES les dades de l'usuari per les de la còpia. Va en una sola transacció i amb la RLS activa: o queda
 * tot restaurat o no canvia res, i mai pot tocar les dades de ningú més.
 */
export async function restoreBackup(user: JwtClaims, b: Backup): Promise<void> {
  await withRls(user, async (tx) => {
    for (const { name } of [...INFO].reverse()) await tx.execute(sql`delete from ${sql.identifier(name)} where user_id = ${user.sub}`);
    for (const { name, columns } of INFO) await insertRows(tx, name, columns, b.tables[name] ?? []);
    const lastBackupAt = new Date(b.createdAt);
    await tx.insert(s.profiles).values({ lastBackupAt }).onConflictDoUpdate({ target: s.profiles.userId, set: { lastBackupAt } });
    // Els lots fiscals només els pot escriure el servidor: es deixa el rol de l'usuari, dins de la mateixa transacció.
    await tx.execute(sql`reset role`);
    await regenerateTaxLots(tx, user.sub);
  });
}

export type SheetLabels = { movements: string[]; trades: string[]; sides: Record<string, string> };

/** Els moviments o les operacions, per obrir amb un full de càlcul. */
export async function exportSheet(user: JwtClaims, sheet: "movements" | "trades", labels: SheetLabels, style: CsvStyle): Promise<string> {
  return withRls(user, async (tx) => {
    if (sheet === "movements") {
      const rows = (await tx.execute(sql`
        select t.date::text, t.concept, t.amount::text, coalesce(p.name || ' › ', '') || c.name as category, a.name as account, t.notes
        from transactions t join categories c on c.id = t.category_id left join categories p on p.id = c.parent_id left join accounts a on a.id = t.account_id
        order by t.date, t.created_at
      `)) as unknown as Array<Record<string, string | null>>;
      return csvTable(labels.movements, rows.map((r) => [r.date, r.concept, { number: r.amount }, r.category, r.account, r.notes]), style);
    }
    const rows = (await tx.execute(sql`
      select t.date::text, h.name, coalesce(h.ticker, h.isin) as code, t.side::text, t.quantity::text, t.price::text, h.currency::text,
             t.fees::text, t.amount_eur::text as amount, a.name as account, t.notes
      from trades t join holdings h on h.id = t.holding_id join accounts a on a.id = h.account_id order by t.date, t.created_at
    `)) as unknown as Array<Record<string, string | null>>;
    return csvTable(
      labels.trades,
      rows.map((r) => [r.date, r.name, r.code, labels.sides[r.side!] ?? r.side, { number: r.quantity }, { number: r.price }, r.currency, { number: r.fees }, { number: r.amount }, r.account, r.notes]),
      style,
    );
  });
}
