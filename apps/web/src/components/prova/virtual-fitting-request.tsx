"use client";

import Link from "next/link";
import { useState } from "react";
import type { VirtualFittingInput, VirtualFittingResult } from "@/app/painel/[orgId]/moldes/[patternId]/prova/actions";
import { FITTING_CRITERIA, type FittingCriterionKey } from "@/lib/fittings";
import type { Capture } from "@/lib/prova/captures";
import { VIDEO_MAX_BYTES } from "@/lib/prova/video";
import { VIRTUAL_FITTING_MAX_PHOTOS, virtualSetupText, type VirtualFittingSetup } from "@/lib/prova/virtual-fitting";
import { ui } from "../ui";

/** O que a página do painel oferece à Prova para registrar a rodada no diário do produto. */
export type VirtualFittingRequester = {
  /** Produto ligado ao molde (o diário é dele). */
  productName: string;
  /** Versão do molde que está na tela. */
  version: number;
  /** Motivo para não registrar (sem permissão, alterações do editor por salvar…); null = pode. */
  blocked: string | null;
  register: (input: VirtualFittingInput) => Promise<VirtualFittingResult>;
  /**
   * Envia o vídeo 360° da rodada já registrada (do navegador direto para o Storage) e o liga a ela.
   * Devolve null quando deu certo, ou o motivo. Sem ela, a rodada vai só com as capturas.
   */
  uploadVideo?: (fittingId: string, productId: string, video: Blob) => Promise<string | null>;
};

type Props = {
  requester: VirtualFittingRequester;
  captures: Capture[];
  size: string;
  setup: VirtualFittingSetup;
  /** Nota de folga sugerida pela leitura da Prova (em pé, com a roupa assentada); "" sem leitura. */
  easeNote: string;
  /** Bloqueio da própria Prova (ajuste em prova por salvar). */
  blocked: string | null;
  /** O vídeo 360° gravado na Prova (vai junto, se a pessoa quiser). */
  video?: Blob | null;
};

/**
 * "Registrar como prova virtual": a rodada vai para o diário do produto com as
 * capturas, a configuração e as notas dos 6 critérios. Não conta no limite de
 * 3 provas físicas e não serve para lacrar a piloto.
 */
