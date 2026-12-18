import { isFabricRole, pieceAtSize, seamAllowanceOutline, unfoldPiece, type FabricRole, type PatternDocument, type Point } from "@alinhavo/geometry";
import type { NestPiece } from "./nest";

/** Quantas peças prontas de cada tamanho o risco corta. */
export type SizeDemand = Record<string, number>;

/** Qual matéria-prima entra no encaixe (padrão: "principal"). "all" encaixa todas juntas. */
export type NestFabricFilter = FabricRole | "all";

export function isNestFabricFilter(v: unknown): v is NestFabricFilter {
  return v === "all" || isFabricRole(v);
}

/** Peça do encaixe com a origem no molde. */
export type PatternNestPiece = NestPiece & {
  /** Parte do molde. */
  patternPieceId: string;
  name: string;
  size: string;
  /** Segunda peça de um cortar par (espelhada). */
  pairCopy: boolean;
  /** Matéria-prima da parte. */
  fabricRole?: FabricRole;
};

/** Sem fio desenhado, o fio é o eixo Y do molde (a peça desenhada em pé). */
export const DEFAULT_GRAIN: Point = { x: 0, y: 1 };

/** Separa o id da peça do encaixe: parte, tamanho e, se for, a cópia do par. */
export function nestPieceId(patternPieceId: string, size: string, pairCopy: boolean): string {
  return `${patternPieceId}@${size}${pairCopy ? "~par" : ""}`;
}

/**
 * As peças de corte do molde para a demanda: cada parte, em cada tamanho
 * pedido, aberta pela dobra e com margem. Cortar par vira duas peças (a
 * segunda espelhada pelo fio), cada uma com a quantidade do tamanho.
 * Por padrão encaixa só as partes da matéria-prima "principal" (para não
 * misturar forro, contraste ou entretela no mesmo risco); passe
 * `options.fabricRole` para escolher outra matéria-prima ou `"all"`.
 * Tamanho fora do molde é recusado; demanda 0 fica de fora.
 */
export function patternNestPieces(
  doc: PatternDocument,
  demand: SizeDemand,
  options?: { fabricRole?: NestFabricFilter },
): PatternNestPiece[] {
  const filter: NestFabricFilter = options?.fabricRole ?? "principal";
  const eligiblePieces = doc.pieces.filter((p) => filter === "all" || (p.fabricRole ?? "principal") === filter);
  const out: PatternNestPiece[] = [];
  for (const [size, quantity] of Object.entries(demand)) {
    if (!doc.sizes.includes(size)) throw new Error(`Tamanho "${size}" não existe no molde.`);
    if (!Number.isInteger(quantity) || quantity < 0) throw new Error(`Demanda inválida no tamanho "${size}".`);
    if (quantity === 0) continue;
    for (const p of eligiblePieces) {
      const open = unfoldPiece(pieceAtSize(p, size)).piece;
      const outline = seamAllowanceOutline(open);
      const g = open.grainline;
      const grain = g && Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y) > 0 ? { x: g.to.x - g.from.x, y: g.to.y - g.from.y } : DEFAULT_GRAIN;
      const copies = p.cutPair ? [false, true] : [false];
      for (const pairCopy of copies) {
        out.push({
          id: nestPieceId(p.id, size, pairCopy),
          outline,
          grain,
          mirrored: pairCopy,
          quantity,
          patternPieceId: p.id,
          name: p.name,
          size,
          pairCopy,
          fabricRole: p.fabricRole ?? "principal",
        });
      }
    }
  }
  return out;
}

/**
 * Peças de dois blocos do mesmo modelo (Fase 12.10: regular e plus, moldes
 * separados com grades sem tamanho em comum) na mesma demanda: cada tamanho
 * sai do bloco que o tem. As peças guardam o id da parte e o tamanho, então
 * o risco continua lido igual.
 */
export function blocksNestPieces(
  docs: readonly PatternDocument[],
  demand: SizeDemand,
  options?: { fabricRole?: NestFabricFilter },
): PatternNestPiece[] {
  const seen = new Set<string>();
  for (const d of docs) {
    for (const s of d.sizes) {
      if (seen.has(s)) throw new Error(`O tamanho "${s}" está nos dois blocos.`);
      seen.add(s);
    }
  }
  const out: PatternNestPiece[] = [];
  const left = new Set(Object.keys(demand));
  for (const d of docs) {
    const part: SizeDemand = {};
    for (const [size, q] of Object.entries(demand)) {
      if (d.sizes.includes(size)) {
        part[size] = q;
        left.delete(size);
      }
    }
    if (Object.keys(part).length > 0) out.push(...patternNestPieces(d, part, options));
  }
  const missing = [...left][0];
  if (missing !== undefined) throw new Error(`Tamanho "${missing}" não existe no molde.`);
  return out;
}
