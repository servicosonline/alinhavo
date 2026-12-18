"use client";

import { useSyncExternalStore, type ReactNode } from "react";

const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => e.key?.startsWith("alinhavo:aberto:") && fn();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Grupo recolhível que lembra se a pessoa o deixou aberto (`alinhavo:aberto:<chave>` no navegador).
 * Começa fechado no servidor e na primeira visita; quem abre fica com ele aberto.
 */
export function RememberedDetails({
  storageKey,
  summary,
  hint,
  children,
}: {
  storageKey: string;
  summary: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  const key = `alinhavo:aberto:${storageKey}`;
  const open = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key) === "1",
    () => false,
  );
  return (
    <details
      open={open}
      onToggle={(e) => {
        const now = e.currentTarget.open;
        if (now === open) return;
        if (now) localStorage.setItem(key, "1");
        else localStorage.removeItem(key);
        listeners.forEach((l) => l());
      }}
      className="group space-y-4"
      data-remembered-details={storageKey}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg py-2 text-sm font-medium text-tinta hover:text-tinta-suave focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
        <svg
          viewBox="0 0 16 16"
          className="size-3.5 transition-transform group-open:rotate-90 motion-reduce:transition-none"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <path d="M6 3.5 10.5 8 6 12.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>{summary}</span>
        {hint && <span className="text-xs font-normal text-tinta-suave">{hint}</span>}
      </summary>
      <div className="space-y-4">{children}</div>
    </details>
  );
}
