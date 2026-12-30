"use client";

import { computeSpreadPlan, type CutOrderInput, type SpreadPlan } from "@alinhavo/export/cut-order-pdf";
import type { TechPackColorway, TechPackMarker } from "@alinhavo/export/tech-pack";
import { useActionState, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { logEvent } from "@/components/log-event";
import { ui } from "@/components/ui";
import { HOMOLOGATION_STATUS_LABEL, HOMOLOGATION_STATUSES } from "@/lib/collection";
import { deleteColorway, saveColorway } from "../actions";

function Feedback({ state }: { state: { error?: string; ok?: string } | undefined }) {
  if (state?.error)
    return (
      <p className={`${ui.error} text-sm`} role="alert">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p className={`${ui.success} text-sm`} role="status">
        {state.ok}
      </p>
    );
  return null;
}

export type ColorwayItem = TechPackColorway & {
  id: string;
};

type Props = {
  orgId: string;
  productId: string;
  canEdit: boolean;
  sealed: boolean;
  sizes: string[];
  colorways: ColorwayItem[];
  productMeta: {
    reference: string | null;
    name: string;
    collection: string | null;
    sealedAt: string | null;
    /** Comprado pronto (private label): isento da piloto. */
    boughtReady: boolean;
    fileBase: string;
  };
  patternMeta: {
    name: string;
    version: number;
    sizes: string[];
  } | null;
  fabricMeta: {
    name: string;
    composition: string | null;
    widthMm: number | null;
    weightGsm: number | null;
    shrinkageWarpPct: number | null;
    shrinkageWeftPct: number | null;
  } | null;
  markerMeta: (TechPackMarker & { usedWidthMm?: number | null }) | null;
  /** Peças por tamanho numa folha do risco (`markers.demand`), para as folhas do enfesto. */
  markerDemand: Record<string, number> | null;
};

const m2 = (mm: number) => (mm / 1000).toFixed(2).replace(".", ",");

/** O plano de enfesto na tela (produto e OP): folhas, metros, peso, sobra e os alertas. */
export function SpreadPlanBox({ plan }: { plan: SpreadPlan }) {
  const over = Object.entries(plan.overcut).map(([s, n]) => `${s} +${n}`);
  return (
    <div className="space-y-1.5 rounded border border-tinta/15 bg-papel/50 p-3 text-xs" data-spread-plan>
      {plan.sheetLengthMm > 0 && (
        <p className="text-tinta">
          <strong>Plano de enfesto:</strong>{" "}
          {plan.plies != null ? (
            <>
              <strong data-spread-plies>{plan.plies} folha{plan.plies === 1 ? "" : "s"}</strong> de
            </>
          ) : (
            "folha na mesa"
          )}{" "}
          <strong>{m2(plan.sheetLengthMm)} m</strong> (risco + 3 cm de pontas) · ~{plan.metersPerGarment.toFixed(2).replace(".", ",")} m/pç ·
          consumo total estimado <strong>{plan.totalMeters.toFixed(1).replace(".", ",")} m</strong>
          {plan.totalKg != null ? ` (~${String(plan.totalKg).replace(".", ",")} kg)` : ""}
          {over.length > 0 && <span className="block text-tinta-suave">Sobra do enfesto (peças a mais): {over.join(", ")}</span>}
        </p>
      )}
      {plan.missingSizes.length > 0 && (
        <p className={`${ui.error} text-xs`} role="alert">
          O risco não tem {plan.missingSizes.join(", ")}: esses tamanhos não saem deste enfesto.
        </p>
      )}
      {plan.relaxationNotice && (
        <p className="font-semibold text-linha" role="status" data-relaxation-notice>
          {plan.relaxationNotice}
        </p>
      )}
      {plan.crossGrainNotice && (
        <p className="font-semibold text-linha" role="status" data-cross-grain-notice>
          {plan.crossGrainNotice}
        </p>
      )}
      {plan.widthMismatchWarning && (
        <p className={`${ui.error} text-xs`} role="alert" data-width-mismatch-warning>
          {plan.widthMismatchWarning}
        </p>
      )}
      {plan.widthSurplusNote && (
        <p className="text-tinta-suave" data-width-surplus-note>
          {plan.widthSurplusNote}
        </p>
      )}
    </div>
  );
}

export function DownloadCutOrderButton({
  orgId,
  input,
  fileName,
}: {
  orgId: string;
  input: Omit<CutOrderInput, "generatedAt">;
  fileName: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={ui.buttonGhost}
        disabled={busy || input.colorways.length === 0}
        data-download-ordem-corte
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const { exportCutOrderPdf } = await import("@alinhavo/export/cut-order-pdf");
            const bytes = await exportCutOrderPdf({
              ...input,
              generatedAt: new Date().toISOString(),
            });
            const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
            const a = document.createElement("a");
            a.href = url;
            a.download = fileName;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 10_000);
            logEvent(orgId, "ordem_corte_baixada");
          } catch {
            setError("Não foi possível gerar o PDF da Ordem de Corte.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Gerando Ordem de Corte…" : "Baixar Ordem de Corte (PDF)"}
      </button>
      {error && <span className="text-xs text-erro">{error}</span>}
    </span>
  );
}

