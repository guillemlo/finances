"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { withRls } from "@/db";
import { accounts, savingsGoals } from "@/db/schema";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { parseAmountInput } from "@/lib/format";

const goalInput = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(60),
  target: z.string(),
  saved: z.string(),
  accountId: z.uuid().nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});

type Result = { ok: true } | { ok: false; error: string };

function revalidate() {
  revalidatePath("/");
  revalidatePath("/objectius");
}

export async function saveGoal(input: z.input<typeof goalInput>): Promise<Result> {
  const user = await requireUser();
  const m = await getMessages();
  const parsed = goalInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.path[0] === "name" ? m.objectius.nameRequired : m.common.errors.invalid };
  const { id, name, accountId, date } = parsed.data;
  const target = parseAmountInput(parsed.data.target);
  if (!target || target === "0.00") return { ok: false, error: m.objectius.targetRequired };
  const saved = parsed.data.saved.trim() ? parseAmountInput(parsed.data.saved) : "0.00";
  if (saved === null) return { ok: false, error: m.common.errors.invalidAmount };

  const ok = await withRls(user, async (tx) => {
    if (accountId) {
      const [account] = await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, accountId));
      if (!account) return false;
    }
    const values = { name, targetAmount: target, savedAmount: saved, accountId, targetDate: date };
    if (!id) {
      await tx.insert(savingsGoals).values(values);
      return true;
    }
    return (await tx.update(savingsGoals).set(values).where(eq(savingsGoals.id, id)).returning({ id: savingsGoals.id })).length > 0;
  });
  if (!ok) return { ok: false, error: m.common.errors.invalid };
  revalidate();
  return { ok: true };
}

export async function deleteGoal(id: string): Promise<Result> {
  const user = await requireUser();
  const m = await getMessages();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: m.common.errors.invalid };
  await withRls(user, (tx) => tx.delete(savingsGoals).where(eq(savingsGoals.id, id)));
  revalidate();
  return { ok: true };
}
