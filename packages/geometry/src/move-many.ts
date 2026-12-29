import { cubicLength } from "./bezier";
import { movePoint, removePoint, segmentStart, translatePiece } from "./edit";
import type { PointRef } from "./grading";
import type { PatternDocument, Piece } from "./pattern";
import { flattenOutline, segmentLengths } from "./pattern";
import { distance, signedArea, type Point } from "./polygon";

/**
 * Mão rápida do editor (Fase 20): mexer em vários pontos ou partes de uma vez,
 * andar uma distância e acertar o comprimento de uma curva. Puras, como `edit.ts`.
 */

const round = (v: number) => Math.round(v * 10) / 10;
const has = (doc: PatternDocument, r: PointRef) => !!doc.pieces.find((p) => p.id === r.pieceId)?.points[r.pointId];

/**
 * Move vários pontos pelo mesmo deslocamento; as alças das curvas andam com o
 * ponto delas (como em `movePoint`). Com todos os pontos de uma parte, é a
 * parte inteira que anda, e o fio vai junto.
 */
export function movePoints(doc: PatternDocument, refs: readonly PointRef[], d: Point): PatternDocument {
  if (!Number.isFinite(d.x) || !Number.isFinite(d.y)) return doc;
  let next = doc;
  for (const piece of doc.pieces) {
    const ids = [...new Set(refs.filter((r) => r.pieceId === piece.id && piece.points[r.pointId]).map((r) => r.pointId))];
    if (ids.length === 0) continue;
    if (ids.length === Object.keys(piece.points).length) {
      next = translatePiece(next, piece.id, d);
      continue;
    }
    for (const id of ids) {
      const p = piece.points[id]!;
      next = movePoint(next, piece.id, id, { x: p.x + d.x, y: p.y + d.y });
    }
  }
  return next;
}

/** Move várias partes inteiras pelo mesmo deslocamento. */
export function movePieces(doc: PatternDocument, pieceIds: readonly string[], d: Point): PatternDocument {
  return [...new Set(pieceIds)].reduce((acc, id) => translatePiece(acc, id, d), doc);
}

/** Apaga vários pontos; o que deixaria a parte com menos de 3 fica. */
export function removePoints(doc: PatternDocument, refs: readonly PointRef[]): PatternDocument {
  return refs.reduce((acc, r) => removePoint(acc, r.pieceId, r.pointId), doc);
}

/** Alinha os pontos com o primeiro da lista: na mesma altura (`horizontal`) ou no mesmo prumo (`vertical`). */
export function alignPoints(doc: PatternDocument, refs: readonly PointRef[], line: "horizontal" | "vertical"): PatternDocument {
  const valid = refs.filter((r) => has(doc, r));
  const first = valid[0];
  if (!first) return doc;
  const at = doc.pieces.find((p) => p.id === first.pieceId)!.points[first.pointId]!;
  return valid.reduce((acc, r) => {
    const p = acc.pieces.find((x) => x.id === r.pieceId)!.points[r.pointId]!;
    return movePoint(acc, r.pieceId, r.pointId, line === "horizontal" ? { x: p.x, y: at.y } : { x: at.x, y: p.y });
  }, doc);
}

/**
 * Para onde é "para fora" num ponto do contorno (vetor de tamanho 1): o meio
 * entre as normais das duas bordas, pela direção com que cada uma chega nele.
 * Null quando não há um lado claro.
 */
export function outwardAt(piece: Piece, pointId: string): Point | null {
  const n = piece.outline.length;
  const inIdx = piece.outline.findIndex((s) => s.to === pointId);
  const at = piece.points[pointId];
  if (inIdx < 0 || !at) return null;
  const orient = Math.sign(signedArea(flattenOutline(piece).polygon));
  if (orient === 0) return null;
  const before = piece.outline[inIdx]!;
  const after = piece.outline[(inIdx + 1) % n]!;
  /** O primeiro candidato que não cai em cima do ponto (alça recolhida cai na seguinte). */
  const pick = (list: Point[]) => list.find((q) => distance(q, at) > 0.05);
  const from = pick(before.kind === "cubic" ? [before.c2, before.c1, piece.points[segmentStart(piece, inIdx)]!] : [piece.points[segmentStart(piece, inIdx)]!]);
  const to = pick(after.kind === "cubic" ? [after.c1, after.c2, piece.points[after.to]!] : [piece.points[after.to]!]);
  if (!from || !to) return null;
  // Mesma convenção de `moveSegment`: normal (dy, −dx) × sentido do contorno.
  const normal = (a: Point, b: Point) => {
    const l = distance(a, b);
    return { x: ((b.y - a.y) / l) * orient, y: (-(b.x - a.x) / l) * orient };
  };
  const u = normal(from, at);
  const v = normal(at, to);
  const sum = { x: u.x + v.x, y: u.y + v.y };
  const len = Math.hypot(sum.x, sum.y);
  return len < 1e-3 ? null : { x: sum.x / len, y: sum.y / len };
}

