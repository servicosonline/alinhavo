import {
  edgeNames,
  moveEdgesAt,
  moveSegment,
  patternOffset,
  type EdgeName,
  type LocalMove,
  type LocalSkipReason,
  type PatternDocument,
  type SeamEdge,
  type ShrinkageRecord,
} from "@alinhavo/geometry";
import { formatCm } from "../units";

/**
 * Ajuste feito na Prova: deslocar segmentos do molde para fora (mm positivo)
 * ou para dentro (negativo). A geometria é a de `moveSegment`; aqui só se
 * aplica a lista e se escreve a descrição da versão nova.
 */
export type ProvaAdjustment = {
  edges: SeamEdge[];
  mm: number;
  /**
   * Só um trecho (Fase 10.5): a borda com lugar aqui (fração do comprimento, chave "parte#segmento") ganha
   * um ponto ali e só ele se move (`moveEdgesAt`); as outras se movem inteiras.
   */
  at?: ReadonlyMap<string, number>;
  /** O lugar para a descrição, com o artigo ("do joelho", "da coxa"). */
  place?: string;
  /**
   * A Prova está com a peça lavada (Fase 13.7): `mm` é o valor nela, e cada borda do molde, que está
   * ampliado, anda o correspondente (`patternOffset`). Ausente = `mm` é do próprio molde.
   */
  washed?: ShrinkageRecord;
};

/** Quanto a borda anda no molde: o valor digitado, ou o convertido quando ele é da peça lavada. */
export function offsetInPattern(doc: PatternDocument, edge: SeamEdge, mm: number, washed?: ShrinkageRecord, at?: number): number {
  const piece = washed && doc.pieces.find((p) => p.id === edge.piece);
  return piece ? patternOffset(piece, edge.segment, mm, washed, at) : mm;
}

export type AppliedAdjustment = {
  doc: PatternDocument;
  /** Descrição da versão, ex.: "Prova: +4 cm em Frente · barra e Costas · barra". */
  message: string;
  applied: SeamEdge[];
  /** Segmentos que não puderam ser movidos (dobra, ou encurtar mais do que a peça mede). */
  skipped: SeamEdge[];
  /** Por que o trecho de cada borda não pôde ser movido (chave "parte#segmento"). */
  reasons: Map<string, LocalSkipReason>;
};

/** O motivo para a tela: "Calça frente · gancho (é o gancho, costurado com o par)". */
export const LOCAL_SKIP_TEXT: Record<LocalSkipReason, string> = {
  dobra: "é a dobra",
  gancho: "é o gancho, costurado com o próprio par",
  acabamento: "tem pesponto, zíper ou pedraria nela ou na borda costurada",
  pence: "tem pence nela ou na borda costurada",
  ponta: "o lugar cai num canto da peça",
  forma: "a peça viraria do avesso",
};

/**
 * Dá para mover só o trecho de todas as bordas com lugar (Fase 10.5)? Ensaio do ajuste: nenhuma recusada e
 * nenhum ponto movido duas vezes (duas bordas que chegam no mesmo canto). Sem isso, a tela nem oferece.
 */
export function localAdjustmentWorks(doc: PatternDocument, edges: readonly SeamEdge[], at: ReadonlyMap<string, number>, mm: number, washed?: ShrinkageRecord): boolean {
  const moves = edges.flatMap((edge) => {
    const t = at.get(`${edge.piece}#${edge.segment}`);
    return t === undefined ? [] : [{ edge, at: t, mm: offsetInPattern(doc, edge, mm, washed, t) }];
  });
  if (moves.length === 0) return false;
  const r = moveEdgesAt(doc, moves);
  if (r.skipped.length > 0) return false;
  const points = new Set(r.applied.map((m) => `${m.edge.piece}:${m.pointId}`));
  return points.size === r.applied.length;
}

