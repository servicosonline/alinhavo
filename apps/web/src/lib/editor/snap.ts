import type { PatternDocument, Point, PointRef } from "@alinhavo/geometry";

/** Ímã do arrasto (Fase 20): o ponto encaixa na altura ou no prumo de outro ponto, com a linha guia. */

export type Guide = { from: Point; to: Point };

/** Com Shift, o arrasto anda só no eixo em que mais andou. */
export function lockAxis(d: Point): Point {
  return Math.abs(d.x) >= Math.abs(d.y) ? { x: d.x, y: 0 } : { x: 0, y: d.y };
}

/** Os pontos em que dá para encaixar: todos, menos os que estão andando. */
export function snapTargets(doc: PatternDocument, moving: readonly PointRef[]): Point[] {
  return doc.pieces.flatMap((piece) =>
    Object.entries(piece.points).flatMap(([id, p]) => (moving.some((m) => m.pieceId === piece.id && m.pointId === id) ? [] : [p])),
  );
}

/**
 * Para onde vai o ponto arrastado a partir de `from`: mm inteiro, ou exatamente
 * a altura (Y) e o prumo (X) do alvo a menos de `reach` mm. Com vários alvos no
 * mesmo alcance vale o mais alinhado e, no empate, o mais perto do ponto.
 * Eixo parado (Shift) não encaixa.
 */
export function snapDrag(from: Point, d: Point, targets: readonly Point[], reach: number): { delta: Point; guides: Guide[] } {
  const at = { x: from.x + d.x, y: from.y + d.y };
  const near = (axis: "x" | "y"): Point | null => {
    if (d[axis] === 0) return null;
    let best: Point | null = null;
    let bestOff = reach;
    let bestDist = Infinity;
    for (const t of targets) {
      const off = Math.abs(t[axis] - at[axis]);
      if (off > reach) continue;
      const dist = Math.hypot(t.x - at.x, t.y - at.y);
      if (off < bestOff - 1e-6 || (off <= bestOff + 1e-6 && dist < bestDist)) {
        best = t;
        bestOff = off;
        bestDist = dist;
      }
    }
    return best;
  };
  const tx = near("x");
  const ty = near("y");
  const to = {
    x: tx ? tx.x : d.x === 0 ? from.x : Math.round(at.x),
    y: ty ? ty.y : d.y === 0 ? from.y : Math.round(at.y),
  };
  return { delta: { x: to.x - from.x, y: to.y - from.y }, guides: [tx, ty].flatMap((t) => (t ? [{ from: t, to }] : [])) };
}
