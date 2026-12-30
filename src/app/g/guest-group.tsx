"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { GroupBoard, InviteButton, useGroupBoard, type BoardResult } from "@/components/group-board";
import type { Currency } from "@/i18n/config";
import { useMessages } from "@/i18n/prefs";
import { todayIso } from "@/lib/format";
import { TOKEN } from "@/lib/split-invite";
import { GROUP_VERSION, snapshotSchema, VERSION_HEADER, type OpError, type SplitOp, type SplitSnapshot } from "@/lib/split-math";

type View = { group: SplitSnapshot };
type Result = BoardResult<View, OpError | "gone">;

async function call(token: string, op?: SplitOp): Promise<Result> {
  const res = await fetch("/api/grups", {
    method: op ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, [VERSION_HEADER]: String(GROUP_VERSION), ...(op ? { "Content-Type": "application/json" } : {}) },
    body: op ? JSON.stringify(op) : undefined,
    credentials: "omit",
    cache: "no-store",
  });
  const body = (await res.json()) as { group?: unknown; error?: OpError | "gone" };
  if (body.error) return { ok: false, error: body.error };
  return { ok: true, view: { group: snapshotSchema.parse(body.group) } };
}

async function rateFor(token: string, from: Currency, to: Currency): Promise<string | null> {
  const res = await fetch(`/api/grups?from=${from}&to=${to}`, { headers: { Authorization: `Bearer ${token}` }, credentials: "omit", cache: "no-store" });
  return ((await res.json()) as { rate?: string | null }).rate ?? null;
}

const subscribeHash = (fn: () => void) => {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
};

export function GuestGroup() {
  const t = useMessages().grups;
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash.slice(1), () => null);
  if (hash === null) return <p className="text-ink-2">{t.loading}</p>;
  return TOKEN.test(hash) ? <Guest key={hash} token={hash} /> : <p role="alert" className="rounded-3xl bg-surface p-5 text-ink-2">{t.errors.gone}</p>;
}

function Guest({ token }: { token: string }) {
  const t = useMessages().grups;
  const load = useCallback(() => call(token), [token]);
  const send = useCallback((op: SplitOp) => call(token, op), [token]);
  const loadRate = useCallback((from: Currency, to: Currency) => rateFor(token, from, to), [token]);
  const board = useGroupBoard<View, OpError | "gone">(null, load, send);
  const group = board.view?.group;
  const groupId = group?.id;
  const [me, setMe] = useState<string | null>(null);

  // Qui soc es recorda només en aquest navegador.
  useEffect(() => {
    if (!groupId) return;
    const timer = setTimeout(() => {
      try {
        setMe(localStorage.getItem(`grup:${groupId}`));
      } catch {}
    }, 0);
    return () => clearTimeout(timer);
  }, [groupId]);
  const pick = (id: string) => {
    setMe(id);
    try {
      localStorage.setItem(`grup:${groupId}`, id);
    } catch {}
  };

  if (board.gone) return <p role="alert" className="rounded-3xl bg-surface p-5 text-ink-2">{t.errors.gone}</p>;
  if (!group) return <p className="text-ink-2">{t.loading}</p>;
  return (
    <>
      <h1 className="text-[30px] font-semibold tracking-tight">{group.name}</h1>
      {board.error && <p role="alert" className="text-sm text-negative">{t.errors[board.error]}</p>}
      <GroupBoard group={group} me={group.members.some((x) => x.id === me) ? me : null} onMe={pick} onOp={board.act} loadRate={loadRate} today={todayIso()} />
      <section className="flex flex-col gap-3 rounded-3xl bg-surface p-4 text-sm text-ink-2">
        {t.guest}
        <InviteButton url={window.location.href} name={group.name} className="flex h-11 items-center justify-center gap-2 rounded-full bg-surface-2 text-[15px] font-semibold text-ink" />
      </section>
    </>
  );
}
