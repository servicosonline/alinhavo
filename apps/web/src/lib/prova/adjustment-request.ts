/**
 * O ajuste da Prova 3D como pedido à modelista (Fase 21.5). O desenho de quem pede nunca é gravado: vão só as
 * bordas que se moveram, o valor e o trecho, na ordem. Quem recebe refaz a sequência a partir da mesma versão do
 * molde, então o servidor (antes de gravar) e o editor ("Aplicar no molde") usam o mesmo `replayAdjustments`.
 */
import { validatePattern, type PatternDocument } from "@alinhavo/geometry";
import type { FittingAdjustment } from "../supabase/database.types";
import { adjustmentAction, applyProvaAdjustment, edgeTitle, type AppliedAdjustment, type ProvaAdjustment } from "./adjustment";

// Os mesmos limites do banco (private.valid_fitting_adjustments e request_pattern_adjustment).
export const REQUEST_ADJUSTMENTS_MAX = 30;
export const REQUEST_NOTE_MAX = 500;
const EDGES_MAX = 60;
const LABEL_MAX = 300;
const MM_MAX = 500;

const key = (e: { piece: string; segment: number }) => `${e.piece}#${e.segment}`;

/** O ajuste visto na tela, pronto para guardar: só as bordas que de fato se moveram, na ordem em que entraram. */
export function recordAdjustment(adj: ProvaAdjustment, result: Pick<AppliedAdjustment, "applied">): FittingAdjustment {
  const edges = result.applied.map(({ piece, segment }) => ({ piece, segment }));
  // As sugestões trazem o lugar também das bordas que a pessoa desmarcou.
  const at = edges.flatMap((e) => {
    const t = adj.at?.get(key(e));
    return t === undefined ? [] : [{ ...e, at: t }];
  });
  return {
    edges,
    mm: adj.mm,
    ...(at.length > 0 ? { at, ...(adj.place ? { place: adj.place } : {}) } : {}),
    ...(adj.washed ? { washed: adj.washed } : {}),
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
function readEdge(v: unknown): { piece: string; segment: number } | null {
  if (!isRecord(v) || typeof v.piece !== "string" || !v.piece || v.piece.length > 120) return null;
  return Number.isInteger(v.segment) && (v.segment as number) >= 0 && (v.segment as number) <= 9999 ? { piece: v.piece, segment: v.segment as number } : null;
}

/** Os ajustes que vieram da tela ou do banco; null se algum não estiver no formato. */
export function readAdjustments(value: unknown): FittingAdjustment[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > REQUEST_ADJUSTMENTS_MAX) return null;
  const out: FittingAdjustment[] = [];
  for (const a of value) {
    if (!isRecord(a) || typeof a.mm !== "number" || !(Math.abs(a.mm) >= 0.1 && Math.abs(a.mm) <= MM_MAX)) return null;
    if (!Array.isArray(a.edges) || a.edges.length < 1 || a.edges.length > EDGES_MAX) return null;
    const edges = a.edges.map(readEdge);
    if (!edges.every((e) => e !== null) || new Set(edges.map(key)).size !== edges.length) return null;
    const own = new Set(edges.map(key));
    const places = a.at === undefined ? [] : a.at;
    if (!Array.isArray(places)) return null;
    const at: NonNullable<FittingAdjustment["at"]> = [];
    for (const p of places) {
      const edge = readEdge(p);
      const t = isRecord(p) ? p.at : null;
      if (!edge || !own.has(key(edge)) || at.some((o) => key(o) === key(edge)) || typeof t !== "number" || !(t >= 0 && t <= 1)) return null;
      at.push({ ...edge, at: t });
    }
    if (a.place !== undefined && (typeof a.place !== "string" || a.place.length < 1 || a.place.length > 40)) return null;
    if (a.washed !== undefined && !isRecord(a.washed)) return null;
    out.push({
      edges,
      mm: a.mm,
      ...(at.length > 0 ? { at } : {}),
      ...(typeof a.place === "string" ? { place: a.place } : {}),
      ...(a.washed ? { washed: a.washed as FittingAdjustment["washed"] } : {}),
    });
  }
  return out;
}

/** "Calça frente · lateral e Calça costas · lateral, só na altura do joelho, medida da peça lavada". */
function adjustmentLabel(doc: PatternDocument, a: FittingAdjustment): string {
  const titles = a.edges.map((e) => edgeTitle(doc, e));
  const tail = `${a.at && a.place ? `, só na altura ${a.place}` : ""}${a.washed ? ", medida da peça lavada" : ""}`;
  for (let shown = titles.length; shown > 0; shown--) {
    const names = titles.slice(0, shown);
    if (shown < titles.length) names.push(`mais ${titles.length - shown}`);
    const label = (names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`) + tail;
    if (label.length <= LABEL_MAX) return label;
  }
  // Nome de parte comprido demais: vale o começo.
  return titles[0]!.slice(0, LABEL_MAX - tail.length) + tail;
}

export type LabeledAdjustment = FittingAdjustment & { label: string; action?: ReturnType<typeof adjustmentAction> };

/**
 * Refaz os ajustes, na ordem, a partir do molde da versão pedida. Inteiro ou nada: null se alguma borda não se
 * mover ou se o molde do fim tiver erro. O encolhimento é sempre o do próprio molde, nunca o que veio no pedido.
 * O texto e a ação de cada ajuste usam os nomes das bordas do momento dele.
 */
export function replayAdjustments(doc: PatternDocument, list: readonly FittingAdjustment[]): { doc: PatternDocument; adjustments: LabeledAdjustment[] } | null {
  let next = doc;
  const adjustments: LabeledAdjustment[] = [];
  for (const a of list) {
    const washed = a.washed ? next.shrinkage : undefined;
    if (a.washed && !washed) return null;
    if (!a.edges.every((e) => next.pieces.find((p) => p.id === e.piece)?.outline[e.segment])) return null;
    const r = applyProvaAdjustment(next, {
      edges: a.edges,
      mm: a.mm,
      at: a.at && new Map(a.at.map((p) => [key(p), p.at])),
      place: a.place,
      washed,
    });
    if (r.skipped.length > 0 || r.applied.length !== a.edges.length) return null;
    adjustments.push({ ...a, ...(washed ? { washed } : {}), label: adjustmentLabel(next, a), action: adjustmentAction(next, a) });
    next = r.doc;
  }
  return adjustments.length > 0 && validatePattern(next).length === 0 ? { doc: next, adjustments } : null;
}

/** O que o "Aplicar no molde" precisa saber de um pedido da Prova 3D. */
export type AdjustmentRequest = { id: string; patternId: string | null; patternVersion: number | null; adjustments: FittingAdjustment[] };

/**
 * O envio pode ser refeito no molde da tela? Só neste molde, na mesma versão (depois dela os segmentos podem ter
 * outro número), sem alteração por salvar e com todos os ajustes dele ainda em aberto: aplicar inteiro refaria o
 * que a modelista recusou.
 */
export function canApplyRequest(
  request: AdjustmentRequest | null,
  openCount: number,
  now: { patternId: string; version: number; dirty: boolean },
): boolean {
  return (
    !!request && !now.dirty && request.patternId === now.patternId && request.patternVersion === now.version && request.adjustments.length === openCount
  );
}

/** O motivo de não dar para pedir pela Prova; null = pode. */
export function requestBlocked({ product, unsaved }: { product: { sealed: boolean } | null; unsaved: boolean }): string | null {
  if (!product) return "Este molde não está ligado a um produto. Ligue-o a um produto para pedir ajustes à modelista.";
  if (product.sealed) return "Piloto lacrada: destrave no produto, na aba Provas, para pedir ajustes.";
  if (unsaved) return "Há alterações do editor por salvar. Salve-as antes de pedir: o pedido cita uma versão salva do molde.";
  return null;
}