export function VirtualFittingRequest({ requester, captures, size, setup, easeNote, blocked, video = null }: Props) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Partial<Record<FittingCriterionKey, string>>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<false | "rodada" | "video">(false);
  const [withVideo, setWithVideo] = useState(true);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoSent, setVideoSent] = useState(false);
  const canSendVideo = !!video && !!requester.uploadVideo;
  const tooBig = !!video && video.size > VIDEO_MAX_BYTES;
  const [result, setResult] = useState<VirtualFittingResult | null>(null);
  // As capturas já registradas: o mesmo conjunto não vira outra rodada (capturar ou tirar uma libera de novo).
  const [registeredFrom, setRegisteredFrom] = useState<Capture[] | null>(null);
  // A folga lida quando o formulário abriu (a leitura da Prova muda enquanto a roupa assenta).
  const [easeAtOpen, setEaseAtOpen] = useState("");
  const stop = blocked ?? requester.blocked;
  // A folga vem preenchida pela leitura da Prova até a pessoa escrever a dela.
  const value = (key: FittingCriterionKey) => notes[key] ?? (key === "ease" ? easeAtOpen : "");
  const images = captures.slice(0, VIRTUAL_FITTING_MAX_PHOTOS);
  const done = registeredFrom !== null && registeredFrom === captures;

  const submit = async () => {
    if (images.length === 0) return;
    setBusy("rodada");
    setResult(null);
    setVideoError(null);
    setVideoSent(false);
    const all = Object.fromEntries(FITTING_CRITERIA.map((c) => [c.key, value(c.key)])) as Record<FittingCriterionKey, string>;
    const r = await requester.register({ size, setup, notes: all, note, captures: images });
    // A rodada já vale com as capturas; o vídeo vai depois, direto do navegador para o Storage.
    // Se ele falhar, o formulário fecha do mesmo jeito: abrir de novo criaria outra rodada.
    if (r.ok && video && requester.uploadVideo && withVideo && !tooBig) {
      setBusy("video");
      const err = await requester.uploadVideo(r.fittingId, r.productId, video);
      setVideoError(err);
      setVideoSent(!err);
    }
    setBusy(false);
    setResult(r);
    if (r.ok) {
      setNotes({});
      setNote("");
      setOpen(false);
      setRegisteredFrom(captures);
    }
  };

  return (
    <div className="space-y-2 border-t border-tinta/10 pt-3" data-virtual-fitting>
      <p className={ui.eyebrow}>Diário de provas</p>
      {stop ? (
        <p className="text-xs text-tinta-suave" data-virtual-fitting-blocked>
          {stop}
        </p>
      ) : done && result?.ok ? null : !open ? (
        <>
          <button
            type="button"
            className={`${ui.buttonGhost} w-full`}
            onClick={() => {
              setOpen(true);
              setResult(null);
              setEaseAtOpen(easeNote);
            }}
            disabled={images.length === 0}
            data-virtual-fitting-open
          >
            Registrar como prova virtual
          </button>
          <p className="text-[11px] text-tinta-suave">
            {images.length === 0
              ? "Capture pelo menos uma imagem para registrar a rodada no diário de "
              : "A rodada entra no diário de "}
            <strong>{requester.productName}</strong>, marcada como virtual. Não conta no limite de 3 provas e não serve para lacrar a piloto.
          </p>
        </>
      ) : (
        <div className="space-y-2" data-virtual-fitting-form>
          <p className="text-[11px] text-tinta-suave">{virtualSetupText(setup, size, requester.version)}</p>
          <p className="text-[11px] text-tinta-suave">
            {images.length === 1 ? "1 captura vai junto." : `${images.length} capturas vão juntas.`}
          </p>
          {FITTING_CRITERIA.map((c) => (
            <label key={c.key} className="block text-xs">
              <span className={ui.label}>{c.label}</span>
              <input
                value={value(c.key)}
                onChange={(e) => setNotes((n) => ({ ...n, [c.key]: e.target.value }))}
                maxLength={300}
                placeholder={c.hint}
                className={ui.input}
                data-virtual-fitting-note={c.key}
              />
            </label>
          ))}
          <label className="block text-xs">
            <span className={ui.label}>Observação geral</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} className={ui.input} />
          </label>
          {canSendVideo && (
            <label className="flex items-center gap-2 text-[11px]" data-virtual-fitting-video>
              <input type="checkbox" checked={withVideo && !tooBig} disabled={tooBig || busy !== false} onChange={(e) => setWithVideo(e.target.checked)} />
              {tooBig ? "O vídeo passa de 10 MB e não vai junto." : "Levar o vídeo 360° junto"}
            </label>
          )}
          <div className="flex gap-2">
            <button type="button" className={`${ui.buttonPrimary} flex-1`} onClick={submit} disabled={busy !== false} data-virtual-fitting-submit>
              {busy === "rodada" ? "Registrando…" : busy === "video" ? "Enviando o vídeo…" : "Registrar no diário"}
            </button>
            <button type="button" className={ui.buttonGhost} onClick={() => setOpen(false)} disabled={busy !== false}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      {result && !result.ok && (
        <p className={`${ui.error} text-xs`} role="alert">
          {result.error}
        </p>
      )}
      {result?.ok && (
        <p className={`${ui.success} text-xs`} role="status" data-virtual-fitting-done={result.number}>
          {videoError
            ? `Prova virtual ${result.number} registrada com as capturas, sem o vídeo: ${videoError} `
            : `Prova virtual ${result.number} registrada com estas capturas${videoSent ? " e o vídeo 360°" : ""}. `}
          <Link href={result.productHref} className={ui.link}>
            Ver no diário
          </Link>
        </p>
      )}
    </div>
  );
}
