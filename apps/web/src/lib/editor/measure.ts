import { outlineMeasure, pieceAtSize, straightMeasure, type PatternDocument, type Point, type StraightMeasure } from "@alinhavo/geometry";
import { formatCm } from "../units";

/**
 * Ferramenta Medir do editor (Fase 12.4): a pessoa clica em dois pontos (de
 * qualquer parte) e lê a reta, ΔX, ΔY e, na mesma parte, o comprimento pelo
 * contorno nos dois caminhos. Mede no tamanho que está na tela.
 */

export type MeasurePick = { pieceId: string; pointId: string };

export type MeasureReading = {
  a: Point;
  b: Point | null;
  aLabel: string;
  bLabel: string | null;
  straight: StraightMeasure | null;
  /** Só quando os dois pontos são da mesma parte. */
  outline: { forward: number; backward: number } | null;
};

/** O próximo par de pontos: o terceiro clique começa uma medida nova. */
export function nextPicks(picks: MeasurePick[], pick: MeasurePick): MeasurePick[] {
  if (picks.length >= 2) return [pick];
  const last = picks.at(-1);
  if (last && last.pieceId === pick.pieceId && last.pointId === pick.pointId) return picks;
  return [...picks, pick];
}

export function measureReading(doc: PatternDocument, size: string, picks: MeasurePick[]): MeasureReading | null {
  const at = (p: MeasurePick) => {
    const piece = doc.pieces.find((x) => x.id === p.pieceId);
    if (!piece || !(p.pointId in piece.points)) return null;
    const sized = size === doc.baseSize || !doc.sizes.includes(size) ? piece : pieceAtSize(piece, size);
    return { piece: sized, point: sized.points[p.pointId]!, label: `${piece.name || piece.id} · ${p.pointId}` };
  };
  const first = picks[0] ? at(picks[0]) : null;
  if (!first) return null;
  const second = picks[1] ? at(picks[1]) : null;
  return {
    a: first.point,
    b: second?.point ?? null,
    aLabel: first.label,
    bLabel: second?.label ?? null,
    straight: second ? straightMeasure(first.point, second.point) : null,
    outline: second && picks[0]!.pieceId === picks[1]!.pieceId ? outlineMeasure(first.piece, picks[0]!.pointId, picks[1]!.pointId) : null,
  };
}

/** O texto da barra: "Reta 12,3 cm · ΔX 4 cm · ΔY 11,6 cm · Pelo contorno 15,2 cm (ou 60,1 cm pelo outro lado)". */
export function measureText(r: MeasureReading | null): string {
  if (!r) return "Clique no primeiro ponto.";
  if (!r.straight) return `De ${r.aLabel}: clique no segundo ponto.`;
  const parts = [`Reta ${formatCm(r.straight.distance)} cm`, `ΔX ${formatCm(r.straight.dx)} cm`, `ΔY ${formatCm(r.straight.dy)} cm`];
  if (r.outline) {
    const [short, long] = r.outline.forward <= r.outline.backward ? [r.outline.forward, r.outline.backward] : [r.outline.backward, r.outline.forward];
    parts.push(`Pelo contorno ${formatCm(short)} cm (ou ${formatCm(long)} cm pelo outro lado)`);
  }
  return parts.join(" · ");
}
