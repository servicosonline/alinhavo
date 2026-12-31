/**
 * Os ajustes de cada prova no diário (Fase 21.3) e o que falta fazer com eles (Fase 21.4): o que conferir e o
 * que a modelista ainda não respondeu. Puro.
 */
import { fittingItemText, groupFittingItems } from "./fitting-requests";
import type { FittingItemRow, FittingRequestRow } from "./supabase/database.types";

export type DiaryAdjustment = {
  id: string;
  text: string;
  note: string | null;
  status: string;
  open: boolean;
  photo: string | null;
  x: number | null;
  y: number | null;
  /** O ajuste que este repete, pelo "Ainda não": a prova (vazia no pedido da Prova 3D) e o número dele nela. */
  repeats: { fittingId: string | null; number: number } | null;
  /** A versão citada, quando não é a do alto da prova (o "Ainda não" dado fora dela). */
  version: number | null;
};
/** `version` e `washed`: do envio que nasceu com a prova. Sem ele, vazios: a versão de um "Ainda não" é a que resolveu, não a provada. */
export type DiaryRequest = ProvenPattern & { items: DiaryAdjustment[] };
/**
 * Um envio sem prova no corpo (Fase 21.5): o pedido da Prova 3D ou o "Ainda não" dele num produto que ainda não
 * tem prova. Fica no diário como pedido, fora do limite de 3 provas e do lacre.
 */
export type DiaryLooseRequest = DiaryRequest & {
  id: string;
  origin: FittingRequestRow["origin"];
  createdAt: string;
  createdBy: string | null;
  size: string | null;
  note: string | null;
};

/** Um ajuste que ainda espera alguém: a modelista (em aberto) ou a conferência (feito). */
export type PendingAdjustment = Pick<FittingItemRow, "id" | "region" | "side" | "action" | "mm" | "note"> & {
  text: string;
  /** A prova em que foi pedido; vazio no pedido pela Prova 3D. */
  fittingId: string | null;
  /** Em aberto: a versão provada. Feito: a versão que resolveu. */
  version: number | null;
};

/** O que a prova no corpo provou; vazio quando ninguém anotou. */
export type ProvenPattern = { version: number | null; washed: boolean | null };

export type ProofAdjustments = {
  /** Por prova, o que ela mesma guardou (as de antes da migração `prova_guarda_versao`, nada). */
  proven: Record<string, ProvenPattern>;
  byFitting: Record<string, DiaryRequest>;
  /** Os envios sem prova no corpo, do mais antigo ao mais novo. */
  loose: DiaryLooseRequest[];
  toCheck: PendingAdjustment[];
  open: PendingAdjustment[];
  /** A leitura falhou, o que nunca vira "nenhum ajuste". */
  failed: boolean;
};

export const NO_ADJUSTMENTS: ProofAdjustments = { proven: {}, byFitting: {}, loose: [], toCheck: [], open: [], failed: false };

/** Na ordem em que foram pedidos. */
export function pendingAdjustments(
  requests: readonly FittingRequestRow[],
  items: readonly FittingItemRow[],
): Pick<ProofAdjustments, "toCheck" | "open"> {
  const toCheck: PendingAdjustment[] = [];
  const open: PendingAdjustment[] = [];
  for (const r of [...requests].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    for (const i of items.filter((o) => o.request_id === r.id).sort((a, b) => a.position - b.position)) {
      const done = i.status === "feito" && i.check_result === null;
      if (!done && i.status !== "aberto") continue;
      (done ? toCheck : open).push({
        id: i.id,
        region: i.region,
        side: i.side,
        action: i.action,
        mm: i.mm,
        note: i.note,
        text: fittingItemText(i),
        fittingId: r.fitting_id,
        version: done ? i.resolved_version : r.pattern_version,
      });
    }
  }
  return { toCheck, open };
}

export function fittingStatusText(
  i: Pick<FittingItemRow, "status" | "resolved_version" | "check_result" | "decline_reason">,
): string {
  switch (i.status) {
    case "aberto":
      return "Em aberto";
    case "feito": {
      const check = i.check_result === "resolveu" ? "resolveu" : i.check_result === "ainda_nao" ? "ainda não resolveu" : "falta conferir";
      return `Feito na versão ${i.resolved_version}, ${check}`;
    }
    case "nao_feito":
      return `Não vai ser feito: ${i.decline_reason}`;
    case "cancelado":
      return "Cancelado";
    case "encerrado_no_lacre":
      return "Encerrado no lacre";
  }
}

/**
 * "Molde na versão 3 · piloto lavada", do que a prova guardou ou, nas de antes disso, do envio dela. Vazio quando
 * ninguém anotou: a versão de uma prova antiga nunca é deduzida.
 */
export function provenText(proof: ProvenPattern | undefined, request: ProvenPattern | undefined): string {
  const version = proof?.version ?? request?.version ?? null;
  const washed = proof?.washed ?? request?.washed ?? null;
  return [version === null ? null : `Molde na versão ${version}`, washed === null ? null : washed ? "piloto lavada" : "piloto sem lavar"].filter(Boolean).join(" · ");
}

/**
 * Prova → ajustes dela, na ordem em que foram anotados (um "Ainda não" acrescenta um envio à mesma prova), e os
 * envios sem prova à parte.
 */
export function diaryAdjustments(
  requests: readonly FittingRequestRow[],
  items: readonly FittingItemRow[],
): Pick<ProofAdjustments, "byFitting" | "loose"> {
  const grouped = groupFittingItems(requests, items);
  const byRequest = new Map<string, FittingItemRow[]>();
  for (const { request, items: own } of [...grouped.open, ...grouped.toCheck, ...grouped.closed]) {
    byRequest.set(request.id, [...(byRequest.get(request.id) ?? []), ...own]);
  }
  const byFitting: ProofAdjustments["byFitting"] = {};
  const loose: DiaryLooseRequest[] = [];
  const places = new Map<string, { fittingId: string | null; number: number }>();
  for (const r of [...requests].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const own = byRequest.get(r.id);
    if (!own) continue;
    let entry: DiaryRequest;
    if (r.fitting_id) {
      entry = byFitting[r.fitting_id] ??= { version: null, washed: null, items: [] };
      // O envio da própria prova tem o id dela (`register_fitting`).
      if (r.id === r.fitting_id) Object.assign(entry, { version: r.pattern_version, washed: r.pilot_washed });
    } else {
      const request: DiaryLooseRequest = {
        id: r.id,
        origin: r.origin,
        createdAt: r.created_at,
        createdBy: r.created_by,
        size: r.size,
        note: r.note,
        version: r.pattern_version,
        washed: r.pilot_washed,
        items: [],
      };
      loose.push(request);
      entry = request;
    }
    const before = entry.items.length;
    own.sort((a, b) => a.position - b.position).forEach((i, n) => places.set(i.id, { fittingId: r.fitting_id, number: before + n + 1 }));
    entry.items.push(
      ...own.map((i) => ({
          id: i.id,
          text: fittingItemText(i),
          note: i.note,
          status: fittingStatusText(i),
          open: i.status === "aberto",
          photo: i.photo,
          x: i.photo_x,
          y: i.photo_y,
          repeats: (i.previous_item_id && places.get(i.previous_item_id)) || null,
          version: r.pattern_version === entry.version ? null : r.pattern_version,
        })),
    );
  }
  return { byFitting, loose };
}
