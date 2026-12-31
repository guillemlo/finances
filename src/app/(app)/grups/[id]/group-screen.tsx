"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useLayoutEffect, useState, useTransition } from "react";

import { actOnGroup, leaveGroup, openGroup, recordShare, rotateInvite, saveGroupSettings, todayRate, type SplitError } from "@/app/actions/split";
import { FormRow, FormRows, FormSheet, rowInput, rowSelect } from "@/components/form-rows";
import { GroupBoard, InviteButton, useGroupBoard, type RecordChoice } from "@/components/group-board";
import { Icon } from "@/components/icon";
import { Switch } from "@/components/switch";
import { useMessages, usePrefs } from "@/i18n/prefs";
import type { GroupView } from "@/lib/split";
import { inviteUrl } from "@/lib/split-invite";
import { currenciesOf, type SplitOp } from "@/lib/split-math";

type Category = { id: string; name: string };

export function GroupScreen({ initial, categories, today }: { initial: GroupView; categories: Category[]; today: string }) {
  const m = useMessages();
  const t = m.grups;
  const id = initial.linkId;
  const load = useCallback(() => openGroup(id), [id]);
  const send = useCallback(
    async (op: SplitOp, record?: RecordChoice) => {
      const result = await actOnGroup(id, op);
      if (!result.ok || op.op !== "save" || !record) return result;
      if ((result.view.recorded[op.expense.id] ?? false) === record.on && (record.on || !result.view.autoAdd)) return result;
      return recordShare({ linkId: id, expenseId: op.expense.id, on: record.on, categoryId: record.categoryId });
    },
    [id],
  );
  const board = useGroupBoard<GroupView, SplitError>(initial, load, send);
  const [settings, setSettings] = useState(false);
  useLayoutEffect(() => () => setSettings(false), []);
  const view = board.view!;
  const status = board.gone ? "gone" : view.status;

  const pickMe = async (memberId: string) => {
    board.setView({ ...view, me: memberId });
    const result = await saveGroupSettings({ linkId: id, memberId, autoAdd: view.autoAdd, categoryId: view.categoryId }).catch(() => null);
    if (result?.ok) board.setView(result.view);
    else board.setError(result?.error ?? "offline");
  };
  const url = view.invite && typeof window !== "undefined" ? inviteUrl(view.invite.host ?? window.location.origin, view.invite.token) : null;

  return (
    <>
      <header className="flex items-center gap-3">
        <Link href="/grups" aria-label={m.common.actions.back} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface">
          <Icon name="chevronLeft" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-2xl font-semibold tracking-tight">{view.group.name}</h1>
        <button type="button" aria-label={t.settings} onClick={() => setSettings(true)} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface">
          <Icon name="sliders" size={18} />
        </button>
      </header>

      {status === "gone" && <p role="alert" className="rounded-3xl bg-surface p-4 text-sm text-ink-2">{t.gone}</p>}
      {status !== "gone" && (view.pending > 0 || status === "offline") && (
        <p role="status" className="rounded-3xl bg-surface p-4 text-sm text-ink-2">
          {[status === "offline" && view.invite?.host && t.offline(new URL(view.invite.host).hostname), view.pending > 0 && t.pending(view.pending)].filter(Boolean).join(" ")}
        </p>
      )}
      {board.error && <p role="alert" className="text-sm text-negative">{t.errors[board.error]}</p>}

      <GroupBoard group={view.group} me={view.me} onMe={pickMe} onOp={board.act} loadRate={todayRate} today={today} records={{ auto: view.autoAdd, recorded: view.recorded, categoryId: view.categoryId, categories }} />

      {settings && (
        <SettingsSheet
          view={view}
          url={url}
          categories={categories}
          onClose={() => setSettings(false)}
          onView={board.setView}
        />
      )}
    </>
  );
}

