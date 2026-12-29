"use server";

import { requireUser } from "@/lib/auth";
import { markBackup } from "@/lib/backup";

/** El fitxer ja és al dispositiu: compta com a còpia feta i l'avís mensual torna a començar. */
export async function backupSaved(): Promise<void> {
  await markBackup(await requireUser(), new Date());
}
