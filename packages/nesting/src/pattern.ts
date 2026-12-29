import {
  PAIR_SUFFIX,
  edgeNames,
  garmentAtSize,
  isFabricRole,
  pieceAtSize,
  pointAndFrameOnSegment,
  polygonArea,
  seamAllowanceOutline,
  unfoldPiece,
  type FabricRole,
  type Garment,
  type Notch,
  type PatternDocument,
  type Piece,
  type Point,
} from "@alinhavo/geometry";
import { FillRule, area, xor } from "clipper2-ts";
import type { MatchLink, MatchPoint } from "./match";
import type { NestPiece } from "./nest";

/** Quantas peças prontas de cada tamanho o risco corta. */
export type SizeDemand = Record<string, number>;

/** Qual matéria-prima entra no encaixe (padrão: "principal"). "all" encaixa todas juntas. */
export type NestFabricFilter = FabricRole | "all";

export function isNestFabricFilter(v: unknown): v is NestFabricFilter {
  return v === "all" || isFabricRole(v);
}

/**
 * Como o tecido vai para a mesa: "open" (padrão), aberto; "tube", malha
 * tubular fechada, com duas camadas e uma dobra em cada borda.
 */
export type NestLay = "open" | "tube";

/** Largura da mesa para a largura do tecido aberto: no tubo fechado, metade. */
export const tableWidthMm = (openWidthMm: number, lay: NestLay | undefined) => (lay === "tube" ? openWidthMm / 2 : openWidthMm);

/**
 * O que sai de cada risco de peça nas duas camadas do tubo:
 * - "par": as duas peças do par, uma em cada camada;
 * - "dobra": meia peça na dobra do tubo, que abre inteira;
 * - "dupla": a mesma peça duas vezes (é simétrica), para duas roupas;
 * - "sobra": a peça e uma cópia espelhada que não serve (não é simétrica).
 */
export type TubeLayers = "par" | "dobra" | "dupla" | "sobra";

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
  /** Só no tubo fechado. */
  layers?: TubeLayers;
};

export type PatternNestOptions = { fabricRole?: NestFabricFilter; lay?: NestLay };

/** Sem fio desenhado, o fio é o eixo Y do molde (a peça desenhada em pé). */
export const DEFAULT_GRAIN: Point = { x: 0, y: 1 };

/** Separa o id da peça do encaixe: parte, tamanho e, se for, a cópia do par. */
export function nestPieceId(patternPieceId: string, size: string, pairCopy: boolean): string {
  return `${patternPieceId}@${size}${pairCopy ? "~par" : ""}`;
}

const isEligible = (filter: NestFabricFilter) => (p: Piece) => filter === "all" || (p.fabricRole ?? "principal") === filter;

function grainOf(piece: Piece): Point {
  const g = piece.grainline;
  return g && Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y) > 0 ? { x: g.to.x - g.from.x, y: g.to.y - g.from.y } : DEFAULT_GRAIN;
}

/** Desvio aceito entre a dobra e o fio para a peça ir na dobra do tubo (~1°). */
const FOLD_GRAIN_SIN = 0.0175;

/**
 * A linha da dobra de meia peça, se ela corre no fio (a dobra do tubo é no
 * comprimento do tecido). O sentido é o do fio.
 */
function foldOnGrain(piece: Piece, grain: Point): [Point, Point] | null {
  const f = piece.fold;
  if (f === undefined) return null;
  const from = piece.points[f === 0 ? piece.start : piece.outline[f - 1]!.to]!;
  const to = piece.points[piece.outline[f]!.to]!;
  const d = { x: to.x - from.x, y: to.y - from.y };
  const size = Math.hypot(d.x, d.y) * Math.hypot(grain.x, grain.y);
  if (!(size > 0) || Math.abs(d.x * grain.y - d.y * grain.x) / size > FOLD_GRAIN_SIN) return null;
  return d.x * grain.x + d.y * grain.y >= 0 ? [from, to] : [to, from];
}

/** A peça é igual ao espelho dela pelo fio? (a cópia da camada de baixo do tubo serve) */
function isSymmetric(outline: readonly Point[], grain: Point): boolean {
  const len = Math.hypot(grain.x, grain.y);
  // u no fio, v atravessado; o espelho troca o sinal de v em volta do meio da peça.
  const flat = outline.map((p) => ({ u: (p.x * grain.x + p.y * grain.y) / len, v: (p.y * grain.x - p.x * grain.y) / len }));
  const vs = flat.map((p) => p.v);
  const twice = Math.min(...vs) + Math.max(...vs);
  const path = (flip: boolean) => flat.map((p) => ({ x: Math.round(p.u * 100), y: Math.round((flip ? twice - p.v : p.v) * 100) }));
  const diff = xor([path(false)], [path(true).reverse()], FillRule.NonZero).reduce((s, p) => s + area(p), 0);
  return Math.abs(diff) / 1e4 < polygonArea(outline as Point[]) * 0.005;
}