export function applyProvaAdjustment(doc: PatternDocument, adj: ProvaAdjustment): AppliedAdjustment {
  let next = doc;
  const applied: SeamEdge[] = [];
  const skipped: SeamEdge[] = [];
  const seen = new Set<string>();
  const local: LocalMove[] = [];
  for (const edge of adj.edges) {
    const key = `${edge.piece}#${edge.segment}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const at = adj.at?.get(key);
    if (at !== undefined) {
      local.push({ edge, at, mm: offsetInPattern(doc, edge, adj.mm, adj.washed, at) });
      continue;
    }
    const moved = moveSegment(next, edge.piece, edge.segment, offsetInPattern(doc, edge, adj.mm, adj.washed));
    if (moved === next) skipped.push(edge);
    else {
      applied.push(edge);
      next = moved;
    }
  }
  // Os trechos por último: dividir renumera os segmentos, e mover a borda inteira não (a numeração do pedido vale).
  const done = moveEdgesAt(next, local);
  next = done.doc;
  applied.push(...done.applied.map((m) => m.edge));
  skipped.push(...done.skipped.map((m) => m.edge));
  const reasons = new Map(done.skipped.map((m) => [`${m.edge.piece}#${m.edge.segment}`, m.reason]));
  const partial = done.applied.length > 0 ? adj.place : undefined;
  return { doc: next, message: describeAdjustment(doc, applied, adj.mm, partial, !!adj.washed), applied, skipped, reasons };
}

/** Nomes deduzidos das bordas, um cálculo por documento. */
const namesCache = new WeakMap<PatternDocument, Record<string, EdgeName[]>>();
function namesOf(doc: PatternDocument): Record<string, EdgeName[]> {
  let names = namesCache.get(doc);
  if (!names) {
    names = edgeNames(doc);
    namesCache.set(doc, names);
  }
  return names;
}

/**
 * Nome da borda para a estilista: "Calça frente · barra". Sem nome deduzido,
 * o número do segmento: "Calça frente · segmento 4".
 */
export function edgeTitle(doc: PatternDocument, e: SeamEdge): string {
  const piece = doc.pieces.find((p) => p.id === e.piece);
  const name = namesOf(doc)[e.piece]?.[e.segment] ?? null;
  return `${piece?.name ?? e.piece} · ${name ?? `segmento ${e.segment + 1}`}`;
}

/** Bordas deitadas em que andar para fora deixa a peça mais comprida, sem outra leitura possível. */
const LENGTH_EDGES = new Set(["barra", "barra da manga", "cintura"]);

/**
 * O que o ajuste é, para o pedido à modelista: a barra (ou a cintura) que anda para fora alonga, e para dentro
 * encurta. Só quando todas as bordas são assim; nas outras, sem nome, em mistura ou num trecho, soltar ou apertar.
 */
export function adjustmentAction(doc: PatternDocument, { edges, mm, at }: { edges: readonly SeamEdge[]; mm: number; at?: unknown }): "soltar" | "apertar" | "alongar" | "encurtar" {
  const length =
    !at && edges.length > 0 && edges.every((e) => LENGTH_EDGES.has((namesOf(doc)[e.piece]?.[e.segment] ?? "").replace(/, trecho \d+ de \d+$/, "")));
  if (length) return mm > 0 ? "alongar" : "encurtar";
  return mm > 0 ? "soltar" : "apertar";
}

/** Descrição em português, com cm e vírgula. Vazia se nada foi aplicado. `place`: só naquele lugar ("do joelho"). `washed`: o valor é o da peça lavada. */
export function describeAdjustment(doc: PatternDocument, edges: SeamEdge[], mm: number, place?: string, washed = false): string {
  if (edges.length === 0) return "";
  const names = edges.map((e) => edgeTitle(doc, e));
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
  return `Prova: ${mm > 0 ? "+" : "−"}${formatCm(Math.abs(mm))} cm em ${list}${place ? `, só na altura ${place}` : ""}${washed ? " (medida da peça lavada)" : ""}`;
}
