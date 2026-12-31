"use client";

import { useRef, useState } from "react";
import type { AdjustmentRequestInput, AdjustmentRequestResult } from "@/lib/prova/adjustment-request-send";
import { REQUEST_ADJUSTMENTS_MAX, REQUEST_NOTE_MAX } from "@/lib/prova/adjustment-request";
import type { FittingAdjustment } from "@/lib/supabase/database.types";
import { ui } from "../ui";

/** O que a página do painel oferece à Prova para pedir o ajuste à modelista (Fase 21.5). */
export type AdjustmentRequester = {
  /** Versão salva do molde de onde os ajustes partem. */
  version: number;
  /** Motivo para não pedir (sem produto, piloto lacrada, alterações por salvar); null = pode. */
  blocked: string | null;
  send: (input: AdjustmentRequestInput) => Promise<AdjustmentRequestResult>;
};

type Props = {
  requester: AdjustmentRequester;
  adjustments: FittingAdjustment[];
  size: string;
  /** Segunda opção, ao lado de "Salvar como versão": o recado só abre com o toque. */
  secondary?: boolean;
  disabled?: boolean;
  /** Enviando, ou sem saber se chegou: a Prova não deixa mudar os ajustes. */
  onLock: (locked: boolean) => void;
  onSent: (count: number) => void;
};

/** "Pedir à modelista": manda os ajustes em prova como pedido, sem gravar versão. */
export function RequestForm({ requester, adjustments, size, secondary = false, disabled = false, onLock, onSent }: Props) {
  const [open, setOpen] = useState(!secondary);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** O pedido que ficou sem resposta: só dá para mandar o mesmo de novo, com o mesmo id. */
  const [unsure, setUnsure] = useState<AdjustmentRequestInput | null>(null);
  /** O id de cada conteúdo: mudou o pedido, é outro envio (o banco devolve o antigo quando o id se repete). */
  const last = useRef<{ content: string; id: string } | null>(null);
  const stop = requester.blocked ?? (adjustments.length > REQUEST_ADJUSTMENTS_MAX ? `Cada pedido leva até ${REQUEST_ADJUSTMENTS_MAX} ajustes. Desfaça e peça em partes.` : null);

  const send = async () => {
    const content = JSON.stringify([adjustments, size, note.trim(), requester.version]);
    if (last.current?.content !== content) last.current = { content, id: crypto.randomUUID() };
    const input = unsure ?? { id: last.current.id, adjustments, size, note };
    setBusy(true);
    setError(null);
    onLock(true);
    const result = await requester.send(input).catch(() => null);
    setBusy(false);
    if (!result) {
      setUnsure(input);
      setError("Sem resposta do servidor. Toque de novo: o pedido não vai duas vezes.");
      return;
    }
    setUnsure(null);
    onLock(false);
    if (result.ok) onSent(result.count);
    else setError(result.error);
  };

  if (!open) {
    return (
      <button type="button" className={`${ui.buttonGhost} min-h-11 w-full`} onClick={() => setOpen(true)} disabled={disabled} data-adjust-request-open>
        Pedir à modelista
      </button>
    );
  }
  return (
    <div className="space-y-2" data-adjust-request>
      {stop ? (
        <p className="text-linha" data-adjust-request-blocked>
          {stop}
        </p>
      ) : (
        <>
          <label className="block">
            <span className="font-medium">Recado para a modelista (opcional)</span>
            <textarea
              className={`${ui.input} text-sm`}
              rows={2}
              maxLength={REQUEST_NOTE_MAX}
              value={unsure ? unsure.note : note}
              onChange={(e) => setNote(e.target.value)}
              disabled={busy || !!unsure}
            />
          </label>
          <p className="text-tinta-suave">
            {adjustments.length === 1 ? "Vai 1 ajuste" : `Vão ${adjustments.length} ajustes`}, para a versão {requester.version} do molde, no tamanho {unsure?.size ?? size}. O
            molde só muda quando a modelista salvar. O pedido entra no diário e não conta no limite de 3 provas.
          </p>
        </>
      )}
      {error && (
        <p className={`${ui.error} text-xs`} role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className={`${secondary ? ui.buttonGhost : ui.buttonPrimary} min-h-11 w-full`}
        onClick={() => void send()}
        disabled={disabled || busy || !!stop}
        aria-busy={busy}
        data-adjust-request-send
      >
        {busy ? "Enviando…" : unsure ? "Mandar de novo" : "Pedir à modelista"}
      </button>
    </div>
  );
}