function ColorwayForm({
  orgId,
  productId,
  sizes,
}: {
  orgId: string;
  productId: string;
  sizes: string[];
}) {
  const [state, action, pending] = useActionState(saveColorway.bind(null, orgId, productId), undefined);
  return (
    <ActionForm
      action={action}
      state={state}
      pending={pending}
      className="space-y-3 rounded border border-tinta/15 bg-papel/50 p-3"
      data-form="variante-cor"
    >
      <p className="text-xs font-semibold uppercase tracking-wider text-tinta-suave">Nova variante de cor</p>
      <div className="grid gap-2 sm:grid-cols-4">
        <label className="block sm:col-span-2">
          <span className={ui.label}>Nome da cor</span>
          <input name="name" required maxLength={80} placeholder="Ex.: Azul Marinho" className={ui.input} />
        </label>
        <label className="block">
          <span className={ui.label}>Cor visual (#HEX)</span>
          <input name="colorHex" maxLength={7} defaultValue="#1B2A4A" placeholder="#1B2A4A" className={ui.input} />
        </label>
        <label className="block">
          <span className={ui.label}>Tecido principal (desta cor)</span>
          <input name="mainFabric" maxLength={160} placeholder="Ex.: Nylon Ripstop Marinho" className={ui.input} />
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <label className="block">
          <span className={ui.label}>Forro</span>
          <input name="lining" maxLength={160} placeholder="Ex.: Tela mesh preta" className={ui.input} />
        </label>
        <label className="block">
          <span className={ui.label}>Zíper</span>
          <input name="zipper" maxLength={160} placeholder="Ex.: YKK #5 marinho 60 cm" className={ui.input} />
        </label>
        <label className="block">
          <span className={ui.label}>Viés</span>
          <input name="biasTape" maxLength={160} placeholder="Ex.: Viés elástico marinho" className={ui.input} />
        </label>
        <label className="block">
          <span className={ui.label}>Linha</span>
          <input name="thread" maxLength={160} placeholder="Ex.: Poliéster 120 marinho" className={ui.input} />
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <label className="block">
          <span className={ui.label}>Lab-dip (homologação de cor)</span>
          <select name="labDipStatus" defaultValue="pendente" className={ui.select}>
            {HOMOLOGATION_STATUSES.map((st) => (
              <option key={st} value={st}>
                {HOMOLOGATION_STATUS_LABEL[st]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={ui.label}>Strike-off (prova de estampa)</span>
          <select name="strikeOffStatus" defaultValue="dispensado" className={ui.select}>
            {HOMOLOGATION_STATUSES.map((st) => (
              <option key={st} value={st}>
                {HOMOLOGATION_STATUS_LABEL[st]}
              </option>
            ))}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className={ui.label}>Notas de homologação (lote, Pantone, lavanderia)</span>
          <input
            name="homologationNotes"
            maxLength={1000}
            placeholder="Ex.: Lab-dip #2 aprovado sob luz D65 · Lote tinturaria 442"
            className={ui.input}
          />
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <label className="block sm:col-span-4">
          <span className={ui.label}>Aviso em destaque na Ordem de Corte (opcional)</span>
          <input
            name="careWarnings"
            maxLength={400}
            placeholder="Ex.: Não passar a ferro · Cortar em sentido único · Forrar mesa com papel limpo"
            className={ui.input}
          />
        </label>
      </div>
      <div>
        <span className={ui.label}>Quantidade a cortar por tamanho</span>
        <div className="mt-1 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {sizes.map((s) => (
            <label key={s} className="block">
              <span className="text-xs text-tinta-suave">{s}</span>
              <input
                name={`qty_${s}`}
                type="number"
                min={0}
                max={100000}
                defaultValue={0}
                className={ui.input}
              />
            </label>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Feedback state={state} />
        <SubmitButton variant="ghost" pendingText="Adicionando…">
          Adicionar variante
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

function ColorwayCard({
  cw,
  sizes,
  fabricName,
  canEdit,
  sealed,
  orgId,
  productId,
}: {
  cw: ColorwayItem;
  sizes: string[];
  fabricName: string | null;
  canEdit: boolean;
  sealed: boolean;
  orgId: string;
  productId: string;
}) {
  const varTotal = sizes.reduce((acc, s) => acc + (cw.quantities[s] ?? 0), 0);
  return (
    <div className="flex overflow-hidden rounded border border-tinta/15 bg-papel/60" data-colorway={cw.name}>
      <div
        className="w-3 shrink-0 border-r border-tinta/10"
        style={{ backgroundColor: cw.colorHex || "#8C857B" }}
        aria-hidden
      />
      <div className="flex-1 space-y-2 p-3 text-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="font-semibold text-tinta">{cw.name}</span>
            {cw.colorHex && <span className="ml-2 font-mono text-xs text-tinta-suave">{cw.colorHex}</span>}
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-tinta">{varTotal} pçs</span>
            {canEdit && !sealed && (
              <form action={deleteColorway}>
                <input type="hidden" name="orgId" value={orgId} />
                <input type="hidden" name="productId" value={productId} />
                <input type="hidden" name="colorwayId" value={cw.id} />
                <SubmitButton variant="ghost" pendingText="…">
                  Apagar
                </SubmitButton>
              </form>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <div>
            <dt className="text-tinta-suave">Tecido principal</dt>
            <dd className="font-medium text-tinta">{cw.mainFabric || fabricName || "Conforme ficha"}</dd>
          </div>
          <div>
            <dt className="text-tinta-suave">Forro</dt>
            <dd className="font-medium text-tinta">{cw.lining || "—"}</dd>
          </div>
          <div>
            <dt className="text-tinta-suave">Zíper</dt>
            <dd className="font-medium text-tinta">{cw.zipper || "—"}</dd>
          </div>
          <div>
            <dt className="text-tinta-suave">Viés / Linha</dt>
            <dd className="font-medium text-tinta">{[cw.biasTape, cw.thread].filter(Boolean).join(" · ") || "No tom"}</dd>
          </div>
          <div>
            <dt className="text-tinta-suave">Lab-dip (cor)</dt>
            <dd className="font-medium text-tinta">{HOMOLOGATION_STATUS_LABEL[cw.labDipStatus ?? "pendente"]}</dd>
          </div>
          <div>
            <dt className="text-tinta-suave">Strike-off (estampa)</dt>
            <dd className="font-medium text-tinta">{HOMOLOGATION_STATUS_LABEL[cw.strikeOffStatus ?? "dispensado"]}</dd>
          </div>
        </dl>
        {cw.homologationNotes && (
          <p className="text-xs text-tinta-suave" data-colorway-homologation>
            Homologação: <span className="text-tinta">{cw.homologationNotes}</span>
          </p>
        )}
        <div className="flex flex-wrap gap-1.5 pt-1" data-colorway-grade>
          {sizes.map((s) => (
            <span key={s} className="rounded border border-tinta/15 bg-papel px-2 py-0.5 font-mono text-xs">
              {s}: <strong>{cw.quantities[s] ?? 0}</strong>
            </span>
          ))}
        </div>
        {cw.careWarnings && (
          <p className="rounded border border-erro/40 bg-erro/10 px-2.5 py-1 text-xs font-semibold text-erro" data-colorway-warning>
            Aviso corte/facção: {cw.careWarnings}
          </p>
        )}
      </div>
    </div>
  );
}

export function ColorwaysSection({
  orgId,
  productId,
  canEdit,
  sealed,
  sizes,
  colorways,
  productMeta,
  patternMeta,
  fabricMeta,
  markerMeta,
  markerDemand,
}: Props) {
  const totalPecas = colorways.reduce(
    (sum, cw) => sum + sizes.reduce((acc, s) => acc + (cw.quantities[s] ?? 0), 0),
    0,
  );
  const cutOrderInput: Omit<CutOrderInput, "generatedAt"> = {
    product: {
      reference: productMeta.reference,
      name: productMeta.name,
      collection: productMeta.collection,
      sealedAt: productMeta.sealedAt,
      boughtReady: productMeta.boughtReady,
    },
    pattern: patternMeta,
    fabric: fabricMeta,
    marker: markerMeta,
    markerDemand,
    colorways,
  };
  const spreadPlan = computeSpreadPlan(
    { ...cutOrderInput, generatedAt: "" },
    totalPecas,
  );

  return (
    <section className={`${ui.card} space-y-4`} aria-labelledby="variantes-cor" data-section="variantes-cor">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="variantes-cor" className={ui.h2}>
            Variantes de cor e Ordem de Corte
          </h2>
          <p className="text-xs text-tinta-suave">
            Cada variante registra tecido principal, forro, zíper, viés, linha, avisos em destaque e grade por tamanho.
          </p>
        </div>
        {colorways.length > 0 && (
          <DownloadCutOrderButton
            orgId={orgId}
            input={cutOrderInput}
            fileName={`ordem-corte-${productMeta.fileBase}.pdf`}
          />
        )}
      </div>

      {colorways.length === 0 ? (
        <p className={ui.muted}>Nenhuma variante de cor cadastrada.</p>
      ) : (
        <div className="space-y-3" data-colorways-list>
          <p className="text-xs font-medium text-tinta-suave">
            Total programado: <strong className="text-tinta">{totalPecas} peças</strong> em {colorways.length}{" "}
            {colorways.length === 1 ? "cor" : "cores"}
          </p>
          {spreadPlan && <SpreadPlanBox plan={spreadPlan} />}
          <div className="grid gap-3 md:grid-cols-2">
            {colorways.map((cw) => (
              <ColorwayCard
                key={cw.id}
                cw={cw}
                sizes={sizes}
                fabricName={fabricMeta?.name ?? null}
                canEdit={canEdit}
                sealed={sealed}
                orgId={orgId}
                productId={productId}
              />
            ))}
          </div>
        </div>
      )}

      {canEdit && !sealed && <ColorwayForm orgId={orgId} productId={productId} sizes={sizes} />}
      {canEdit && sealed && (
        <p className="text-xs text-tinta-suave">
          Piloto lacrada: destrave na aba Provas se precisar alterar as variantes de cor ou a grade.
        </p>
      )}
    </section>
  );
}

