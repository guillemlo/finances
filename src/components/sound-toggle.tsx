"use client";

import { useSyncExternalStore } from "react";

import { useMessages } from "@/i18n/prefs";
import { playSaved, prepareSound, setSoundEnabled, soundEnabled } from "@/lib/sound";

import { Switch } from "./switch";

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function SoundToggle() {
  const label = useMessages().ajustos.sound;
  const on = useSyncExternalStore(subscribe, soundEnabled, () => true);
  return (
    <Switch
      on={on}
      label={label}
      onChange={(next) => {
        setSoundEnabled(next);
        listeners.forEach((fn) => fn());
        if (next) {
          prepareSound();
          setTimeout(playSaved, 60);
        }
      }}
    />
  );
}
