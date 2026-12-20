"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ui } from "@/components/ui";
import type { ProductionStage } from "@/lib/production";
import { moveOrderStage } from "./actions";

/**
 * "Marcar a OP como pronta?" com as peças que faltam (Fase 13.8). Só confirma: não pede motivo.
 * A lista vem do servidor, conferida na hora, e não da tela aberta.
 */
export function ReadyDialog({
  pieces,
  onConfirm,
  onCancel,
}: {
  pieces: string[];
  /** Marca como pronta; com erro, a janela continua aberta e mostra o texto. */
  onConfirm: () => Promise<{ error?: string }>;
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
      aria-labelledby="confirmar-pronta"
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onCancel();
      }}
      className="m-auto w-[min(94vw,30rem)] space-y-4 rounded-2xl border border-tinta/10 bg-white p-6 text-tinta shadow-[0_40px_90px_-30px_rgb(0_0_0/0.7)] backdrop:bg-tinta/50"
      data-ready-dialog
    >
      <h2 id="confirmar-pronta" className={ui.h2}>
        Marcar a OP como pronta com peça faltando?
      </h2>
      <ul className={`${ui.error} list-disc space-y-1 pl-8 text-sm`}>
        {pieces.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={ui.buttonSecondary} onClick={onCancel} disabled={pending}>
          Voltar
        </button>
        <button
          type="button"
          className={ui.buttonPrimary}
          disabled={pending}
          aria-busy={pending}
          onClick={async () => {
            setPending(true);
            setError(null);
            const r = await onConfirm().catch(() => ({ error: "Não foi possível mudar a etapa. Tente de novo." }));
            setPending(false);
            if (r.error) setError(r.error);
          }}
        >
          {pending ? "Marcando…" : "Marcar como pronta"}
        </button>
      </div>
    </dialog>
  );
}

/** Os botões de etapa na página da OP: seguir, cancelar ou reabrir. */
export function StageButtons({
  orgId,
  orderId,
  buttons,
}: {
  orgId: string;
  orderId: string;
  buttons: { stage: ProductionStage; label: string; primary: boolean }[];
}) {
  const [busy, startTransition] = useTransition();
  const [going, setGoing] = useState<ProductionStage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[] | null>(null);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {buttons.map((b) => (
          <button
            key={b.stage}
            type="button"
            className={b.primary ? ui.buttonPrimary : ui.buttonGhost}
            disabled={busy}
            data-stage-button={b.stage}
            onClick={() => {
              setGoing(b.stage);
              setError(null);
              startTransition(async () => {
                const r = await moveOrderStage(orgId, orderId, b.stage).catch(() => ({ error: "Não foi possível mudar a etapa. Tente de novo.", missing: undefined }));
                if (r.missing) setMissing(r.missing);
                else if (r.error) setError(r.error);
              });
            }}
          >
            {busy && going === b.stage ? "Mudando…" : b.label}
          </button>
        ))}
      </div>
      {error && (
        <p className={`${ui.error} text-sm`} role="alert">
          {error}
        </p>
      )}
      {missing && (
        <ReadyDialog
          pieces={missing}
          onCancel={() => setMissing(null)}
          onConfirm={async () => {
            const r = await moveOrderStage(orgId, orderId, "pronto", true);
            if (!r.error) setMissing(null);
            return r;
          }}
        />
      )}
    </div>
  );
}
