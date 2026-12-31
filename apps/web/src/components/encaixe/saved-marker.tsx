"use client";

import { layoutPlacements, markerConflicts, type MarkerLayout } from "@alinhavo/nesting";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { ui } from "@/components/ui";
import { saveMarker } from "@/app/painel/[orgId]/produtos/[productId]/encaixe/actions";
import { conflictText, layoutInput, type MarkerReference } from "@/lib/encaixe/marker";
import { MarkerEconomics } from "./marker-economics";
import { MarkerEditor } from "./marker-editor";
import { MarkerNumbers } from "./marker-numbers";
import { MarkerView } from "./marker-view";
import { MatchReport } from "./marker-fabric";
import { isClean, useMarkerEdit } from "./use-marker-edit";

/**
 * Risco salvo: ver e, para quem encaixa, mexer à mão. O risco salvo é
 * imutável: o que foi mexido é gravado como um risco novo, com número novo.
 */
export function SavedMarker({
  orgId,
  productId,
  number,
  version,
  blockVersion,
  layout,
  sizes,
  canEdit,
  lockedReason,
  priceCentsPerMeter,
  valuesHidden,
  weightGsm,
  reference,
}: {
  orgId: string;
  productId: string;
  number: number;
  /** Versão do molde em que o risco foi feito. */
  version: number;
  blockVersion: number | null;
  layout: MarkerLayout;
  sizes: readonly string[];
  canEdit: boolean;
  /** Por que este risco não pode mais ser mexido (o molde mudou); null = pode. */
  lockedReason: string | null;
  priceCentsPerMeter: number | null;
  valuesHidden: boolean;
  weightGsm: number | null;
  reference: MarkerReference;
}) {
  const [saved, setSaved] = useState<{ error?: string; ok?: string; number?: number } | null>(null);
  const [saving, startSaving] = useTransition();
  const edit = useMarkerEdit(() => setSaved(null));
  const shown = edit.current?.layout ?? layout;
  // Riscos de antes da Fase 12.16 podem ter peças sobrepostas (defeito do motor, já corrigido): avisa antes do corte.
  const savedConflicts = useMemo(() => markerConflicts(layout), [layout]);

  const save = () => {
    if (!edit.current || !isClean(edit.current)) return;
    const moved = edit.current.layout;
    startSaving(async () => {
      setSaved(await saveMarker(orgId, productId, version, layoutInput(moved), layoutPlacements(moved), blockVersion));
    });
  };

  return (
    <div className="space-y-3" data-saved-marker>
      {edit.current && <MarkerNumbers layout={shown} />}
      <MarkerEconomics orgId={orgId} layout={shown} sizes={sizes} priceCentsPerMeter={priceCentsPerMeter} valuesHidden={valuesHidden} weightGsm={weightGsm} reference={reference} />
      {edit.current ? <MarkerEditor edit={edit} sizes={sizes} disabled={saving} /> : <MarkerView layout={layout} sizes={sizes} conflicts={savedConflicts} />}
      <MatchReport layout={shown} />
      {savedConflicts.length > 0 && (
        <p className={ui.error} role="alert" data-saved-conflicts>
          Não corte com o risco nº {number}:{" "}
          {conflictText(layout, savedConflicts, lockedReason ? "Encaixe de novo." : "Mexa à mão para separar as peças, ou encaixe de novo.")}
        </p>
      )}
      {canEdit &&
        (lockedReason ? (
          <p className={ui.muted} data-edit-locked>
            {lockedReason}
          </p>
        ) : edit.current ? (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={ui.buttonPrimary} onClick={save} disabled={saving || saved?.ok !== undefined || !edit.canUndo || !isClean(edit.current)}>
              {saving ? "Salvando…" : "Salvar como risco novo"}
            </button>
            <span className="text-xs text-tinta-suave">O risco nº {number} continua como está, e os arquivos abaixo são dele.</span>
            {saved?.error && (
              <p className={ui.error} role="alert">
                {saved.error}
              </p>
            )}
            {saved?.ok && (
              <p className={ui.success} role="status">
                {saved.ok}{" "}
                <Link href={`/painel/${orgId}/produtos/${productId}/encaixe?risco=${saved.number}`} className="underline">
                  Abrir
                </Link>
              </p>
            )}
          </div>
        ) : (
          <button type="button" className={ui.buttonGhost} onClick={() => edit.start(layout)} data-edit-marker>
            Mexer à mão
          </button>
        ))}
    </div>
  );
}
