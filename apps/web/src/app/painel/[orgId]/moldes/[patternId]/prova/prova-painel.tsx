"use client";

import type { PatternDocument } from "@alinhavo/geometry";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import type { ProvaSaveMode } from "@/components/prova/adjust-panel";
import type { ApprovalRequester } from "@/components/prova/approval-request";
import type { CatalogPhotoRequester } from "@/components/prova/catalog-photo-request";
import type { VirtualFittingRequester } from "@/components/prova/virtual-fitting-request";
import { ProvaStudio } from "@/components/prova/prova-studio";
import type { EditorFabric } from "@/lib/editor/shrinkage";
import type { ProvaFabricOption } from "@/lib/prova/fabric-options";
import { storedForProva, unsavedForProva } from "@/lib/prova/handoff";
import { APPROVAL_VIDEO_BUCKET, approvalVideoContentType, approvalVideoPath } from "@/lib/prova/approval-video";
import { videoContentType } from "@/lib/prova/video";
import { VIRTUAL_FITTING_VIDEO_BUCKET, virtualFittingVideoPath } from "@/lib/prova/virtual-fitting";
import { getBrowserClient } from "@/lib/supabase/client";
import type { LookOption } from "@/lib/prova/look";
import { generateCatalogPhoto } from "../../../produtos/catalog-actions";
import { savePatternVersion } from "../../actions";
import { listOpenAdjustments } from "../../fitting-actions";
import { useFittingAdjustments } from "@/components/editor/use-fitting-adjustments";
import { AdjustmentsChecklist } from "@/components/prova/adjustments-checklist";
import { noteWithAdjustments, type OpenAdjustments } from "@/lib/fitting-adjustments";
import type { SavedBody, SavedBodyLibrary } from "@/lib/prova/saved-bodies";
import type { AdjustmentRequester } from "@/components/prova/request-form";
import { requestBlocked } from "@/lib/prova/adjustment-request";
import { attachVirtualFittingVideo, deleteBodyPreset, fabricPhoto, registerVirtualFitting, requestApproval, requestPatternAdjustment, saveBodyPreset } from "./actions";
import { VersionNote } from "@/components/version-note";
import { savedVersionNote } from "@/lib/version-note";
import { clearDraftIfSame } from "@/lib/editor/draft";

const noSubscribe = () => () => {};

/**
 * Prova do molde no painel: as alterações ainda não salvas que vieram do
 * editor nesta aba (se partiram da versão atual) ou a versão salva. Um
 * ajuste na Prova grava a versão seguinte, com origem "prova".
 */
