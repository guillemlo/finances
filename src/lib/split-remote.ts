import "server-only";

import { z } from "zod";

import { parseInvite } from "./split-invite";
import { APP_HEADER, ownOrigin } from "./split-notify";
import { GROUP_VERSION, snapshotSchema, VERSION_HEADER, type OpError, type SplitOp, type SplitSnapshot } from "./split-math";

/** Resposta de /api/grups. Els camps de més s'ignoren: les dues apps poden tenir versions diferents. */
const replySchema = z.union([
  z.object({ group: snapshotSchema }),
  z.object({ error: z.enum(["gone", "invalid", "memberInUse", "limit"]) }),
]);

export type RemoteReply =
  | { status: "ok"; group: SplitSnapshot }
  /** L'enllaç ja no val: han esborrat el grup o n'han fet un de nou. */
  | { status: "gone" }
  | { status: "rejected"; error: OpError }
  /** No s'hi ha pogut arribar, o ha respost una cosa que no és un grup. Es torna a provar més tard. */
  | { status: "offline" };

const TIMEOUT = 8_000;
/** Vercel no deixa respondre més de 4,5 MB; un grup de 3.000 despeses n'ocupa poc més d'un. */
const MAX_BYTES = 4_000_000;

async function readLimited(res: Response): Promise<string | null> {
  const reader = res.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Llegeix (sense `op`) o canvia un grup d'una altra app. L'adreça ve d'un enllaç que l'usuari ha enganxat: es torna a
 * validar cada vegada, no se segueixen redireccions i el que respon es comprova abans de fer-lo servir.
 */
export async function callRemote(host: string, token: string, op?: SplitOp): Promise<RemoteReply> {
  const target = parseInvite(`${host}/g#${token}`, process.env.NODE_ENV !== "production");
  if (!target) return { status: "gone" };
  const app = ownOrigin();
  try {
    const res = await fetch(`${target.host}/api/grups`, {
      method: op ? "POST" : "GET",
      headers: { Authorization: `Bearer ${target.token}`, Accept: "application/json", [VERSION_HEADER]: String(GROUP_VERSION), ...(app ? { [APP_HEADER]: app } : {}), ...(op ? { "Content-Type": "application/json" } : {}) },
      body: op ? JSON.stringify(op) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const text = await readLimited(res);
    const reply = text === null ? null : replySchema.safeParse(JSON.parse(text));
    if (!reply?.success) return { status: "offline" };
    if ("group" in reply.data) return { status: "ok", group: reply.data.group };
    return reply.data.error === "gone" ? { status: "gone" } : { status: "rejected", error: reply.data.error };
  } catch {
    return { status: "offline" };
  }
}
