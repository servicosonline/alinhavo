"use client";

import { useRef, useState } from "react";
import { ui } from "@/components/ui";

/**
 * Copia pela área de transferência; se o navegador negar (navegador embutido, permissão bloqueada), tenta o
 * jeito antigo, pelo campo selecionado. Falhou também, o texto fica selecionado e a tela diz o que fazer.
 */
export function CopyLink({ link, label = "Link do convite" }: { link: string; label?: string }) {
  const [status, setStatus] = useState<"copied" | "manual" | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(link);
      ok = true;
    } catch {
      input.current?.focus();
      input.current?.select();
      ok = document.execCommand("copy");
    }
    setStatus(ok ? "copied" : "manual");
    if (ok) setTimeout(() => setStatus((s) => (s === "copied" ? null : s)), 2000);
  }

  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input ref={input} readOnly value={link} aria-label={label} className={`${ui.input} mt-0 font-mono text-xs`} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className={ui.buttonGhost} onClick={copy}>
          {status === "copied" ? "Copiado" : "Copiar"}
        </button>
      </div>
      <p className={status === "manual" ? "mt-1.5 text-xs text-tinta-suave" : "sr-only"} role="status">
        {status === "manual" ? "O navegador não deixou copiar. O texto já está selecionado: use Ctrl+C ou, no celular, toque em Copiar." : status === "copied" ? "Copiado." : ""}
      </p>
    </div>
  );
}
