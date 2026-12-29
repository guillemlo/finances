"use client";

import { useRef, useState } from "react";

import { backupSaved } from "@/app/actions/backup";
import { Icon } from "@/components/icon";
import { useMessages, usePrefs } from "@/i18n/prefs";
import { LOCALE_TAGS } from "@/i18n/config";
import type { BackupSummary } from "@/lib/backup";
import { todayIso } from "@/lib/format";
import { saveFile } from "@/lib/save-file";

type Status = { type: "idle" } | { type: "busy" } | { type: "ready"; file: File; summary: BackupSummary } | { type: "done" } | { type: "error"; error: "invalid" | "tooBig" | "failed" };

const DOWNLOADS = { copia: "/api/copia", moviments: "/api/copia?full=moviments", operacions: "/api/copia?full=operacions" };
type DownloadKey = keyof typeof DOWNLOADS;
type Download = { key: DownloadKey; state: "busy" | "failed" } | { key: DownloadKey; state: "tap"; file: File } | null;

async function getFile(key: DownloadKey): Promise<File> {
  const res = await fetch(DOWNLOADS[key], { cache: "no-store" });
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1];
  if (!res.ok || !name) throw new Error("download");
  const blob = await res.blob();
  return new File([blob], name, { type: blob.type });
}

async function send(file: File, restore: boolean): Promise<{ summary?: BackupSummary; error?: string }> {
  const res = await fetch(`/api/copia${restore ? "?restaura=1" : ""}`, { method: "POST", headers: { "Content-Type": "application/gzip" }, body: file });
  return res.json();
}

export function BackupPanel({ last }: { last: string | null }) {
  const t = useMessages().copia;
  const { locale } = usePrefs();
  const [status, setStatus] = useState<Status>({ type: "idle" });
  const [downloaded, setDownloaded] = useState<string | null>(null);
  const [download, setDownload] = useState<Download>(null);
  const input = useRef<HTMLInputElement>(null);
  const date = (iso: string) => new Date(iso).toLocaleDateString(LOCALE_TAGS[locale], { day: "numeric", month: "long", year: "numeric" });
  const lastDate = downloaded ?? last;

  const save = async (key: DownloadKey) => {
    const ready = download?.key === key && download.state === "tap" ? download.file : null;
    if (!ready) setDownload({ key, state: "busy" });
    try {
      const file = ready ?? (await getFile(key));
      const result = await saveFile(file);
      setDownload(result === "tap" ? { key, state: "tap", file } : null);
      if (result !== "saved" || key !== "copia") return;
      setDownloaded(todayIso());
      await backupSaved().catch(() => {});
    } catch {
      setDownload({ key, state: "failed" });
    }
  };
  const label = (key: DownloadKey, text: string) => (download?.key !== key || download.state === "failed" ? text : download.state === "busy" ? t.busy : t.saveFile);

  const run = async (file: File, restore: boolean) => {
    setStatus({ type: "busy" });
    const r = await send(file, restore).catch(() => ({ error: "failed" }) as { summary?: BackupSummary; error?: string });
    if (!r.summary) return setStatus({ type: "error", error: r.error === "invalid" || r.error === "tooBig" ? r.error : "failed" });
    if (!restore) return setStatus({ type: "ready", file, summary: r.summary });
    setStatus({ type: "done" });
    // Tot ha canviat, també l'idioma i la divisa: es torna a carregar l'app sencera.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    setTimeout(() => window.location.assign("/"), 1500);
  };

  const soft = "flex h-12 items-center justify-center gap-2 rounded-full bg-surface-2 text-[15px] font-semibold";

  return (
    <>
      <section className="flex flex-col gap-3 rounded-3xl bg-surface p-4">
        <span className="flex flex-col gap-1">
          <h2 className="text-[17px] font-semibold">{t.download}</h2>
          <span className="text-sm text-ink-2">{t.intro}</span>
        </span>
        <button
          type="button"
          disabled={download?.state === "busy"}
          onClick={() => void save("copia")}
          className="flex h-14 items-center justify-center gap-2 rounded-full bg-accent font-semibold text-accent-ink disabled:opacity-60"
        >
          <Icon name="archive" size={18} />
          {label("copia", t.downloadButton)}
        </button>
        <span role="status" className="text-center text-sm font-medium text-negative empty:hidden">{download?.state === "failed" && t.errors.download}</span>
        <span className="text-center text-[13px] text-ink-2">{lastDate ? t.last(date(lastDate)) : t.never}</span>
        <p className="text-[13px] text-ink-2">{t.privacy}</p>
      </section>

      <section className="flex flex-col gap-3 rounded-3xl bg-surface p-4">
        <span className="flex flex-col gap-1">
          <h2 className="text-[17px] font-semibold">{t.sheets}</h2>
          <span className="text-sm text-ink-2">{t.sheetsHint}</span>
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={download?.state === "busy"} onClick={() => void save("moviments")} className={`${soft} disabled:opacity-60`}>{label("moviments", t.movements)}</button>
          <button type="button" disabled={download?.state === "busy"} onClick={() => void save("operacions")} className={`${soft} disabled:opacity-60`}>{label("operacions", t.trades)}</button>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-3xl bg-surface p-4">
        <span className="flex flex-col gap-1">
          <h2 className="text-[17px] font-semibold">{t.restore}</h2>
          <span className="text-sm text-ink-2">{t.restoreHint}</span>
        </span>
        <input
          ref={input}
          type="file"
          accept=".gz,.json,application/gzip,application/json"
          aria-label={t.choose}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void run(file, false);
          }}
        />
        {status.type === "ready" ? (
          <div role="alert" className="flex flex-col gap-3 rounded-2xl bg-surface-2 p-4 text-sm">
            <span className="text-[15px] font-semibold">{t.from(date(status.summary.createdAt))}</span>
            <span>
              {t.contents(status.summary)}
              {status.summary.from && status.summary.to && <><br />{t.range(date(status.summary.from), date(status.summary.to))}</>}
            </span>
            <span className="font-medium text-negative">{t.warning}</span>
            <div className="flex gap-2">
              <button type="button" onClick={() => setStatus({ type: "idle" })} className="h-12 flex-1 rounded-full bg-surface font-semibold">{t.cancel}</button>
              <button type="button" onClick={() => void run(status.file, true)} className="h-12 flex-1 rounded-full bg-negative px-3 font-semibold text-surface">{t.replace}</button>
            </div>
          </div>
        ) : (
          <button type="button" disabled={status.type === "busy" || status.type === "done"} onClick={() => input.current?.click()} className={`${soft} disabled:opacity-60`}>
            {status.type === "busy" ? t.busy : t.choose}
          </button>
        )}
        <span aria-live="polite" className="text-sm font-medium empty:hidden">
          {status.type === "done" && t.done}
          {status.type === "error" && <span className="text-negative">{t.errors[status.error]}</span>}
        </span>
      </section>
    </>
  );
}
