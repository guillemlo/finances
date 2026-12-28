"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { withRls } from "@/db";
import { profiles } from "@/db/schema";
import { CURRENCIES, defaultTaxCountry, LOCALES, TAX_COUNTRIES } from "@/i18n/config";
import { getPrefs, setPrefsCookies } from "@/i18n/server";
import { requireUser } from "@/lib/auth";

export async function setTheme(theme: "dark" | "light") {
  const user = await requireUser();
  const parsed = z.enum(["dark", "light"]).safeParse(theme);
  if (!parsed.success) return;
  await withRls(user, (tx) =>
    tx
      .insert(profiles)
      .values({ theme: parsed.data })
      .onConflictDoUpdate({ target: profiles.userId, set: { theme: parsed.data } }),
  );
}

const prefsInput = z.object({
  locale: z.enum(LOCALES).optional(),
  currency: z.enum(CURRENCIES).optional(),
  taxCountry: z.enum(TAX_COUNTRIES).optional(),
});

/** Canvia l'idioma, la divisa o el país dels impostos: es desa al perfil (per a tots els dispositius) i a les galetes (per a aquest). */
export async function updatePrefs(input: z.input<typeof prefsInput>): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const parsed = prefsInput.safeParse(input);
  if (!parsed.success) return { ok: false };
  const current = await getPrefs();
  const row = {
    locale: parsed.data.locale ?? current.locale,
    currency: parsed.data.currency ?? current.currency,
    // Només es desa si s'ha triat: si no, segueix l'idioma i la divisa.
    ...(parsed.data.taxCountry && { taxCountry: parsed.data.taxCountry }),
  };
  const [saved] = await withRls(user, (tx) =>
    tx
      .insert(profiles)
      .values(row)
      .onConflictDoUpdate({ target: profiles.userId, set: row })
      .returning({ taxCountry: profiles.taxCountry }),
  );
  await setPrefsCookies({ locale: row.locale, currency: row.currency, taxCountry: saved.taxCountry ?? defaultTaxCountry(row) });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setEveningReminder(on: boolean): Promise<{ ok: boolean }> {
  const user = await requireUser();
  if (typeof on !== "boolean") return { ok: false };
  await withRls(user, (tx) =>
    tx
      .insert(profiles)
      .values({ eveningReminder: on })
      .onConflictDoUpdate({ target: profiles.userId, set: { eveningReminder: on } }),
  );
  revalidatePath("/ajustos/notificacions");
  return { ok: true };
}