function SettingsSheet({ view, url, categories, onClose, onView }: { view: GroupView; url: string | null; categories: Category[]; onClose: () => void; onView: (v: GroupView) => void }) {
  const m = useMessages();
  const t = m.grups;
  const prefs = usePrefs();
  const router = useRouter();
  const [name, setName] = useState(view.group.name);
  const [auto, setAuto] = useState(view.autoAdd);
  const [categoryId, setCategoryId] = useState(view.categoryId ?? "");
  const [memberId, setMemberId] = useState(view.me ?? "");
  const [confirm, setConfirm] = useState<"rotate" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      if (name.trim() !== view.group.name) {
        const renamed = await actOnGroup(view.linkId, { op: "rename", name: name.trim() }).catch(() => null);
        if (!renamed?.ok) return setError(renamed ? t.errors[renamed.error] : m.common.errors.generic);
        onView(renamed.view);
      }
      const result = await saveGroupSettings({ linkId: view.linkId, memberId: memberId || null, autoAdd: auto, categoryId: categoryId || null }).catch(() => null);
      if (!result?.ok) return setError(result ? t.errors[result.error] : m.common.errors.generic);
      onView(result.view);
      onClose();
    });
  const rotate = () =>
    startTransition(async () => {
      const result = await rotateInvite(view.linkId).catch(() => null);
      if (!result?.ok) return setError(m.common.errors.generic);
      setConfirm(null);
      onView(result.view);
    });
  const remove = () =>
    startTransition(async () => {
      const result = await leaveGroup(view.linkId).catch(() => null);
      if (!result?.ok) return setError(m.common.errors.generic);
      router.push("/grups");
    });
  const second = "flex h-12 shrink-0 items-center justify-center gap-2 rounded-full text-[15px] font-semibold";

  return (
    <FormSheet title={t.settings} onClose={onClose} onSubmit={save}>
      {url && (
        <>
          <InviteButton url={url} name={view.group.name} className={`${second} bg-nav-active text-nav-active-ink`} />
          <p className="px-1 text-[13px] text-ink-2">{t.inviteHint}</p>
        </>
      )}
      <FormRows>
        <FormRow label={t.name}>
          <input value={name} onChange={(e) => setName(e.target.value)} required pattern=".*\S.*" maxLength={60} className={rowInput} />
        </FormRow>
        <FormRow label={t.iAm}>
          <select value={memberId} onChange={(e) => setMemberId(e.target.value)} className={rowSelect}>
            {!view.me && <option value="">—</option>}
            {view.group.members.map((x) => (
              <option key={x.id} value={x.id}>{x.name}</option>
            ))}
          </select>
        </FormRow>
        <div className="flex min-h-14 items-center gap-3 px-4">
          <span className="flex-1 text-[15px] text-ink-2">{t.auto}</span>
          <Switch on={auto} label={t.auto} onChange={setAuto} />
        </div>
        {auto && (
          <FormRow label={t.category}>
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required className={rowSelect}>
              <option value="">{t.pickCategory}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </FormRow>
        )}
      </FormRows>
      <p className="px-1 text-[13px] text-ink-2">
        {[t.autoHint, auto && currenciesOf(view.group).some((c) => c !== prefs.currency) && t.autoConvert].filter(Boolean).join(" ")}
      </p>
      {error && <p role="alert" className="text-sm text-negative">{error}</p>}
      <button type="submit" disabled={pending} className={`${second} bg-accent text-accent-ink disabled:opacity-50`}>
        {pending ? m.common.actions.saving : m.common.actions.save}
      </button>

      <div className="flex gap-2">
        {view.own && (
          <button type="button" disabled={pending} onClick={() => (confirm === "rotate" ? rotate() : setConfirm("rotate"))} className={`${second} flex-1 ${confirm === "rotate" ? "bg-negative text-ground" : "bg-surface-2"}`}>
            {confirm === "rotate" ? m.common.actions.confirmDelete : t.rotate}
          </button>
        )}
        <button type="button" disabled={pending} onClick={() => (confirm === "remove" ? remove() : setConfirm("remove"))} className={`${second} flex-1 ${confirm === "remove" ? "bg-negative text-ground" : "bg-surface-2 text-negative"}`}>
          {confirm === "remove" ? m.common.actions.confirmDelete : view.own ? t.remove : t.leave}
        </button>
      </div>
      {confirm && (confirm === "rotate" || view.own) && <p className="px-1 text-[13px] text-ink-2">{confirm === "rotate" ? t.rotateHint : t.removeHint}</p>}
    </FormSheet>
  );
}
