"use client";

import { useState, type ReactNode } from "react";

/** Logo rodó sobre fons blanc. Mentre no hi és (o si la marca no en té), es veu `children`: la icona o les inicials. */
export function Logo({ src, size = 40, children }: { src: string | null; size?: number; children: ReactNode }) {
  const [state, setState] = useState<"loading" | "ok" | "failed">("loading");
  if (!src || state === "failed") return children;
  return (
    <span aria-hidden="true" className="relative block shrink-0" style={{ width: size, height: size }}>
      {state === "loading" && children}
      <span className={`absolute inset-0 flex items-center justify-center overflow-hidden rounded-full bg-white ring-1 ring-line ${state === "ok" ? "" : "opacity-0"}`}>
        {/* Imatge petita servida per la mateixa app: no cal l'optimitzador. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          className="size-[68%] object-contain"
          ref={(img) => {
            // Si ja era a la memòria cau, l'event de càrrega pot haver passat abans que React hi arribi.
            if (img?.complete && state === "loading") setState(img.naturalWidth > 0 ? "ok" : "failed");
          }}
          onLoad={() => setState("ok")}
          onError={() => setState("failed")}
        />
      </span>
    </span>
  );
}
