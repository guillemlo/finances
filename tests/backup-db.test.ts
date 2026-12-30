/** Còpia de seguretat contra el Supabase local (`supabase start`): baixar, perdre-ho tot, recuperar i comparar. */
import { createClient } from "@supabase/supabase-js";
import { eq, is, sql } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { beforeAll, describe, expect, test } from "vitest";

import { adminDb, withRls } from "@/db";
import * as s from "@/db/schema";
import { createBackup, exportSheet, parseBackup, restoreBackup, summarize, type Backup } from "@/lib/backup";
import { regenerateTaxLots } from "@/lib/tax-lots";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const as = (sub: string) => ({ sub, role: "authenticated" });
const user = { a: "", b: "", empty: "" };
const now = new Date("2026-12-29T10:00:00.000Z");
const again = (b: Backup) => parseBackup(JSON.stringify(b))!;
const sorted = (b: Backup) => Object.fromEntries(Object.entries(b.tables).map(([k, rows]) => [k, rows.map((r) => JSON.stringify(Object.entries(r).sort())).sort()]));
/** Totes les dades menys la data de l'última còpia, que canvia en recuperar. */
const data = async (id: string) => {
  const b = await createBackup(as(id), now);
  for (const p of b.tables.profiles) delete p.last_backup_at;
  return sorted(b);
};
const fiscal = (id: string) =>
  adminDb.execute(sql`select d.quantity::text, d.proceeds_eur::text, d.cost_basis_eur::text, d.sell_trade_id::text, l.buy_trade_id::text
    from tax_disposals d join tax_lots l on l.id = d.tax_lot_id where d.user_id = ${id} order by d.sell_trade_id, l.buy_trade_id`);

async function seed(id: string, concept: string) {
  await withRls(as(id), async (tx) => {
    await tx.insert(s.profiles).values({ taxCountry: "il", currency: "ILS", locale: "he" });
    const [food, invest] = await tx.insert(s.categories).values([{ name: "Menjar", kind: "expense", monthlyBudget: "300" }, { name: "Accions", kind: "investment" }]).returning();
    const [coffee] = await tx.insert(s.categories).values({ name: "Cafès", kind: "expense", parentId: food.id }).returning();
    const [broker] = await tx.insert(s.accounts).values({ name: "Broker", kind: "broker" }).returning();
    await tx.insert(s.accountBalances).values({ accountId: broker.id, date: "2026-12-01", balance: "310.55" });
    await tx.insert(s.savingsGoals).values({ name: "Viatge", targetAmount: "2000", accountId: broker.id });
    const [rule] = await tx.insert(s.recurringRules).values({ concept: "Lloguer", amount: "-750", categoryId: food.id, frequency: "monthly", dayOfMonth: 1, startDate: "2026-01-01" }).returning();
    const [h] = await tx.insert(s.holdings).values({ name: "Apple", kind: "stock", accountId: broker.id, currency: "USD" }).returning();
    const [buy] = await tx.insert(s.trades).values([
      { holdingId: h.id, date: "2026-02-01", side: "buy", quantity: "123456789012.12345678", amountEur: "1000.10", fxRate: "1.08765432" },
      { holdingId: h.id, date: "2026-06-01", side: "sell", quantity: "23456789012.12345678", amountEur: "400.20" },
    ]).returning();
    await tx.insert(s.transactions).values([
      { date: "2026-12-02", concept, amount: "-1.80", categoryId: coffee.id, notes: "amb \"cometes\", ñ i עברית\ni salt" },
      { date: "2026-12-01", concept: "Lloguer", amount: "-750", categoryId: food.id, recurringId: rule.id },
      { date: "2026-02-01", concept: "Compra", amount: "-1000.10", categoryId: invest.id, tradeId: buy.id },
      { date: "2026-12-03", concept: "Pendent", amount: null, status: "pending", categoryId: food.id },
    ]);
    await tx.insert(s.conceptAliases).values({ alias: "cafe", canonical: "Cafè" });
    await tx.insert(s.prices).values({ holdingId: h.id, date: "2026-12-01", price: "190.12345678", currency: "USD" });
    await tx.insert(s.netWorthSnapshots).values({ date: "2026-12-01", marketValue: "5000", breakdown: { stocks: "5000" } });
    const [g] = await tx.insert(s.splitGroups).values({ name: "Roma", token: `secret-${id}` }).returning();
    const [m] = await tx.insert(s.splitMembers).values({ groupId: g.id, name: "Guiu" }).returning();
    await tx.insert(s.splitExpenses).values({ groupId: g.id, concept: "Sopar", amount: "30", date: "2026-12-20", paidBy: m.id, currency: "ILS", shares: [{ member: m.id, amount: "30.00" }] });
    await tx.insert(s.splitLinks).values({ groupId: g.id, memberId: m.id });
  });
  await regenerateTaxLots(adminDb, id);
}

