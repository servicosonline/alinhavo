"use client";

import { useActionState, useRef, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { DEFAULT_SERIES } from "@/lib/billing/invoices";
import { reopenInvoice, resolveInvoice } from "./actions";

/** Os dados do cliente num bloco só, com Copiar. Se o navegador negar, o texto fica selecionado. */
export function CustomerData({ text }: { text: string }) {
  const [status, setStatus] = useState<"copied" | "manual" | null>(null);
  const block = useRef<HTMLParagraphElement>(null);
  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      if (block.current) window.getSelection()?.selectAllChildren(block.current);
      ok = document.execCommand("copy");
    }
    setStatus(ok ? "copied" : "manual");
    if (ok) setTimeout(() => setStatus((s) => (s === "copied" ? null : s)), 2000);
  }
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <p ref={block} className="min-w-0 text-sm break-words whitespace-pre-line" data-customer>
        {text}
      </p>
      <div>
        <button type="button" className={ui.buttonGhost} onClick={copy}>
          {status === "copied" ? "Copiado" : "Copiar dados"}
        </button>
        <p className={status === "manual" ? "mt-1.5 text-xs text-tinta-suave" : "sr-only"} role="status">
          {status === "manual" ? "O texto está selecionado: use Ctrl+C." : status === "copied" ? "Copiado." : ""}
        </p>
      </div>
    </div>
  );
}

export function ResolveForm({ invoiceId, today }: { invoiceId: string; today: string }) {
  const [state, action, pending] = useActionState(resolveInvoice.bind(null, invoiceId), undefined);
  const [skip, setSkip] = useState(false);
  return (
    <ActionForm action={action} state={state} pending={pending} className="space-y-3 border-t border-tinta/10 pt-4">
      {skip ? (
        <label className="block">
          <span className={ui.label}>Por que não precisa de nota?</span>
          <input name="motivo" required minLength={3} maxLength={300} placeholder="Ex.: devolvida antes de emitir" className={ui.input} />
        </label>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className={ui.label}>Número da nota</span>
            <input name="numero" required inputMode="numeric" autoComplete="off" className={ui.input} />
          </label>
          <label className="block">
            <span className={ui.label}>Série</span>
            <input name="serie" required inputMode="numeric" autoComplete="off" defaultValue={DEFAULT_SERIES} className={ui.input} />
          </label>
          <label className="block">
            <span className={ui.label}>Emitida em</span>
            <input name="dia" type="date" required max={today} defaultValue={today} className={ui.input} />
          </label>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton name="tipo" value={skip ? "sem-nota" : "nota"} pendingText="Salvando…">
          {skip ? "Tirar da lista sem nota" : "Anotar a nota"}
        </SubmitButton>
        <button type="button" className={`text-sm ${ui.link}`} onClick={() => setSkip(!skip)}>
          {skip ? "Voltar: anotar o número da nota" : "Não precisa de nota"}
        </button>
      </div>
      {state?.error && (
        <p className={ui.error} role="alert">
          {state.error}
        </p>
      )}
    </ActionForm>
  );
}

export function ReopenButton({ invoiceId }: { invoiceId: string }) {
  const [state, action, pending] = useActionState(reopenInvoice.bind(null, invoiceId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending}>
      <button type="submit" disabled={pending} className={ui.buttonGhost}>
        {pending ? "Voltando…" : "Corrigir"}
      </button>
      {state?.error && (
        <p className={`${ui.error} mt-2`} role="alert">
          {state.error}
        </p>
      )}
    </ActionForm>
  );
}
