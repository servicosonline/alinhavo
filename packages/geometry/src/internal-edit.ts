import { interiorSide } from "./finishes";
import {
  HOLE_DIAMETER_MAX,
  HOLE_DIAMETER_MIN,
  INTERNAL_LABEL_MAX,
  INTERNAL_OFFSET_MAX,
  type AnchoredPoint,
  type Hole,
  type InternalLine,
} from "./internal";
import type { PatternDocument, Piece } from "./pattern";
import type { Point } from "./polygon";

/**
 * Edição das linhas internas e dos furos (Fase 12.5). Puras, como `edit.ts`:
 * devolvem documento novo e nunca alteram o original. Tudo no tamanho base.
 */

/** Diâmetro de um furo novo, em mm (marca de broca comum; a pessoa troca). */
export const HOLE_DIAMETER_DEFAULT = 4;

const round = (v: number) => Math.round(v * 10) / 10 + 0;

function withPiece(doc: PatternDocument, pieceId: string, fn: (p: Piece) => Piece | null): PatternDocument {
  let changed = false;
  const pieces = doc.pieces.map((p) => {
    if (p.id !== pieceId) return p;
    const next = fn(p);
    if (!next || next === p) return p;
    changed = true;
    return next;
  });
  return changed ? { ...doc, pieces } : doc;
}

