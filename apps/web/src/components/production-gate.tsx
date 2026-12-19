"use client";

import { useEffect, useRef, useState } from "react";
import { ui } from "@/components/ui";
import { OVERRIDE_REASON_MAX, OVERRIDE_REASON_MIN } from "@/lib/override-reason";
import type { ProductionGate } from "@/lib/production";

/**
 * O que falta para produzir e, sem a piloto lacrada, o motivo para seguir mesmo assim (Fase 13.4).
 * Vai dentro do formulário da ação: o campo é `reason`. Quem exige o motivo de verdade é o banco.
 */
export function ProductionGateFields({ gate }: { gate: ProductionGate }) {
  if (gate.missing.length === 0) return null;
  return (
    <div className="space-y-2" data-production-gate={gate.needsReason ? "motivo" : "aviso"}>
      <div className={`${ui.error} text-sm`} role="status">
        <p>Para produzir, ainda falta:</p>
        <ul className="list-disc pl-5">
          {gate.missing.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </div>
      {gate.needsReason && (
        <label className="block">
          <span className={ui.label}>Motivo para seguir sem a piloto lacrada</span>
          <textarea
            name="reason"
            required
            minLength={OVERRIDE_REASON_MIN}
            maxLength={OVERRIDE_REASON_MAX}
            rows={2}
            placeholder="Ex.: modelo repetido, a cliente dispensou a piloto"
            className={ui.input}
          />
          <span className="mt-1 block text-xs text-tinta-suave">Fica no histórico do produto, com o seu nome e a data.</span>
        </label>
      )}
    </div>
  );
}

/** A mesma confirmação numa janela, para o quadro: arrastar e "Mover para…" não têm formulário. */
export function ProductionGateDialog({
  name,
  gate,
  onConfirm,
  onCancel,
}: {
  /** Nome do produto. */
  name: string;
  gate: ProductionGate;
  /** Manda para a produção; com erro, a janela continua aberta e mostra o texto. */
  onConfirm: (reason: string) => Promise<{ error?: string }>;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirmar-producao"
      // Esc: não fecha no meio do envio.
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onCancel();
      }}
      className="m-auto w-[min(94vw,30rem)] rounded-2xl border border-tinta/10 bg-white p-6 text-tinta shadow-[0_40px_90px_-30px_rgb(0_0_0/0.7)] backdrop:bg-tinta/50"
      data-production-dialog
    >
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const reason = String(new FormData(e.currentTarget).get("reason") ?? "");
          setPending(true);
          setError(null);
          const r = await onConfirm(reason).catch(() => ({ error: "Não foi possível mudar o status. Tente de novo." }));
          setPending(false);
          if (r.error) setError(r.error);
        }}
      >
        <h2 id="confirmar-producao" className={ui.h2}>
          Mandar {name} para a produção?
        </h2>
        <ProductionGateFields gate={gate} />
        {error && (
          <p className={ui.error} role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={ui.buttonSecondary} onClick={onCancel} disabled={pending}>
            Cancelar
          </button>
          <button type="submit" className={ui.buttonPrimary} disabled={pending} aria-busy={pending}>
            {pending ? "Mandando…" : "Mandar mesmo assim"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
