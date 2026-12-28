"use client";

import { useOptimistic, useTransition } from "react";

import { setEveningReminder } from "@/app/actions/profile";
import { Switch } from "@/components/switch";
import { useMessages } from "@/i18n/prefs";

export function ReminderToggle({ enabled }: { enabled: boolean }) {
  const t = useMessages().ajustos.notifications.evening;
  const [on, setOn] = useOptimistic(enabled);
  const [, startTransition] = useTransition();
  return (
    <section className="flex items-center gap-3 rounded-3xl bg-surface p-4">
      <span className="flex flex-1 flex-col">
        <span className="text-[15px] font-semibold">{t.title}</span>
        <span className="text-[13px] text-ink-2">{t.hint}</span>
      </span>
      <Switch
        on={on}
        label={t.title}
        onChange={(next) =>
          startTransition(async () => {
            setOn(next);
            await setEveningReminder(next);
          })
        }
      />
    </section>
  );
}
