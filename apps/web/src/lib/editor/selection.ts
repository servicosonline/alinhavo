import { finishArea, type PatternDocument, type Point, type PointRef } from "@alinhavo/geometry";

/** O que está escolhido no editor. `points` e `pieces`: mais de um item (Fase 20). */
export type Selection =
  /** `finishId`: a estampa, o bordado ou a etiqueta escolhida na parte. */
  | { kind: "piece"; pieceId: string; finishId?: string }
  | { kind: "point"; pieceId: string; pointId: string }
  | { kind: "segment"; pieceId: string; index: number }
  | { kind: "points"; refs: PointRef[] }
  | { kind: "pieces"; ids: string[] }
  | null;

const samePoint = (a: PointRef, b: PointRef) => a.pieceId === b.pieceId && a.pointId === b.pointId;

/** Os pontos escolhidos, um ou vários. */
export function selectedPoints(sel: Selection): PointRef[] {
  if (sel?.kind === "points") return sel.refs;
  return sel?.kind === "point" ? [{ pieceId: sel.pieceId, pointId: sel.pointId }] : [];
}

/** As partes escolhidas inteiras, uma ou várias. */
export function selectedPieces(sel: Selection): string[] {
  if (sel?.kind === "pieces") return sel.ids;
  return sel?.kind === "piece" && !sel.finishId ? [sel.pieceId] : [];
}

/** Um item só vira a escolha simples, com o painel completo dele. */
export function pointsSelection(refs: readonly PointRef[]): Selection {
  const unique = refs.filter((r, i) => refs.findIndex((q) => samePoint(q, r)) === i).map(({ pieceId, pointId }) => ({ pieceId, pointId }));
  if (unique.length === 0) return null;
  return unique.length === 1 ? { kind: "point", ...unique[0]! } : { kind: "points", refs: unique };
}

export function piecesSelection(ids: readonly string[]): Selection {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return null;
  return unique.length === 1 ? { kind: "piece", pieceId: unique[0]! } : { kind: "pieces", ids: unique };
}

/**
 * Clique com Shift (ou na ferramenta Vários): põe ou tira o item. Com pontos
 * escolhidos, o clique que erra o ponto e cai na parte não desfaz a escolha.
 */
export function toggleSelection(sel: Selection, hit: { kind: "point"; pieceId: string; pointId: string } | { kind: "piece"; pieceId: string }): Selection {
  if (hit.kind === "point") {
    const now = selectedPoints(sel);
    return pointsSelection(now.some((r) => samePoint(r, hit)) ? now.filter((r) => !samePoint(r, hit)) : [...now, hit]);
  }
  if (selectedPoints(sel).length > 0) return sel;
  const now = selectedPieces(sel);
  return piecesSelection(now.includes(hit.pieceId) ? now.filter((id) => id !== hit.pieceId) : [...now, hit.pieceId]);
}

/** Os pontos dentro do retângulo arrastado entram na escolha. */
export function selectInBox(doc: PatternDocument, sel: Selection, a: Point, b: Point): Selection {
  const inside = (p: Point) => p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
  const found = doc.pieces.flatMap((piece) => Object.entries(piece.points).flatMap(([pointId, p]) => (inside(p) ? [{ pieceId: piece.id, pointId }] : [])));
  return found.length === 0 ? sel : pointsSelection([...selectedPoints(sel), ...found]);
}

/** A escolha sem o que deixou de existir (desfazer, apagar). */
export function liveSelection(doc: PatternDocument, sel: Selection): Selection {
  if (sel?.kind === "points") {
    const refs = sel.refs.filter((r) => doc.pieces.find((p) => p.id === r.pieceId)?.points[r.pointId]);
    return refs.length === sel.refs.length ? sel : pointsSelection(refs);
  }
  if (sel?.kind === "pieces") {
    const ids = sel.ids.filter((id) => doc.pieces.some((p) => p.id === id));
    return ids.length === sel.ids.length ? sel : piecesSelection(ids);
  }
  if (!sel) return null;
  const piece = doc.pieces.find((p) => p.id === sel.pieceId);
  if (!piece) return null;
  const gone =
    (sel.kind === "point" && !piece.points[sel.pointId]) ||
    (sel.kind === "segment" && sel.index >= piece.outline.length) ||
    (sel.kind === "piece" && !!sel.finishId && !finishArea(piece, sel.finishId));
  return gone ? { kind: "piece", pieceId: piece.id } : sel;
}
