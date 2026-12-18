"use client";

import { FINISH_OPEN_SEAM_MM, finishFraction, finishProgressText, formatDuration, type FinishPhase } from "@/lib/prova/finish";
import { formatCm } from "@/lib/units";
import { ui } from "../ui";

type Props = {
  phase: FinishPhase;
  /** A cena mostra o Acabado (senão, a Prévia ao vivo). */
  shown: boolean;
  /** Sem Prova montada ou com o movimento em andamento. */
  disabled: boolean;
  onStart: () => void;
  onCancel: () => void;
  onShow: (finished: boolean) => void;
};

/**
 * O botão Acabar: calcula a roupa numa malha fina num Worker à parte (a
 * Prévia para enquanto isso) e mostra o resultado parado, para conferir,
 * capturar e gravar o vídeo. Regras em `lib/prova/finish.ts`.
 */
export function FinishPanel({ phase, shown, disabled, onStart, onCancel, onShow }: Props) {
  return (
    <div className="space-y-2 border-t border-tinta/10 pt-3 text-xs" data-finish={phase.kind}>
      <p className="font-medium">Acabamento</p>
      {phase.kind === "idle" && (
        <>
          <button type="button" className={`${ui.buttonAccentSm} w-full`} onClick={onStart} disabled={disabled} data-finish-start>
            Acabar
          </button>
          <p className="text-tinta-suave">
            Calcula a roupa numa malha quatro vezes mais fina: mais dobras e o caimento de cada tecido. Leva alguns minutos; a página continua
            usável.
          </p>
        </>
      )}
      {phase.kind === "running" && (
        <div className="space-y-1" role="status" aria-live="polite">
          <p data-finish-progress>{finishProgressText(phase.time, phase.total, phase.elapsed)}</p>
          <div className="h-1.5 overflow-hidden rounded-full bg-tinta/10">
            <div className="h-full bg-linha transition-[width]" style={{ width: `${Math.round(finishFraction(phase.time, phase.total) * 100)}%` }} />
          </div>
          <button type="button" className={`${ui.buttonGhost} w-full`} onClick={onCancel} data-finish-cancel>
            Cancelar
          </button>
        </div>
      )}
      {phase.kind === "done" && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-1" role="radiogroup" aria-label="Mostrar">
            {[
              { finished: false, name: "Prévia" },
              { finished: true, name: "Acabado" },
            ].map((v) => (
              <button
                key={v.name}
                type="button"
                role="radio"
                aria-checked={shown === v.finished}
                data-finish-view={v.finished ? "acabado" : "previa"}
                className={`rounded-md border px-2 py-1.5 text-sm ${shown === v.finished ? "border-tinta bg-tinta text-papel" : "border-tinta/20 hover:bg-papel-escuro"}`}
                onClick={() => onShow(v.finished)}
              >
                {v.name}
              </button>
            ))}
          </div>
          <p className="text-tinta-suave" data-finish-seconds={phase.seconds.toFixed(0)}>
            Acabado em {formatDuration(phase.seconds)}. As capturas e o vídeo usam o que está na tela.
          </p>
          {phase.seamGap > FINISH_OPEN_SEAM_MM && (
            <p className="text-linha">Uma costura não fechou no Acabamento: vão de {formatCm(phase.seamGap)} cm.</p>
          )}
        </div>
      )}
      {phase.kind === "error" && (
        <div className="space-y-2">
          <p className="text-linha">{phase.message}</p>
          <button type="button" className={`${ui.buttonGhost} w-full`} onClick={onStart} disabled={disabled}>
            Tentar de novo
          </button>
        </div>
      )}
    </div>
  );
}
