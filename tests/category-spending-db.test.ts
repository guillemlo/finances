/** Despesa per categoria contra el Supabase local (`supabase start`). */
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, test } from "vitest";

import { withRls } from "@/db";
import { categories, transactions } from "@/db/schema";
import { getCategorySpending } from "@/lib/data";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
let id = "";
const as = () => ({ sub: id, role: "authenticated" });

beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email: `categories-${Date.now()}@example.test`, password: crypto.randomUUID(), email_confirm: true });
  if (error) throw error;
  id = data.user.id;
  await withRls(as(), async (tx) => {
    const [a, b, c, gone] = await tx.insert(categories).values(["Salut", "Viatges", "Oci", "Impostos"].map((name) => ({ name, kind: "expense" as const }))).returning();
    await tx.insert(transactions).values([
      { date: "2026-05-01", concept: "a", amount: "-45", categoryId: a.id },
      { date: "2026-05-01", concept: "b", amount: "-2280.40", categoryId: b.id },
      { date: "2026-05-01", concept: "c", amount: "-310", categoryId: c.id },
      { date: "2025-05-01", concept: "d", amount: "-1260", categoryId: gone.id },
    ]);
  });
});
afterAll(async () => {
  await admin.auth.admin.deleteUser(id);
});

test("de més a menys segons l'import, i les que ja no tenen despesa només si es demanen", async () => {
  const period = { start: "2026-01-01", end: "2027-01-01", prevStart: "2025-01-01", prevEnd: "2026-01-01" };
  expect((await getCategorySpending(as(), period)).map((c) => c.name)).toEqual(["Viatges", "Oci", "Salut"]);
  expect((await getCategorySpending(as(), period, { gone: true })).map((c) => [c.name, c.current, c.previous]).at(-1)).toEqual(["Impostos", "0", "1260.00"]);
});