/** As peças de uma parte no tubo fechado: um risco corta as duas camadas. */
function tubePiece(graded: Piece, quantity: number): Pick<PatternNestPiece, "outline" | "grain" | "quantity" | "fold" | "yields" | "layers"> {
  const grain = grainOf(graded);
  const fold = foldOnGrain(graded, grain);
  if (fold) {
    const half = { ...graded, seamAllowanceByEdge: { ...graded.seamAllowanceByEdge, [graded.fold!]: 0 } };
    return {
      outline: seamAllowanceOutline(half),
      // O fio é o da dobra, para ela cair reta na borda.
      grain: { x: fold[1].x - fold[0].x, y: fold[1].y - fold[0].y },
      quantity,
      fold,
      layers: "dobra",
    };
  }
  const open = unfoldPiece(graded).piece;
  const outline = seamAllowanceOutline(open);
  if (graded.cutPair) return { outline, grain, quantity, layers: "par" };
  if (isSymmetric(outline, grain)) return { outline, grain, quantity: Math.ceil(quantity / 2), yields: 2, layers: "dupla" };
  return { outline, grain, quantity, layers: "sobra" };
}

/**
 * As peças de corte do molde para a demanda: cada parte, em cada tamanho
 * pedido, aberta pela dobra e com margem. Cortar par vira duas peças (a
 * segunda espelhada pelo fio), cada uma com a quantidade do tamanho.
 * Por padrão encaixa só as partes da matéria-prima "principal" (para não
 * misturar forro, contraste ou entretela no mesmo risco); passe
 * `options.fabricRole` para escolher outra matéria-prima ou `"all"`.
 * No tubo fechado (`lay: "tube"`) cada risco corta duas camadas: o par sai de
 * um risco só, a parte na dobra vai meia, na dobra do tubo (`TubeLayers`).
 * Tamanho fora do molde é recusado; demanda 0 fica de fora.
 */
