"use client";

import { useEffect, useRef, useState } from "react";
import { VIDEO_SECONDS } from "@/lib/prova/video";
import { ui } from "../ui";
import { useVideoType } from "./video-panel";

type Props = {
  record: (type: string, onProgress: (fraction: number) => void, signal: AbortSignal) => Promise<Blob>;
  fileName: (type: string) => string;
  /** Por que não dá para gravar agora; null = dá. */
  blocked: string | null;
};

type State =
  | { kind: "idle" }
  | { kind: "working"; progress: number }
  | { kind: "done"; url: string; type: string; size: number }
  | { kind: "error"; message: string };

/**
 * Vídeo de divulgação: só assistir e baixar. De propósito sem saída para o resto da Prova: a cor dele tem
 * acabamento, então não pode chegar ao kit, à prova virtual nem ao link de aprovação.
 */
export function PromoPanel({ record, fileName, blocked }: Props) {
  const type = useVideoType();
  const [state, setState] = useState<State>({ kind: "idle" });
  const job = useRef<AbortController | null>(null);

  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => {
    if (state.kind !== "done") return;
    return () => URL.revokeObjectURL(state.url);
  }, [state]);

  async function start() {
    if (!type) return;
    const control = new AbortController();
    job.current = control;
    setState({ kind: "working", progress: 0 });
    try {
      const blob = await record(type, (progress) => setState({ kind: "working", progress }), control.signal);
      if (control.signal.aborted) return;
      setState({ kind: "done", url: URL.createObjectURL(blob), type: blob.type || type, size: blob.size });
    } catch (err) {
      setState(control.signal.aborted ? { kind: "idle" } : { kind: "error", message: err instanceof Error ? err.message : "A gravação falhou." });
    }
  }

  const working = state.kind === "working";
  const percent = working ? Math.round(state.progress * 100) : 0;
  return (
    <div className={`${ui.card} space-y-3 p-4`} data-promo-panel>
      <div className="flex items-baseline justify-between">
        <h2 className="text-xs font-medium">Vídeo de divulgação</h2>
        <span className="text-[11px] text-tinta-suave">{VIDEO_SECONDS} s, em alta</span>
      </div>
      <p className="text-[11px] text-tinta-suave">
        Para redes e site, com luz suave, poeira no ar e acabamento de cor. A cor do tecido muda um pouco: não use para aprovar a peça.
        Ele não entra no kit nem no link da cliente.
      </p>
      {!type ? (
        <p className="text-[11px] text-tinta-suave">Este navegador não grava vídeo da tela. Use o Chrome, o Edge ou o Firefox.</p>
      ) : working ? (
        <div className="space-y-2">
          <p className="text-xs" role="status">
            Montando o vídeo… {percent}%
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-tinta/10" aria-hidden>
            <div className="h-full bg-tinta transition-[width]" style={{ width: `${percent}%` }} />
          </div>
          <button type="button" className={`${ui.buttonGhost} w-full`} onClick={() => job.current?.abort()} data-promo-cancel>
            Cancelar
          </button>
        </div>
      ) : (
        <>
          <button type="button" className={`${ui.buttonGhost} w-full`} onClick={start} disabled={blocked !== null} data-promo-record>
            {state.kind === "done" ? "Montar de novo" : "Montar vídeo de divulgação"}
          </button>
          {blocked && <p className="text-[11px] text-tinta-suave">{blocked}</p>}
        </>
      )}
      {state.kind === "done" && (
        <div className="space-y-2">
          <video src={state.url} controls loop playsInline className="aspect-[3/4] w-full rounded border border-tinta/15 bg-papel" data-promo-video />
          <a href={state.url} download={fileName(state.type)} className={`${ui.buttonPrimary} w-full`} data-promo-download>
            Baixar ({(state.size / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB)
          </a>
        </div>
      )}
      {state.kind === "error" && (
        <p className="text-[11px] text-linha" role="alert">
          {state.message}
        </p>
      )}
    </div>
  );
}