export function ProvaPainel({
  orgId,
  userId,
  patternId,
  version: initialVersion,
  versionNote: initialNote,
  savedDoc: initialDoc,
  measurementsBySize,
  estimatedBySize,
  canEdit,
  canApprove,
  approvalLocked = null,
  lookOptions,
  catalog,
  fittingDiary,
  fabricOptions,
  defaultFabricId,
  productFabric,
  savedBodies,
  openAdjustments,
  requestTo,
}: {
  /** Quem pode pedir o ajuste à modelista (acesso Coleções) e o produto que recebe; null = não pode pedir. */
  requestTo: { product: { sealed: boolean } | null | "falhou" } | null;
  /** Ajustes da prova em aberto do produto ligado ao molde. */
  openAdjustments: OpenAdjustments;
  /** Manequins salvos da organização (lidos pela RLS). */
  savedBodies: SavedBody[];
  /** Tecidos cadastrados (sem as fotos, que vêm ao escolher) e o do produto ligado ao molde. */
  fabricOptions: ProvaFabricOption[];
  defaultFabricId: string | null;
  /** Encolhimento do tecido do produto, para conferir com o do molde (null = produto sem tecido; ausente = sem produto). */
  productFabric?: EditorFabric | null;
  /** Produto ligado ao molde, para a prova virtual no diário (sem produto, sem botão). */
  fittingDiary: { productName: string; blocked: string | null } | null;
  /** Produto ligado ao molde, para as fotos de catálogo (sem produto, sem painel). */
  catalog: { productId: string; productName: string; blocked: string | null; usedThisMonth: number } | null;
  orgId: string;
  /** Quem está logado: dono do rascunho do editor neste navegador. */
  userId: string;
  patternId: string;
  version: number;
  /** A nota da versão atual (`pattern_versions.message`). */
  versionNote: string | null;
  savedDoc: PatternDocument;
  measurementsBySize: Record<string, Record<string, number>>;
  /** Medidas da tabela estendida (estimadas), por tamanho. */
  estimatedBySize: Record<string, string[]>;
  canEdit: boolean;
  /** Pode pedir a aprovação da cliente (acesso próprio: não depende de editar o molde). */
  canApprove: boolean;
  /** Aprovação fora do plano: o aviso no lugar do botão. */
  approvalLocked?: string | null;
  /** Outros moldes da organização para o look (versão atual de cada um). */
  lookOptions: LookOption[];
}) {
  const [saved, setSaved] = useState({ version: initialVersion, doc: initialDoc, note: initialNote });
  const stored = useSyncExternalStore(
    noSubscribe,
    () => storedForProva(patternId),
    () => null,
  );
  // A cópia do editor só vale para a versão de onde partiu, e só se for diferente dela.
  const unsaved = useMemo(() => unsavedForProva(stored, saved.version, saved.doc), [stored, saved.version, saved.doc]);
  const doc = unsaved ?? saved.doc;
  const adjustments = useFittingAdjustments({
    initial: openAdjustments,
    patternId,
    version: saved.version,
    load: () => listOpenAdjustments(orgId, patternId),
  });
  const loadFabricPhoto = useCallback((fabricId: string) => fabricPhoto(orgId, fabricId), [orgId]);

  // Sem `useMemo`: os ajustes marcados mudam a cada clique, e o modo de salvar não remonta a Prova.
  const request: AdjustmentRequester | undefined = requestTo
    ? {
        version: saved.version,
        blocked:
          requestTo.product === "falhou"
            ? "Não deu para conferir o produto deste molde. Recarregue a página para pedir ajustes."
            : requestBlocked({ product: requestTo.product, unsaved: !!unsaved }),
        send: async (input) => {
          const result = await requestPatternAdjustment(orgId, patternId, saved.version, input);
          if (result.ok) await adjustments.reload();
          return result;
        },
      }
    : undefined;
  const saveMode: ProvaSaveMode = canEdit
        ? {
            kind: "save",
            nextVersion: saved.version + 1,
            unsaved: !!unsaved,
            extra: <AdjustmentsChecklist {...adjustments} />,
            request,
            onSave: async (next, text) => {
              const marked = adjustments.items.filter((i) => adjustments.marked.has(i.id));
              const resolved = marked.map((i) => i.id);
              const message = noteWithAdjustments(text, marked);
              const result = await savePatternVersion(orgId, patternId, saved.version, next, message, "prova", resolved);
              if (!result.ok && result.itemsChanged) await adjustments.reload();
              if (result.ok) {
                adjustments.resolved(resolved);
                // O que estava por salvar no editor entrou nesta versão: o rascunho dele não volta.
                clearDraftIfSame({ userId, patternId, version: saved.version }, doc);
                setSaved({ version: result.version, doc: next, note: savedVersionNote(message) });
              }
              return result;
            },
          }
        : request
          ? { kind: "request", request }
          : { kind: "readonly" };

  // A aprovação aponta para uma versão salva: com alterações do editor por salvar, não dá.
  const approval = useMemo<ApprovalRequester | undefined>(
    () =>
      canApprove
        ? {
            blocked: approvalLocked
              ? approvalLocked
              : unsaved
                ? "Salve as alterações do editor (ou ajuste e salve aqui) antes de pedir aprovação." : null,
            request: (settings, captures, days) => requestApproval(orgId, patternId, saved.version, settings, captures, days),
            // O vídeo vai do navegador direto para o Storage (a Server Action tem limite de 1 MB);
            // a RLS do bucket confere quem envia e o caminho, e attach_approval_video liga à aprovação.
            uploadVideo: async (approvalId, video) => {
              const supabase = getBrowserClient();
              if (!supabase) return "o Supabase não está configurado.";
              const path = approvalVideoPath(orgId, approvalId, video.type);
              const up = await supabase.storage
                .from(APPROVAL_VIDEO_BUCKET)
                .upload(path, video, { contentType: approvalVideoContentType(video.type), upsert: false });
              if (up.error) return "não foi possível enviar o arquivo.";
              const { error } = await supabase.rpc("attach_approval_video", { p_approval_id: approvalId, p_path: path });
              return error ? "não foi possível ligar o vídeo à aprovação." : null;
            },
          }
        : undefined,
    [canApprove, approvalLocked, unsaved, orgId, patternId, saved.version],
  );

  const catalogPhoto = useMemo<CatalogPhotoRequester | undefined>(
    () =>
      catalog
        ? {
            productName: catalog.productName,
            productHref: `/painel/${orgId}/produtos/${catalog.productId}#fotos`,
            blocked: catalog.blocked,
            usedThisMonth: catalog.usedThisMonth,
            generate: (capture, options) => generateCatalogPhoto(orgId, catalog.productId, capture.dataUrl, options),
          }
        : undefined,
    [catalog, orgId],
  );

  // O diário guarda a versão do molde: com alterações do editor por salvar, ela não seria a da tela.
  const virtualFitting = useMemo<VirtualFittingRequester | undefined>(
    () =>
      fittingDiary
        ? {
            productName: fittingDiary.productName,
            version: saved.version,
            blocked:
              fittingDiary.blocked ??
              (unsaved ? "Salve as alterações do editor antes de registrar a prova virtual: o diário guarda uma versão salva do molde." : null),
            register: (input) => registerVirtualFitting(orgId, patternId, saved.version, input),
            // Como na aprovação: o vídeo vai do navegador direto para o Storage (limite de 1 MB da
            // Server Action); a RLS do bucket confere quem envia e o caminho, e a ação liga à rodada.
            uploadVideo: async (fittingId, productId, video) => {
              const supabase = getBrowserClient();
              if (!supabase) return "o Supabase não está configurado.";
              const path = virtualFittingVideoPath(orgId, productId, fittingId, video.type);
              const up = await supabase.storage
                .from(VIRTUAL_FITTING_VIDEO_BUCKET)
                .upload(path, video, { contentType: videoContentType(video.type), upsert: false });
              if (up.error) return "não foi possível enviar o arquivo.";
              return attachVirtualFittingVideo(orgId, productId, fittingId, path);
            },
          }
        : undefined,
    [fittingDiary, saved.version, unsaved, orgId, patternId],
  );

  const bodyLibrary = useMemo<SavedBodyLibrary>(
    () => ({
      initial: savedBodies,
      canEdit,
      save: (name, payload) => saveBodyPreset(orgId, name, payload),
      remove: (id) => deleteBodyPreset(orgId, id),
    }),
    [savedBodies, canEdit, orgId],
  );

  return (
    <>
      <p className="text-xs text-tinta-suave" role="status">
        {unsaved ? "Provando as alterações ainda não salvas do editor." : `Provando a versão ${saved.version}.`}
      </p>
      {!unsaved && <VersionNote version={saved.version} message={saved.note} className="max-w-3xl" />}
      <ProvaStudio
        doc={doc}
        measurementsBySize={measurementsBySize}
        estimatedBySize={estimatedBySize}
        saveMode={saveMode}
        approval={approval}
        catalogPhoto={catalogPhoto}
        virtualFitting={virtualFitting}
        lookOptions={lookOptions}
        fabricOptions={fabricOptions}
        defaultFabricId={defaultFabricId}
        productFabric={productFabric}
        loadFabricPhoto={loadFabricPhoto}
        bodyLibrary={bodyLibrary}
        easeKey={`molde:${patternId}`}
      />
    </>
  );
}