export function patternNestPieces(
  doc: PatternDocument,
  demand: SizeDemand,
  options?: PatternNestOptions,
): PatternNestPiece[] {
  const eligiblePieces = doc.pieces.filter(isEligible(options?.fabricRole ?? "principal"));
  const out: PatternNestPiece[] = [];
  for (const [size, quantity] of Object.entries(demand)) {
    if (!doc.sizes.includes(size)) throw new Error(`Tamanho "${size}" não existe no molde.`);
    if (!Number.isInteger(quantity) || quantity < 0) throw new Error(`Demanda inválida no tamanho "${size}".`);
    if (quantity === 0) continue;
    for (const p of eligiblePieces) {
      if (options?.lay === "tube") {
        out.push({
          id: nestPieceId(p.id, size, false),
          ...tubePiece(pieceAtSize(p, size), quantity),
          mirrored: false,
          patternPieceId: p.id,
          name: p.name,
          size,
          pairCopy: false,
          fabricRole: p.fabricRole ?? "principal",
        });
        continue;
      }
      const open = unfoldPiece(pieceAtSize(p, size)).piece;
      const outline = seamAllowanceOutline(open);
      const grain = grainOf(open);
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
  options?: PatternNestOptions,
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

/**
 * As costuras dos dois lados do corpo. A roupa da Prova costura só a parte
 * desenhada quando um lado é aberto na dobra e o outro é um par sem lado nem membro
 * (frente na dobra, costas com costura no centro): aqui a outra metade casa
 * com o par também.
 */
function bothSides(garment: Garment): Pick<Garment["seams"][number], "a" | "b">[] {
  type Edge = { piece: string; segment: number };
  const ids = new Set(garment.seams.map((s) => s.id));
  /** A mesma borda na metade espelhada (dobra) ou na segunda peça (par). */
  const twin = (e: Edge): (Edge & { by: "dobra" | "par" }) | null => {
    const o = garment.origin[e.piece]![e.segment]!;
    const half = garment.origin[e.piece]!.findIndex((x) => x.segment === o.segment && x.mirrored !== o.mirrored);
    if (half >= 0) return { piece: e.piece, segment: half, by: "dobra" };
    const pair = e.piece + PAIR_SUFFIX;
    const at = garment.origin[pair]?.findIndex((x) => x.segment === o.segment) ?? -1;
    return at >= 0 ? { piece: pair, segment: at, by: "par" } : null;
  };
  return garment.seams.flatMap((s) => {
    const a = twin(s.a);
    const b = twin(s.b);
    const alone = a && b && a.by !== b.by && !ids.has(s.id + PAIR_SUFFIX) && garment.source[s.a.piece] === s.a.piece && garment.source[s.b.piece] === s.b.piece;
    return alone ? [s, { a, b }] : [s];
  });
}

/**
 * Os pontos de casamento do molde para a demanda (Fase 12.17): os piques em
 * par (`pairOf`) e os piques de uma costura com o próprio par (centro, gancho).
 * Cada um liga duas peças cortadas da mesma roupa, dos dois lados do corpo.
 * Quando nem todos podem casar (na trama, a volta do corpo raramente fecha
 * no rapport), vale a ordem da mesa: centro, lateral, cava e o resto.
 */
export function patternMatchLinks(docs: readonly PatternDocument[], demand: SizeDemand, options?: PatternNestOptions): MatchLink[] {
  const ranked: { rank: number; link: MatchLink }[] = [];
  const tube = options?.lay === "tube";
  for (const doc of docs) {
    const eligible = new Set(doc.pieces.filter(isEligible(options?.fabricRole ?? "principal")).map((p) => p.id));
    const parts = new Map(doc.pieces.map((p) => [p.id, p]));
    const names = edgeNames(doc);
    if (!doc.pieces.some((p) => eligible.has(p.id) && p.notches?.length)) continue;
    for (const [size, garments] of Object.entries(demand)) {
      if (!(garments > 0) || !doc.sizes.includes(size)) continue;
      const garment = garmentAtSize(doc, size);
      const graded = new Map(doc.pieces.map((p) => [p.id, pieceAtSize(p, size)]));
      const reflect = new Map([...graded].map(([id, p]) => [id, unfoldPiece(p).reflect]));

      /** Um pique da parte, na metade desenhada ou na espelhada, como ponto da peça do encaixe. */
      const pointAt = (edge: { piece: string; segment: number }, notch: Notch): MatchPoint | null => {
        const source = garment.source[edge.piece]!;
        const piece = graded.get(source)!;
        const at = pointAndFrameOnSegment(piece, notch.segment, notch.t)?.point;
        if (!at) return null;
        const isPair = edge.piece !== source;
        // No tubo a parte na dobra vai meia: a metade espelhada é a camada de baixo, no mesmo lugar do fio.
        const half = tube && foldOnGrain(piece, grainOf(piece)) !== null;
        const mirrored = !isPair && !half && garment.origin[edge.piece]![edge.segment]!.mirrored;
        const p = mirrored ? reflect.get(source)!(at) : at;
        return { pieceId: nestPieceId(source, size, isPair && !tube), x: p.x, y: p.y };
      };

      for (const seam of bothSides(garment)) {
        const side = (e: { piece: string; segment: number }) => ({ part: garment.source[e.piece]!, segment: garment.origin[e.piece]![e.segment]!.segment });
        const a = side(seam.a);
        const b = side(seam.b);
        if (!eligible.has(a.part) || !eligible.has(b.part)) continue;
        const notchesOn = (s: typeof a) => (parts.get(s.part)!.notches ?? []).filter((n) => n.segment === s.segment);
        const self = a.part === b.part && a.segment === b.segment;
        const edge = names[a.part]?.[a.segment] ?? names[b.part]?.[b.segment] ?? "";
        const rank = self || edge.startsWith("centro") ? 0 : edge.startsWith("lateral") ? 1 : /^(cava|cabeça)/.test(edge) ? 2 : 3;
        for (const n of notchesOn(a)) {
          const m = self
            ? n
            : notchesOn(b).find((x) => (n.pairOf?.piece === b.part && n.pairOf.notch === x.id) || (x.pairOf?.piece === a.part && x.pairOf.notch === n.id));
          const pa = m && pointAt(seam.a, n);
          const pb = m && pointAt(seam.b, m);
          if (!pa || !pb) continue;
          // No tubo, as duas peças do par saem do mesmo risco: já casam.
          if (pa.pieceId === pb.pieceId && pa.x === pb.x && pa.y === pb.y) continue;
          const pieces = self ? `${parts.get(a.part)!.name} × par` : `${parts.get(a.part)!.name} × ${parts.get(b.part)!.name}`;
          const label = `${pieces}${n.label ? `, ${n.label}` : ""}`;
          ranked.push({ rank, link: { a: pa, b: pb, garments, label: `${label} (${size})` } });
        }
      }
    }
  }
  return ranked.sort((x, y) => x.rank - y.rank).map((r) => r.link);
}