beforeAll(async () => {
  for (const who of ["a", "b", "empty"] as const) {
    const { data: created, error } = await admin.auth.admin.createUser({ email: `copia-${who}-${Date.now()}@test.local`, password: "contrasenya-de-test-local", email_confirm: true });
    if (error) throw error;
    user[who] = created.user.id;
  }
  await seed(user.a, "=1+1");
  await seed(user.b, "D'algú altre");
});

describe("còpia de seguretat", () => {
  test("cada taula amb dades de l'usuari és a la còpia o queda fora expressament", async () => {
    const outside = ["tax_lots", "tax_disposals", "push_subscriptions", "notification_log"];
    const owned = (Object.values(s) as unknown[]).filter((t): t is PgTable => is(t, PgTable)).map(getTableConfig).filter((t) => t.columns.some((c) => c.name === "user_id" || c.name === "userId")).map((t) => t.name);
    expect(owned.length).toBeGreaterThan(15);
    expect([...Object.keys((await createBackup(as(user.a), now)).tables), ...outside].sort()).toEqual([...new Set(owned)].sort());
  });

  test("només hi ha les dades pròpies, sense l'identificador de l'usuari", async () => {
    const text = JSON.stringify(await createBackup(as(user.a), now));
    expect(text).not.toContain("D'algú altre");
    expect(text).not.toContain("user_id");
    expect(text).toContain("123456789012.12345678");
  });

  test("després de perdre-ho tot es recupera igual, i ningú altre ho nota", async () => {
    const [before, other, tax] = [await data(user.a), await data(user.b), await fiscal(user.a)];
    expect(tax.length).toBeGreaterThan(0);
    const copy = again(await createBackup(as(user.a), now));
    expect(summarize(copy)).toEqual({ createdAt: now.toISOString(), movements: 4, trades: 2, accounts: 1, groups: 1, from: "2026-02-01", to: "2026-12-03" });
    await withRls(as(user.a), async (tx) => {
      await tx.delete(s.transactions);
      await tx.delete(s.trades);
      await tx.insert(s.categories).values({ name: "Sobra", kind: "expense" });
    });
    expect(await data(user.a)).not.toEqual(before);
    await restoreBackup(as(user.a), copy);
    expect(await data(user.a)).toEqual(before);
    expect([...(await fiscal(user.a))]).toEqual([...tax]);
    expect(await data(user.b)).toEqual(other);
  });

  test("es pot recuperar en un compte nou (base de dades nova)", async () => {
    const copy = again(await createBackup(as(user.a), now));
    const before = await data(user.a);
    // L'original ja no hi és, com passaria si s'hagués perdut la base de dades.
    await adminDb.execute(sql`delete from transactions where user_id = ${user.a}`);
    await restoreBackup(as(user.a), { ...copy, tables: { categories: [], transactions: [] } });
    await restoreBackup(as(user.empty), copy);
    expect(await data(user.empty)).toEqual(before);
    await restoreBackup(as(user.empty), { ...copy, tables: { categories: [], transactions: [] } });
    await restoreBackup(as(user.a), copy);
    expect(await data(user.a)).toEqual(before);
  });

  test("una còpia trencada no canvia res", async () => {
    const before = await data(user.a);
    const copy = again(await createBackup(as(user.a), now));
    copy.tables.transactions[0].category_id = crypto.randomUUID();
    await expect(restoreBackup(as(user.a), copy)).rejects.toThrow();
    expect(await data(user.a)).toEqual(before);
    expect(parseBackup("hola")).toBeNull();
    expect(parseBackup('{"format":"altra cosa"}')).toBeNull();
  });

  test("una còpia manipulada no pot escriure a nom d'un altre", async () => {
    const other = await data(user.b);
    const copy = again(await createBackup(as(user.a), now));
    for (const row of copy.tables.transactions) row.user_id = user.b;
    copy.tables.app_secrets = [{ key: "x", value: "y" }];
    await restoreBackup(as(user.a), copy);
    expect(await data(user.b)).toEqual(other);
    expect(await adminDb.select().from(s.appSecrets).where(eq(s.appSecrets.key, "x"))).toEqual([]);
  });

  test("els fulls: coma decimal, cometes i cap fórmula", async () => {
    const labels = { movements: ["Data", "Concepte"], trades: ["Data"], sides: { buy: "Compra", sell: "Venda" } };
    const csv = await exportSheet(as(user.a), "movements", labels, { separator: ";", decimal: "," });
    expect(csv.startsWith("\uFEFFData;Concepte\r\n")).toBe(true);
    expect(csv).toContain(`2026-12-02;'=1+1;-1,80;Menjar › Cafès;;"amb ""cometes"", ñ i עברית\ni salt"`);
    expect(csv).not.toContain("D'algú altre");
    const trades = await exportSheet(as(user.a), "trades", labels, { separator: ",", decimal: "." });
    expect(trades).toContain("2026-02-01,Apple,,Compra,123456789012.12345678,,USD,0.00,1000.10,Broker,");
  });
});