function nextId(used: Iterable<string>, prefix: string): string {
  const set = new Set(used);
  let n = 1;
  while (set.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

/**
 * Prende uma posição (mm, coordenadas do molde) ao ponto mais perto da parte.
 * null se a parte não tem pontos ou se o deslocamento passa do limite.
 */
export function anchorAt(piece: Piece, at: Point): AnchoredPoint | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const [id, p] of Object.entries(piece.points)) {
    const d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  if (!best) return null;
  const base = piece.points[best]!;
  const offset = { x: round(at.x - base.x), y: round(at.y - base.y) };
  if (Math.abs(offset.x) > INTERNAL_OFFSET_MAX || Math.abs(offset.y) > INTERNAL_OFFSET_MAX) return null;
  return { anchor: best, offset };
}

export type NewInternalLine = { from: AnchoredPoint; to: AnchoredPoint; c1?: Point; c2?: Point; label?: string };

/** Acrescenta uma linha interna (reta, ou curva com as duas alças). Linha de comprimento zero é recusada. */
export function addInternalLine(doc: PatternDocument, pieceId: string, line: NewInternalLine): { doc: PatternDocument; lineId: string | null } {
  let created: string | null = null;
  const next = withPiece(doc, pieceId, (p) => {
    const a = p.points[line.from.anchor];
    const b = p.points[line.to.anchor];
    if (!a || !b) return null;
    const len = Math.hypot(b.x + line.to.offset.x - a.x - line.from.offset.x, b.y + line.to.offset.y - a.y - line.from.offset.y);
    if (len < 0.5) return null;
    const id = nextId((p.lines ?? []).map((l) => l.id), "L");
    const out: InternalLine = { id, from: line.from, to: line.to };
    if (line.c1 && line.c2) {
      out.c1 = line.c1;
      out.c2 = line.c2;
    }
    const label = line.label?.trim().slice(0, INTERNAL_LABEL_MAX);
    if (label) out.label = label;
    created = id;
    return { ...p, lines: [...(p.lines ?? []), out] };
  });
  return { doc: next, lineId: created };
}

/** Troca o rótulo da linha (vazio tira). */
export function setInternalLineLabel(doc: PatternDocument, pieceId: string, lineId: string, label: string): PatternDocument {
  return withPiece(doc, pieceId, (p) => {
    if (!p.lines?.some((l) => l.id === lineId)) return null;
    const text = label.trim().slice(0, INTERNAL_LABEL_MAX);
    return {
      ...p,
      lines: p.lines.map((l) => {
        if (l.id !== lineId) return l;
        const { label: _old, ...rest } = l;
        return text ? { ...rest, label: text } : rest;
      }),
    };
  });
}

export function removeInternalLine(doc: PatternDocument, pieceId: string, lineId: string): PatternDocument {
  return withPiece(doc, pieceId, (p) => {
    if (!p.lines?.some((l) => l.id === lineId)) return null;
    const lines = p.lines.filter((l) => l.id !== lineId);
    const next: Piece = { ...p, lines };
    if (!lines.length) delete next.lines;
    return next;
  });
}

const clampDiameter = (d: number) => Math.round(Math.min(HOLE_DIAMETER_MAX, Math.max(HOLE_DIAMETER_MIN, d)) * 10) / 10;

/** Acrescenta um furo preso ao ponto. */
export function addHole(doc: PatternDocument, pieceId: string, at: AnchoredPoint, diameter = HOLE_DIAMETER_DEFAULT): { doc: PatternDocument; holeId: string | null } {
  let created: string | null = null;
  const next = withPiece(doc, pieceId, (p) => {
    if (!(at.anchor in p.points) || !Number.isFinite(diameter)) return null;
    const id = nextId((p.holes ?? []).map((h) => h.id), "F");
    const hole: Hole = { id, anchor: at.anchor, offset: at.offset, diameter: clampDiameter(diameter) };
    created = id;
    return { ...p, holes: [...(p.holes ?? []), hole] };
  });
  return { doc: next, holeId: created };
}

export function setHoleDiameter(doc: PatternDocument, pieceId: string, holeId: string, diameter: number): PatternDocument {
  if (!Number.isFinite(diameter)) return doc;
  return withPiece(doc, pieceId, (p) => {
    const h = p.holes?.find((x) => x.id === holeId);
    if (!h || h.diameter === clampDiameter(diameter)) return null;
    return { ...p, holes: p.holes!.map((x) => (x.id === holeId ? { ...x, diameter: clampDiameter(diameter) } : x)) };
  });
}

export function removeHole(doc: PatternDocument, pieceId: string, holeId: string): PatternDocument {
  return withPiece(doc, pieceId, (p) => {
    if (!p.holes?.some((h) => h.id === holeId)) return null;
    const holes = p.holes.filter((h) => h.id !== holeId);
    const next: Piece = { ...p, holes };
    if (!holes.length) delete next.holes;
    return next;
  });
}

// ---------------------------------------------------------------------------
// Paralela
// ---------------------------------------------------------------------------

/** Até onde vai a paralela, em mm. */
export const PARALLEL_MAX = 500;

/**
 * Linha interna paralela a um segmento, `distance` mm para dentro da parte
 * (negativo vai para fora). As pontas ficam presas às pontas do segmento,
 * então a paralela segue a gradação delas. Na curva, as alças andam pela
 * normal da ponta de onde saem (aproximação de Tiller-Hanson: boa para as
 * curvas suaves de molde; em curva fechada a distância varia um pouco no meio).
 */
export function addParallelLine(doc: PatternDocument, pieceId: string, segment: number, distance: number, label?: string): { doc: PatternDocument; lineId: string | null } {
  const piece = doc.pieces.find((p) => p.id === pieceId);
  const seg = piece?.outline[segment];
  if (!piece || !seg || !Number.isFinite(distance) || distance === 0 || Math.abs(distance) > PARALLEL_MAX) return { doc, lineId: null };
  const fromId = segment === 0 ? piece.start : piece.outline[segment - 1]!.to;
  const A = piece.points[fromId]!;
  const B = piece.points[seg.to]!;
  const side = interiorSide(piece);
  const normal = (d: Point): Point => {
    const len = Math.hypot(d.x, d.y) || 1;
    return { x: (-d.y / len) * side * distance, y: (d.x / len) * side * distance };
  };
  const dirA = seg.kind === "cubic" ? { x: seg.c1.x - A.x, y: seg.c1.y - A.y } : { x: B.x - A.x, y: B.y - A.y };
  const dirB = seg.kind === "cubic" ? { x: B.x - seg.c2.x, y: B.y - seg.c2.y } : { x: B.x - A.x, y: B.y - A.y };
  const nA = normal(Math.hypot(dirA.x, dirA.y) > 1e-9 ? dirA : { x: B.x - A.x, y: B.y - A.y });
  const nB = normal(Math.hypot(dirB.x, dirB.y) > 1e-9 ? dirB : { x: B.x - A.x, y: B.y - A.y });
  const line: NewInternalLine = {
    from: { anchor: fromId, offset: { x: round(nA.x), y: round(nA.y) } },
    to: { anchor: seg.to, offset: { x: round(nB.x), y: round(nB.y) } },
  };
  if (seg.kind === "cubic") {
    // Alça = alça do contorno (relativa à ponta) mais a diferença das normais (zero nas pontas).
    line.c1 = { x: round(seg.c1.x - A.x), y: round(seg.c1.y - A.y) };
    line.c2 = { x: round(seg.c2.x - B.x), y: round(seg.c2.y - B.y) };
  }
  if (label) line.label = label;
  return addInternalLine(doc, pieceId, line);
}