/**
 * Como a curva chega ao comprimento pedido: `pontas` = as duas pontas ficam e
 * a curva abre ou fecha; `formato` = o desenho da curva fica e o ponto final anda.
 */
export type CurveLengthMode = "pontas" | "formato";

/** Até quanto a barriga da curva pode crescer de uma vez, para não virar laço. */
const MAX_BELLY = 3;

/** Comprimento exato de um segmento curvo. Devolve o documento e, quando recusa, o motivo. */
export function setCurveLength(
  doc: PatternDocument,
  pieceId: string,
  index: number,
  lengthMm: number,
  mode: CurveLengthMode,
): { doc: PatternDocument; error: string | null } {
  const piece = doc.pieces.find((p) => p.id === pieceId);
  const seg = piece?.outline[index];
  if (!piece || !seg || seg.kind !== "cubic") return { doc, error: "Escolha um segmento curvo." };
  if (!Number.isFinite(lengthMm) || lengthMm < 1 || lengthMm > 10_000) return { doc, error: "O comprimento vai de 0,1 cm a 1.000 cm." };
  const a = piece.points[segmentStart(piece, index)]!;
  const b = piece.points[seg.to]!;
  const now = segmentLengths(piece)[index]!;
  if (Math.abs(now - lengthMm) < 0.05) return { doc, error: null };

  const put = (d: PatternDocument, c1: Point, c2: Point): PatternDocument => ({
    ...d,
    pieces: d.pieces.map((p) =>
      p.id !== pieceId
        ? p
        : { ...p, outline: p.outline.map((s, i) => (i === index ? { ...seg, c1: { x: round(c1.x), y: round(c1.y) }, c2: { x: round(c2.x), y: round(c2.y) } } : s)) },
    ),
  });

  if (mode === "formato") {
    const k = lengthMm / now;
    const grow = (p: Point): Point => ({ x: a.x + (p.x - a.x) * k, y: a.y + (p.y - a.y) * k });
    // `movePoint` leva junto a alça da borda seguinte; as desta curva entram já no tamanho novo.
    return { doc: put(movePoint(doc, pieceId, seg.to, grow(b)), grow(seg.c1), grow(seg.c2)), error: null };
  }

  const chord = distance(a, b);
  if (lengthMm < chord - 0.05) return { doc, error: "Mais curto que a reta entre as duas pontas. Use a opção de mover o ponto final." };
  if (chord < 1e-6) return { doc, error: "As duas pontas estão no mesmo lugar." };
  const u = { x: (b.x - a.x) / chord, y: (b.y - a.y) / chord };
  /** A alça com a altura sobre a reta das pontas multiplicada por k (o comprimento só cresce com k). */
  const belly = (c: Point, k: number): Point => {
    const along = (c.x - a.x) * u.x + (c.y - a.y) * u.y;
    const up = -(c.x - a.x) * u.y + (c.y - a.y) * u.x;
    return { x: a.x + along * u.x - up * k * u.y, y: a.y + along * u.y + up * k * u.x };
  };
  const at = (k: number) => cubicLength({ p0: a, c1: belly(seg.c1, k), c2: belly(seg.c2, k), p3: b });
  if (at(MAX_BELLY) < lengthMm) {
    return { doc, error: "A curva é rasa demais para chegar nesse comprimento sem mexer nas pontas. Puxe uma alça antes ou use a opção de mover o ponto final." };
  }
  if (at(0) > lengthMm + 0.05) return { doc, error: "As alças passam das pontas da curva. Recolha uma alça antes." };
  let lo = 0;
  let hi = MAX_BELLY;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid) < lengthMm) lo = mid;
    else hi = mid;
  }
  return { doc: put(doc, belly(seg.c1, hi), belly(seg.c2, hi)), error: null };
}
