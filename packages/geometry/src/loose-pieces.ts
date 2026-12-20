import { type PatternDocument, type Piece } from "./pattern";

/**
 * Partes soltas (Fase 13.14): as que a pessoa pode achar que estão na roupa e
 * não estão.
 *
 * - `sem-posicao`: sem o lado do corpo, a parte fica fora da Prova, do
 *   desenho técnico e da tabela de medidas, mesmo costurada.
 * - `sem-costura`: tem posição, mas nenhuma borda costurada. Na Prova ela cai.
 *
 * Peça interna (`internal`), forro e entretela sem posição ficam por dentro de
 * propósito e não entram. A falta de costura só conta quando há outra parte
 * com posição em que costurar (um molde de uma parte só não tem).
 */
export type LoosePiece = { pieceId: string; name: string; kind: "sem-posicao" | "sem-costura" };

const hidden = (p: Piece) => !!p.internal || (!p.placement && (p.fabricRole === "forro" || p.fabricRole === "entretela"));

export function loosePieces(doc: PatternDocument): LoosePiece[] {
  const sewn = new Set(doc.seams.flatMap((s) => [s.a.piece, s.b.piece]));
  const placed = doc.pieces.filter((p) => p.placement).length;
  return doc.pieces.flatMap((p): LoosePiece[] => {
    if (hidden(p)) return [];
    if (!p.placement) return [{ pieceId: p.id, name: p.name || p.id, kind: "sem-posicao" }];
    return placed > 1 && !sewn.has(p.id) ? [{ pieceId: p.id, name: p.name || p.id, kind: "sem-costura" }] : [];
  });
}
