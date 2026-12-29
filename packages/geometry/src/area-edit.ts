import { areaCorners, updateFinish } from "./finishes";
import type { FinishArea, PatternDocument, Piece } from "./pattern";
import { flattenOutline } from "./pattern";
import type { Point } from "./polygon";

/**
 * Mexer com o mouse no retângulo de uma estampa, bordado ou etiqueta: mover, redimensionar pelo canto
 * e girar. Cada função parte do documento do começo do gesto (assim o arredondamento não acumula) e
 * segura o valor no limite do formato: `updateFinish` recusaria o que passa dele, e a arte pularia de
 * volta para onde estava.
 */
export const AREA_SIDE_MIN = 5;
export const AREA_SIDE_MAX = 1000;
const OFFSET_MAX = 2000;
/** Perto de um múltiplo de 45° o giro encaixa nele. */
const ROTATION_SNAP_DEG = 4;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round = (v: number, step = 1) => Math.round(v / step) * step;

export function finishArea(piece: Piece | undefined, finishId: string): FinishArea | null {
  const f = piece?.finishes?.find((x) => x.id === finishId);
  return f && "anchor" in f ? f : null;
}

function areaOf(doc: PatternDocument, pieceId: string, finishId: string) {
  const piece = doc.pieces.find((p) => p.id === pieceId);
  const area = finishArea(piece, finishId);
  return piece && area ? { piece, area } : null;
}

/** O meio da parte, onde a arte encaixa: a dobra em pé (o centro da peça aberta) ou o meio da largura. */
export function pieceCenterX(piece: Piece): number {
  if (piece.fold !== undefined) {
    const a = piece.points[piece.fold === 0 ? piece.start : piece.outline[piece.fold - 1]!.to]!;
    const b = piece.points[piece.outline[piece.fold]!.to]!;
    if (Math.abs(a.x - b.x) < 1) return (a.x + b.x) / 2;
  }
  const xs = flattenOutline(piece).polygon.map((p) => p.x);
  return (Math.min(...xs) + Math.max(...xs)) / 2;
}

const clampOffset = (p: Point): Point => ({ x: clamp(p.x, -OFFSET_MAX, OFFSET_MAX), y: clamp(p.y, -OFFSET_MAX, OFFSET_MAX) });

/** Move em mm inteiros; o centro da arte encaixa no meio da parte quando passa a `snap` mm dele. */
export function moveArea(doc: PatternDocument, pieceId: string, finishId: string, delta: Point, snap = 0): PatternDocument {
  const at = areaOf(doc, pieceId, finishId);
  if (!at) return doc;
  const offset = { x: round(at.area.offset.x + delta.x), y: round(at.area.offset.y + delta.y) };
  const centered = pieceCenterX(at.piece) - at.piece.points[at.area.anchor]!.x;
  if (Math.abs(at.area.offset.x + delta.x - centered) <= snap) offset.x = centered;
  return updateFinish(doc, pieceId, finishId, { offset: clampOffset(offset) });
}

/**
 * Puxa um canto (0 a 3, na ordem de `areaCorners`): a proporção fica e o canto oposto não sai do lugar,
 * também com a arte girada. A largura anda em mm inteiros.
 */
export function resizeArea(doc: PatternDocument, pieceId: string, finishId: string, corner: 0 | 1 | 2 | 3, delta: Point): PatternDocument {
  const at = areaOf(doc, pieceId, finishId);
  if (!at) return doc;
  const { area, piece } = at;
  const { corners } = areaCorners(piece, area);
  const fixed = corners[(corner + 2) % 4]!;
  const diagonal = { x: corners[corner].x - fixed.x, y: corners[corner].y - fixed.y };
  const pulled = 1 + (delta.x * diagonal.x + delta.y * diagonal.y) / (diagonal.x ** 2 + diagonal.y ** 2);
  const smallest = AREA_SIDE_MIN / Math.min(area.width, area.height);
  const largest = AREA_SIDE_MAX / Math.max(area.width, area.height);
  const k = clamp(round(area.width * pulled) / area.width, smallest, largest);
  const anchor = piece.points[area.anchor]!;
  const offset = { x: fixed.x + (diagonal.x * k) / 2 - anchor.x, y: fixed.y + (diagonal.y * k) / 2 - anchor.y };
  return updateFinish(doc, pieceId, finishId, {
    width: clamp(area.width * k, AREA_SIDE_MIN, AREA_SIDE_MAX),
    height: clamp(area.height * k, AREA_SIDE_MIN, AREA_SIDE_MAX),
    offset: clampOffset(offset),
  });
}

/** Gira em volta do centro o quanto o mouse andou de `from` até `to`, em graus inteiros (entre −180 e 180). */
export function rotateArea(doc: PatternDocument, pieceId: string, finishId: string, from: Point, to: Point): PatternDocument {
  const at = areaOf(doc, pieceId, finishId);
  if (!at) return doc;
  const { center } = areaCorners(at.piece, at.area);
  const angle = (p: Point) => (Math.atan2(p.y - center.y, p.x - center.x) * 180) / Math.PI;
  const free = at.area.rotation + angle(to) - angle(from);
  const near = round(free, 45);
  const turned = Math.abs(free - near) <= ROTATION_SNAP_DEG ? near : round(free);
  const rotation = turned - 360 * Math.ceil((turned - 180) / 360);
  return updateFinish(doc, pieceId, finishId, { rotation });
}
