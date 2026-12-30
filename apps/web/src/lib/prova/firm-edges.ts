import type { FirmEdge } from "@alinhavo/cloth";
import { edgeNames, patternEdgeOf, type Garment, type PatternDocument } from "@alinhavo/geometry";

/**
 * As bordas da roupa que o Acabado trata como acabadas (`FIRM_EDGES` em `protocol.ts`). Cós: a cintura solta. Barra: a barra e a barra da manga com margem para dobrar.
 * O decote fica de fora (a gola pode ser de ribana). Suposição do cós: toda cintura solta é firme; o
 * molde não diz quando ela é de elástico ou ribana.
 */
export function garmentFirmEdges(
  doc: PatternDocument,
  garment: Pick<Garment, "pieces" | "origin" | "source" | "seams">,
  options: { waistMaxStretch?: number; waistWidthMm?: number; hemBend?: number },
): FirmEdge[] {
  const names = edgeNames(doc);
  const sewn = new Set(garment.seams.flatMap((s) => [`${s.a.piece}#${s.a.segment}`, `${s.b.piece}#${s.b.segment}`]));
  const out: FirmEdge[] = [];
  for (const piece of garment.pieces) {
    piece.outline.forEach((_, segment) => {
      if (sewn.has(`${piece.id}#${segment}`)) return;
      const from = patternEdgeOf(garment, piece.id, segment);
      const name = from ? (names[from.piece]?.[from.segment] ?? null) : null;
      if (!name) return;
      const widthMm = piece.seamAllowanceByEdge?.[segment] ?? piece.seamAllowance;
      if (name.startsWith("cintura") && options.waistMaxStretch !== undefined) out.push({ piece: piece.id, segment, maxStretch: options.waistMaxStretch, widthMm: options.waistWidthMm });
      if (name.startsWith("barra") && options.hemBend !== undefined && widthMm > 0) out.push({ piece: piece.id, segment, bend: options.hemBend, widthMm });
    });
  }
  return out;
}
