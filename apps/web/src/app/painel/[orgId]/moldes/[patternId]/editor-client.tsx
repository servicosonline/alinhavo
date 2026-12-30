"use client";

import type { LabelInfo, PatternDocument } from "@alinhavo/geometry";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import type { SideProva } from "@/components/editor/prova-side";
import { clearForProva, sameDocument, saveForProva } from "@/lib/prova/handoff";
import { measurementsBySize, type ChartSizeRow, type MeasurementRow } from "@/lib/prova/measurements";
import { PatternEditor, type ChartGrade, type EditorRailItem } from "@/components/editor/pattern-editor";
import { listPatternVersions, loadGradingSource, loadPatternVersion, savePatternVersion, splitPatternBlocks } from "../actions";
import { declineFittingItem, listOpenAdjustments } from "../fitting-actions";
import { useFittingAdjustments } from "@/components/editor/use-fitting-adjustments";
import type { OpenAdjustments } from "@/lib/fitting-adjustments";
import type { VersionSource } from "@/components/editor/versions-panel";
import type { DraftSlot } from "@/lib/editor/draft";
import type { GradingSources } from "@/components/editor/copy-grading";
import { VersionNote } from "@/components/version-note";
import { savedVersionNote } from "@/lib/version-note";
import type { EditorFabric } from "@/lib/editor/shrinkage";

/** Liga o editor ao servidor e acompanha a versão atual (para detectar conflito ao salvar). */
export function EditorClient({
  orgId,
  patternId,
  name,
  initialVersion,
  initialNote,
  initialDocument,
  readOnly,
  chartGrade,
  trail,
  rail,
  approvalHref,
  chartMeasurements,
  fabricComposition,
  fabric = null,
  labelInfo,
  exportLocked = null,
  canSplitBlocks = false,
  splitLocked = null,
  gradingPatterns = [],
  userId,
  otherBlockSizes,
  openAdjustments,
  canAnswer,
}: {
  orgId: string;
  patternId: string;
  name: string;
  initialVersion: number;
  /** A nota da versão atual (`pattern_versions.message`). */
  initialNote: string | null;
  initialDocument: PatternDocument;
  readOnly: boolean;
  chartGrade: ChartGrade | null;
  trail?: React.ReactNode;
  rail?: EditorRailItem[];
  approvalHref?: string;
  /** Tamanhos e medidas da tabela ligada (vazios sem tabela: o corpo estima). */
  chartMeasurements: { sizes: ChartSizeRow[]; rows: MeasurementRow[] };
  /** Composição do tecido do produto ligado ao molde (null sem produto ou sem tecido). */
  fabricComposition: string | null;
  /** Tecido do produto ligado, com o encolhimento cadastrado (null sem produto ou sem tecido). */
  fabric?: EditorFabric | null;
  /** Referência e tecido do produto ligado, para a etiqueta do molde. */
  labelInfo?: LabelInfo;
  /** Exportar fora do plano (aviso no menu). */
  exportLocked?: string | null;
  /** "Separar em dois blocos" (Fase 12.10): só quem edita, num molde ainda sem blocos. */
  canSplitBlocks?: boolean;
  /** O plano não deixa ter mais um molde (o bloco plus): o botão aparece travado, com o motivo. */
  splitLocked?: string | null;
  /** Os outros moldes da organização com versão salva, para copiar a gradação (Fase 12.13). */
  gradingPatterns?: GradingSources["list"];
  /** Quem está logado: o rascunho automático é da pessoa. */
  userId: string;
  /** Tamanhos do outro bloco, quando o molde foi separado (a versão de antes não volta). */
  otherBlockSizes?: string[];
  /** Ajustes da prova em aberto do produto ligado ao molde. */
  openAdjustments: OpenAdjustments;
  /** Quem edita moldes responde "Não vou fazer", também com o molde travado pelo plano. */
  canAnswer: boolean;
}) {
  const [version, setVersion] = useState(initialVersion);
  const [savedDoc, setSavedDoc] = useState(initialDocument);
  const [note, setNote] = useState(initialNote);
  // Prova ao lado: as medidas casam com a grade do molde como está na tela.
  const sideProva = useMemo<SideProva>(
    () => ({
      measurementsFor: (doc) => measurementsBySize(doc.sizes, chartMeasurements.sizes, chartMeasurements.rows).bySize,
      estimatedFor: (doc) => measurementsBySize(doc.sizes, chartMeasurements.sizes, chartMeasurements.rows).estimated,
    }),
    [chartMeasurements],
  );
  const gradingSources = useMemo<GradingSources>(() => ({ list: gradingPatterns, load: (id) => loadGradingSource(orgId, id) }), [gradingPatterns, orgId]);
  const draftSlot = useMemo<DraftSlot>(() => ({ userId, patternId, version }), [userId, patternId, version]);
  const versionList = useCallback(() => listPatternVersions(orgId, patternId), [orgId, patternId]);
  const versions: VersionSource = { current: version, list: versionList, load: (n) => loadPatternVersion(orgId, patternId, n), otherBlockSizes };
  const router = useRouter();
  const adjustments = useFittingAdjustments({
    initial: openAdjustments,
    patternId,
    version,
    load: () => listOpenAdjustments(orgId, patternId),
    decline: canAnswer ? (itemId, reason) => declineFittingItem(orgId, itemId, reason) : undefined,
  });
  return (
    <PatternEditor
      initialDocument={initialDocument}
      title={name}
      subtitle={version === 0 ? "Ainda sem versão salva" : `Versão ${version}`}
      headerNote={<VersionNote version={version} message={note} className="mt-0.5 max-w-3xl" />}
      readOnly={readOnly}
      chartGrade={chartGrade}
      trail={trail}
      rail={rail}
      approvalHref={version === 0 ? undefined : approvalHref}
      sideProva={sideProva}
      fabricComposition={fabricComposition}
      fabric={fabric}
      labelInfo={labelInfo}
      exportLocked={exportLocked}
      splitBlocksLocked={splitLocked}
      gradingSources={gradingSources}
      draftSlot={draftSlot}
      versions={versions}
      onSplitBlocks={
        canSplitBlocks && version > 0
          ? async () => {
              const r = await splitPatternBlocks(orgId, patternId, version);
              if (!r.ok) return r.error;
              // A versão nova (só o regular) entra recarregando a página, com os links dos dois blocos.
              window.location.reload();
              return null;
            }
          : undefined
      }
      onTryOn={
        version === 0
          ? undefined // a Prova do painel parte de uma versão salva
          : (doc) => {
              // O que está na tela, mesmo sem salvar; vale só para esta versão. Sem alteração, vale a salva.
              if (sameDocument(doc, savedDoc)) clearForProva(patternId);
              else saveForProva(doc, patternId, version);
              router.push(`/painel/${orgId}/moldes/${patternId}/prova`);
            }
      }
      adjustments={adjustments}
      onSave={async (doc, message, resolved) => {
        const result = await savePatternVersion(orgId, patternId, version, doc, message, "editor", resolved);
        if (!result.ok && result.itemsChanged) await adjustments.reload();
        if (result.ok) {
          adjustments.resolved(resolved);
          setVersion(result.version);
          setSavedDoc(doc);
          clearForProva(patternId);
          setNote(savedVersionNote(message));
        }
        return result;
      }}
    />
  );
}
