"use client";

import { useState } from "react";
import { adjustmentVersionText, type OpenAdjustment } from "@/lib/fitting-adjustments";
import { fittingItemText, openItemsText } from "@/lib/fitting-requests";
import { canApplyRequest, type AdjustmentRequest } from "@/lib/prova/adjustment-request";
import { PhotoDialog } from "../photo-dialog";
import { ui } from "../ui";
import type { FittingAdjustmentsState } from "./use-fitting-adjustments";

const day = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/** "Pedido por Ana em 12/01 · prova 2 · tamanho M · versão 4". */
function origin(i: OpenAdjustment): string {
  return [
    `Pedido por ${i.requestedBy} em ${day.format(new Date(i.requestedAt))}`,
    i.origin === "prova_3d" ? "Prova 3D" : i.round !== null ? `prova ${i.round}` : null,
    i.size ? `tamanho ${i.size}` : null,
    i.patternVersion !== null ? `versão ${i.patternVersion}` : null,
    i.pilotWashed === null ? null : i.pilotWashed ? "piloto lavada" : "piloto sem lavar",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** A lista "Ajustes da prova" ao lado do desenho: marcar o que a versão resolve ou recusar, com o motivo. */
export function FittingAdjustmentsPanel({ items, failed, patternId, version, marked, toggle, reload, decline, canMark, dirty, onApply }: FittingAdjustmentsState & {
  canMark: boolean;
  /** Há alterações por salvar no editor. */
  dirty: boolean;
  /** "Aplicar no molde": refaz o pedido da Prova 3D como uma edição e marca os ajustes dele. */
  onApply?: (request: AdjustmentRequest, itemIds: string[]) => void;
}) {
  const [declining, setDeclining] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<OpenAdjustment | null>(null);

  if (!failed && items.length === 0 && !error) return null;

  const startDecline = (id: string | null) => {
    setDeclining(id);
    setReason("");
    setError(null);
  };
  const submit = async (id: string) => {
    if (!decline) return;
    setBusy(true);
    setError(null);
    const result = await decline(id, reason);
    setBusy(false);
    if (result.error) setError(result.error);
    else startDecline(null);
  };

  return (
    <section id="ajustes-da-prova" className={`${ui.card} scroll-mt-4 space-y-3 p-4`} aria-label="Ajustes da prova" data-fitting-adjustments>
      <div>
        <h2 className={ui.eyebrow}>Ajustes da prova</h2>
        {items.length > 0 && <p className="mt-1 text-sm font-medium">{openItemsText(items.length)}</p>}
        {items.length > 0 && canMark && <p className="text-xs text-tinta-suave">Marque o que a próxima versão resolve e salve.</p>}
      </div>
      {failed && (
        <p className={`${ui.error} text-xs`} role="alert">
          Não deu para ler os ajustes da prova.{" "}
          <button type="button" className="underline underline-offset-2" onClick={() => void reload()}>
            Tentar de novo
          </button>
        </p>
      )}
      {/* O ajuste recusado por outra pessoa sai da lista: o aviso fica. */}
      {error && (
        <p className={`${ui.error} text-xs`} role="alert">
          {error}
        </p>
      )}
      <ul className="divide-y divide-tinta/10">
        {items.map((i, n) => {
          const text = fittingItemText(i);
          // O pedido da Prova 3D se aplica inteiro: um botão por envio, no primeiro ajuste dele.
          const own = i.request && items[n - 1]?.request?.id !== i.request.id ? items.filter((o) => o.request?.id === i.request!.id).map((o) => o.id) : [];
          const can = (withEdits: boolean) => canApplyRequest(i.request, own.length, { patternId, version, dirty: withEdits });
          const old = adjustmentVersionText(i, patternId, version);
          return (
            <li key={i.id} className="space-y-1.5 py-3 first:pt-0 last:pb-0 text-xs" data-adjustment={i.id}>
              {onApply && own.length > 0 && can(false) && (
                <div className="space-y-1 pb-1.5" data-adjustment-request={i.request!.id}>
                  <button
                    type="button"
                    className={`${ui.buttonPrimary} min-h-11 w-full`}
                    disabled={!can(dirty)}
                    onClick={() => onApply(i.request!, own)}
                    data-adjustment-apply
                  >
                    {own.length === 1 ? "Aplicar no molde" : `Aplicar os ${own.length} ajustes no molde`}
                  </button>
                  <p className="text-tinta-suave">
                    {dirty && own.every((id) => marked.has(id))
                      ? "Marcado como feito: salve a nova versão para responder ao pedido."
                      : dirty
                      ? "Salve ou desfaça as suas alterações para aplicar este pedido com um clique."
                      : "Refaz o que foi visto na Prova 3D. Ctrl+Z desfaz; só vira versão quando você salvar."}
                  </p>
                </div>
              )}
              <p className="text-sm font-medium wrap-anywhere">{text}</p>
              {i.note && <p className="wrap-anywhere">“{i.note}”</p>}
              {i.requestNote && <p className="wrap-anywhere text-tinta-suave">Recado do pedido: {i.requestNote}</p>}
              <p className="text-tinta-suave">{origin(i)}</p>
              {old && (
                <p className={old.stale ? "text-linha" : "text-tinta-suave"} data-adjustment-old={old.stale || undefined}>
                  {old.text}
                </p>
              )}
              {i.photo && (
                <button type="button" className="relative block w-32 overflow-hidden rounded-lg border border-tinta/15" onClick={() => setPhoto(i)}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- endereço assinado do Storage, que vence */}
                  <img src={i.photo.url} alt={`Foto da prova: ${text}`} className="block h-auto w-full" />
                  {i.photo.x !== null && i.photo.y !== null && (
                    <span
                      aria-hidden
                      className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-linha shadow"
                      style={{ left: `${i.photo.x * 100}%`, top: `${i.photo.y * 100}%` }}
                      data-adjustment-point
                    />
                  )}
                </button>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {canMark && (
                  <label className="flex min-h-9 items-center gap-2 text-sm">
                    <input type="checkbox" checked={marked.has(i.id)} onChange={() => toggle(i.id)} aria-label={`Feito nesta versão: ${text}`} data-adjustment-done />
                    Feito nesta versão
                  </label>
                )}
                {decline && declining !== i.id && (
                  <button type="button" className="min-h-9 underline underline-offset-2 hover:text-linha" onClick={() => startDecline(i.id)} data-adjustment-decline>
                    Não vou fazer
                  </button>
                )}
              </div>
              {decline && declining === i.id && (
                <form
                  className="space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submit(i.id);
                  }}
                >
                  <label className="block">
                    <span className="font-medium">Por que não vai fazer?</span>
                    <textarea
                      className={`${ui.input} text-sm`}
                      rows={3}
                      required
                      minLength={3}
                      maxLength={500}
                      autoFocus
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                    <span className="mt-1 block text-tinta-suave">Quem pediu é avisado, e o motivo fica no produto.</span>
                  </label>
                  <div className="flex gap-2">
                    <button type="submit" className={`${ui.buttonPrimary} flex-1 py-1.5`} disabled={busy || reason.trim().length < 3}>
                      {busy ? "Enviando…" : "Não vou fazer"}
                    </button>
                    <button type="button" className={ui.buttonGhost} onClick={() => startDecline(null)} disabled={busy}>
                      Cancelar
                    </button>
                  </div>
                </form>
              )}
            </li>
          );
        })}
      </ul>
      <PhotoDialog
        label="Foto da prova"
        photos={photo?.photo ? [{ src: photo.photo.url, alt: `Foto da prova: ${fittingItemText(photo)}`, caption: fittingItemText(photo), point: photo.photo }] : []}
        index={photo ? 0 : null}
        onIndex={() => {}}
        onClose={() => setPhoto(null)}
      />
    </section>
  );
}
