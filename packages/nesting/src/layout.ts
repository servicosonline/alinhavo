import { polygonArea, type Point } from "@alinhavo/geometry";
import { applyAffine, rotationsForMode, type Affine, type NestRotation, type NestRotationMode } from "./nest";
import { MATCH_TOLERANCE_MM, copyKey, hasRepeat, matchEdges, repeatGap, type FabricRepeat, type MatchLink } from "./match";
import { overlappingPairs } from "./overlap";
import { tableWidthMm, type NestFabricFilter, type NestLay, type PatternNestPiece, type SizeDemand, type TubeLayers } from "./pattern";

/**
 * Layout do risco salvo (formato 1, o que fica em markers.layout): as peças
 * com o contorno de corte e a posição de cada cópia. É um retrato completo:
 * desenhar e exportar o risco não dependem de recalcular o molde.
 *
 * `buildMarkerLayout` confere as posições que vieram do encaixe (calculado
 * no navegador) contra as peças do molde e calcula ela mesma o comprimento e
 * o aproveitamento. Também recusa peças sobrepostas ou mais perto que a folga
 * (`overlappingPairs`): as posições podem ter sido mexidas à mão.
 */

export type MarkerSettings = {
  /** Largura útil do tecido ABERTO, mm (a do cadastro), também no tubo fechado. */
  widthMm: number;
  gapMm: number;
  oneWay: boolean;
  rotationMode?: NestRotationMode;
  fabricRole?: NestFabricFilter;
  /** "tube": malha tubular fechada na mesa, em duas camadas. */
  lay?: NestLay;
  /** Ourela de cada lado, fora da largura útil, mm (tecido ramado). */
  selvageMm?: number;
  /** Listra ou xadrez a casar. */
  repeat?: FabricRepeat;
  demand: SizeDemand;
};

export type MarkerPiece = {
  id: string;
  patternPieceId: string;
  name: string;
  size: string;
  pairCopy: boolean;
  /** Contorno de corte nas coordenadas do molde, mm (0,01 mm). */
  outline: [number, number][];
  /** Tubo fechado: o que sai das duas camadas. */
  layers?: TubeLayers;
  /** Meia peça na dobra do tubo: as pontas da linha da dobra. */
  fold?: [number, number, number, number];
  yields?: 2;
};

export type MarkerPlacement = {
  pieceId: string;
  copy: number;
  rotation: NestRotation;
  mirrored: boolean;
  /** [a, b, c, d, tx, ty] da transformação afim (ver `Affine`). */
  transform: [number, number, number, number, number, number];
};

export type MarkerLayout = Omit<MarkerSettings, "widthMm"> & {
  schema: 1;
  /** Largura útil na mesa, mm: a do tecido aberto ou, no tubo fechado, metade dela (`openWidthMm`). */
  widthMm: number;
  /** Os pontos que casam (com `repeat`). */
  links?: MatchLink[];
  pieces: MarkerPiece[];
  placements: MarkerPlacement[];
  lengthMm: number;
  /** Largura que as peças ocupam, no tecido ABERTO, mm (`occupiedWidthMm`). Riscos de antes da Fase 13.5 não têm. */
  usedWidthMm?: number;
  piecesAreaMm2: number;
  efficiency: number;
};

/** Largura útil do tecido aberto de um risco (a do cadastro do tecido). */
export const openWidthMm = (layout: Pick<MarkerLayout, "widthMm" | "lay">) => layout.widthMm * (layout.lay === "tube" ? 2 : 1);

/**
 * Largura de tecido aberto que as peças ocupam, em mm inteiros para cima: o
 * rolo com essa largura útil comporta o risco, mesmo que ele tenha sido
 * encaixado num tecido mais largo. É a faixa entre a primeira e a última borda
 * (o risco inteiro pode correr para o lado na mesa). Nunca passa da largura do
 * risco; a ourela fica de fora, como em `openWidthMm`.
 */
export function occupiedWidthMm(outlines: readonly (readonly Point[])[], table: Pick<MarkerLayout, "widthMm" | "lay">): number {
  let min = Infinity;
  let max = -Infinity;
  for (const o of outlines)
    for (const p of o) {
      min = Math.min(min, p.y);
      max = Math.max(max, p.y);
    }
  const open = openWidthMm(table);
  if (!(max > min)) return open;
  // A folga numérica das bordas não pode virar 1 mm a mais.
  return Math.min(open, Math.ceil((max - min) * (table.lay === "tube" ? 2 : 1) - 4 * EDGE_TOLERANCE));
}

/** Largura de tecido que o risco consome, com a ourela dos dois lados. */
export const clothWidthMm = (layout: Pick<MarkerLayout, "widthMm" | "lay" | "selvageMm">) => openWidthMm(layout) + 2 * (layout.selvageMm ?? 0);

/** Peças cortadas numa folha (no tubo, um risco corta as duas camadas). */
export function cutCount(layout: Pick<MarkerLayout, "pieces" | "placements">): number {
  const two = new Set(layout.pieces.filter((p) => p.layers === "par" || p.layers === "dupla").map((p) => p.id));
  return layout.placements.reduce((s, pl) => s + (two.has(pl.pieceId) ? 2 : 1), 0);
}

export type MatchGap = {
  /** As duas posições (índices em `placements`, o menor primeiro). */
  pair: [number, number];
  link: MatchLink;
  warp: number;
  weft: number;
  /** As duas peças estão em giros diferentes: a listra nem corre no mesmo sentido. */
  turned: boolean;
};

/**
 * Pontos de casamento que não se encontram no risco. `broken`: os que o
 * encaixe tem de cumprir (impedem de salvar). `open`: os que não fecham pelo
 * próprio molde, porque as peças já casam por outro ponto (só aviso).
 */
export function matchGaps(layout: Pick<MarkerLayout, "pieces" | "placements" | "links" | "repeat">): { broken: MatchGap[]; open: MatchGap[] } {
  const broken: MatchGap[] = [];
  const open: MatchGap[] = [];
  if (!layout.links?.length || !hasRepeat(layout.repeat)) return { broken, open };
  const index = new Map(layout.placements.map((p, i) => [copyKey(p.pieceId, p.copy), i]));
  for (const e of layoutEdges(layout)) {
    const i = index.get(e.a);
    const j = index.get(e.b);
    if (i === undefined || j === undefined) continue;
    const a = layout.placements[i]!;
    const b = layout.placements[j]!;
    const gap = repeatGap(onFabric(a, e.link.a), onFabric(b, e.link.b), layout.repeat);
    const turned = a.rotation !== b.rotation;
    if (!turned && gap.warp <= MATCH_TOLERANCE_MM && gap.weft <= MATCH_TOLERANCE_MM) continue;
    (e.binding ? broken : open).push({ pair: i < j ? [i, j] : [j, i], link: e.link, turned, ...gap });
  }
  return { broken, open };
}

/** Os vínculos do risco, cópia a cópia. */
export function layoutEdges(layout: Pick<MarkerLayout, "pieces" | "placements" | "links">) {
  const quantity = new Map<string, number>();
  for (const p of layout.placements) quantity.set(p.pieceId, (quantity.get(p.pieceId) ?? 0) + 1);
  return matchEdges(
    layout.links ?? [],
    layout.pieces.map((p) => ({ id: p.id, quantity: quantity.get(p.id) ?? 0, yields: p.yields })),
  );
}

/** Um ponto da peça no lugar em que ele está no tecido. */
export function onFabric(placement: Pick<MarkerPlacement, "transform">, p: Point): Point {
  const [a, b, c, d, tx, ty] = placement.transform;
  return { x: a * p.x + c * p.y + tx, y: b * p.x + d * p.y + ty };
}

/** Quanto das duas camadas do tubo vira peça (1 fora dele): a cópia que sobra é desperdício. */
function usedLayers(piece: PatternNestPiece, demand: SizeDemand): number {
  if (piece.layers === "sobra") return 0.5;
  if (piece.layers === "dupla") return Math.min(1, (demand[piece.size] ?? 0) / (2 * piece.quantity));
  return 1;
}

/** Folga numérica aceita na conferência, mm. */
const EDGE_TOLERANCE = 0.01;

const round2 = (v: number) => Math.round(v * 100) / 100;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export class MarkerLayoutError extends Error {}

function fail(message: string): never {
  throw new MarkerLayoutError(message);
}

function toAffine(t: unknown): Affine {
  if (typeof t !== "object" || t === null) fail("Posição sem transformação.");
  const { a, b, c, d, tx, ty } = t as Record<string, unknown>;
  if (![a, b, c, d, tx, ty].every(isNum)) fail("Transformação inválida.");
  return { a, b, c, d, tx, ty } as Affine;
}

/**
 * Monta o layout a partir das peças do molde (`patternNestPieces`) e das
 * posições do encaixe, que podem vir de fora (são conferidas): toda cópia
 * exatamente uma vez, giro rígido, espelho só na cópia do par, fio no
 * comprimento (e sem 180° em tecido com sentido), tudo dentro da largura e
 * sem sobreposição. `allowOverlap` é só para a tela mostrar o risco e apontar
 * o conflito (`markerConflicts`); nunca para gravar.
 *
 * Com `settings.repeat`, `links` (de `patternMatchLinks`) entra no risco e os
 * pontos casados são conferidos também.
 */
export function buildMarkerLayout(pieces: readonly PatternNestPiece[], placements: unknown, settings: MarkerSettings, options: { allowOverlap?: boolean; links?: readonly MatchLink[] } = {}): MarkerLayout {
  const widthMm = tableWidthMm(settings.widthMm, settings.lay);
  const repeat = hasRepeat(settings.repeat) ? settings.repeat : undefined;
  if (!(widthMm > 0)) fail("Largura do tecido inválida.");
  if (!Array.isArray(placements)) fail("Posições inválidas.");
  const byId = new Map(pieces.map((p) => [p.id, p]));
  const expected = pieces.reduce((s, p) => s + p.quantity, 0);
  if (expected === 0) fail("Nenhuma peça a encaixar.");
  if (placements.length !== expected) fail(`O risco tem ${placements.length} peças, mas a demanda pede ${expected}.`);

  const seen = new Set<string>();
  const out: MarkerPlacement[] = [];
  let lengthMm = 0;
  let area = 0;
  const outlines: Point[][] = [];

  for (const raw of placements as unknown[]) {
    if (typeof raw !== "object" || raw === null) fail("Posição inválida.");
    const pl = raw as Record<string, unknown>;
    const piece = typeof pl.pieceId === "string" ? byId.get(pl.pieceId) : undefined;
    if (!piece) fail("Peça do risco não existe no molde.");
    const copy = pl.copy;
    if (!Number.isInteger(copy) || (copy as number) < 0 || (copy as number) >= piece.quantity) fail(`Cópia inválida de "${piece.name}".`);
    const key = `${piece.id}#${copy}`;
    if (seen.has(key)) fail(`"${piece.name}" aparece duas vezes.`);
    seen.add(key);

    const rotation = pl.rotation;
    if (rotation !== 0 && rotation !== 90 && rotation !== 180 && rotation !== 270) fail("Giro inválido.");
    const allowedRotations = rotationsForMode(settings.rotationMode, settings.oneWay);
    if (repeat && (rotation === 90 || rotation === 270)) fail("Com listra ou xadrez, nenhuma peça vai a 90°.");
    if (!allowedRotations.includes(rotation)) {
      if (settings.oneWay || settings.rotationMode === "one_way") fail("Tecido com sentido não aceita peça girada.");
      fail(`Giro de ${rotation}° não permitido neste modo de encaixe.`);
    }
    // A meia peça na dobra do tubo pode ir dos dois jeitos: aberta, ela é a mesma.
    const mirrored = piece.fold ? pl.mirrored === true : piece.mirrored === true;
    if (pl.mirrored !== mirrored) fail(`Espelho errado em "${piece.name}".`);

    const t = toAffine(pl.transform);
    const rigid =
      Math.abs(t.a * t.a + t.b * t.b - 1) < 1e-6 && Math.abs(t.c * t.c + t.d * t.d - 1) < 1e-6 && Math.abs(t.a * t.c + t.b * t.d) < 1e-6;
    if (!rigid) fail(`"${piece.name}" foi deformada.`);
    const det = t.a * t.d - t.b * t.c;
    if (Math.sign(det) !== (mirrored ? -1 : 1)) fail(`Espelho errado em "${piece.name}".`);
    const len = Math.hypot(piece.grain.x, piece.grain.y);
    const gx = (t.a * piece.grain.x + t.c * piece.grain.y) / len;
    const gy = (t.b * piece.grain.x + t.d * piece.grain.y) / len;
    if (rotation === 0 || rotation === 180) {
      if (Math.abs(gy) > 1e-6 || Math.sign(gx) !== (rotation === 0 ? 1 : -1)) fail(`"${piece.name}" está fora do fio.`);
    } else {
      if (Math.abs(gx) > 1e-6 || Math.sign(gy) !== (rotation === 90 ? 1 : -1)) fail(`"${piece.name}" está fora do fio.`);
    }

    if (piece.fold) {
      const [y0, y1] = piece.fold.map((p) => applyAffine(t, p).y) as [number, number];
      const on = (edge: number) => Math.abs(y0 - edge) <= EDGE_TOLERANCE && Math.abs(y1 - edge) <= EDGE_TOLERANCE;
      if (!on(0) && !on(widthMm)) fail(`"${piece.name}" não está na dobra do tubo.`);
    }

    const placed = piece.outline.map((p) => applyAffine(t, p));
    outlines.push(placed);
    for (const q of placed) {
      if (q.x < -EDGE_TOLERANCE || q.y < -EDGE_TOLERANCE || q.y > widthMm + EDGE_TOLERANCE) fail(`"${piece.name}" sai do tecido.`);
      lengthMm = Math.max(lengthMm, q.x);
    }
    area += polygonArea(piece.outline as Point[]) * usedLayers(piece, settings.demand);
    out.push({ pieceId: piece.id, copy: copy as number, rotation, mirrored, transform: [t.a, t.b, t.c, t.d, t.tx, t.ty] });
  }

  const clash = options.allowOverlap ? undefined : overlappingPairs(outlines, settings.gapMm)[0];
  if (clash) {
    const label = (i: number) => {
      const p = byId.get(out[i]!.pieceId)!;
      return `"${p.name}" (${p.size})`;
    };
    fail(`${label(clash[0])} e ${label(clash[1])} ${settings.gapMm > 0 ? "se sobrepõem ou estão mais perto que a folga pedida" : "se sobrepõem"}.`);
  }

  const efficiency = area / (lengthMm * widthMm);
  if (!(efficiency > 0 && efficiency <= 1 + 1e-9)) fail("Aproveitamento impossível: confira as peças.");

  const mode: NestRotationMode = settings.rotationMode ?? (settings.oneWay ? "one_way" : "two_way");
  const layout: MarkerLayout = {
    schema: 1,
    widthMm,
    gapMm: settings.gapMm,
    oneWay: mode === "one_way",
    rotationMode: mode,
    ...(settings.fabricRole && settings.fabricRole !== "principal" ? { fabricRole: settings.fabricRole } : {}),
    ...(settings.lay === "tube" ? { lay: "tube" as const } : {}),
    ...(settings.selvageMm ? { selvageMm: settings.selvageMm } : {}),
    ...(repeat ? { repeat: { ...repeat } } : {}),
    ...(repeat && options.links?.length
      ? { links: options.links.map((l) => ({ ...l, a: { ...l.a, x: round2(l.a.x), y: round2(l.a.y) }, b: { ...l.b, x: round2(l.b.x), y: round2(l.b.y) } })) }
      : {}),
    demand: { ...settings.demand },
    pieces: pieces
      .filter((p) => p.quantity > 0)
      .map((p) => ({
        id: p.id,
        patternPieceId: p.patternPieceId,
        name: p.name,
        size: p.size,
        pairCopy: p.pairCopy,
        outline: p.outline.map((q) => [round2(q.x), round2(q.y)] as [number, number]),
        ...(p.layers ? { layers: p.layers } : {}),
        ...(p.fold ? { fold: [p.fold[0].x, p.fold[0].y, p.fold[1].x, p.fold[1].y] as [number, number, number, number] } : {}),
        ...(p.yields === 2 ? { yields: 2 as const } : {}),
      })),
    placements: out,
    lengthMm: Math.round(lengthMm * 10) / 10,
    usedWidthMm: occupiedWidthMm(outlines, { widthMm, lay: settings.lay }),
    piecesAreaMm2: Math.round(area),
    efficiency: Math.min(1, Math.round(efficiency * 1e5) / 1e5),
  };
  const gap = options.allowOverlap ? undefined : matchGaps(layout).broken[0];
  if (gap) fail(`A listra não casa em ${gap.link.label}.`);
  return layout;
}

/** Contorno de uma cópia no risco salvo, em mm (coordenadas do risco). */
export function layoutOutline(layout: Pick<MarkerLayout, "pieces">, placement: MarkerPlacement): Point[] {
  const piece = layout.pieces.find((p) => p.id === placement.pieceId);
  if (!piece) return [];
  const [a, b, c, d, tx, ty] = placement.transform;
  return piece.outline.map(([x, y]) => ({ x: a * x + c * y + tx, y: b * x + d * y + ty }));
}

/**
 * A linha de corte de uma cópia no risco, para plotter e cortadora. A meia
 * peça na dobra do tubo sai aberta: a borda do tubo é a dobra, e cortar ali
 * separaria a peça em duas.
 */
export function cutLine(layout: Pick<MarkerLayout, "pieces" | "widthMm">, placement: MarkerPlacement): { points: Point[]; closed: boolean } {
  const points = layoutOutline(layout, placement);
  if (!layout.pieces.find((p) => p.id === placement.pieceId)?.fold) return { points, closed: true };
  const onEdge = (p: Point) => Math.abs(p.y) < 0.05 || Math.abs(p.y - layout.widthMm) < 0.05;
  const n = points.length;
  // O trecho na dobra vai para o fim e fica de fora.
  const last = points.findIndex((p, i) => onEdge(p) && !onEdge(points[(i + 1) % n]!));
  if (last < 0) return { points, closed: true };
  const turned = [...points.slice(last), ...points.slice(0, last)];
  const back = turned.findIndex((p, i) => i > 0 && onEdge(p));
  return { points: turned.slice(0, back + 1), closed: false };
}

/** Lê um layout salvo (jsonb do banco); null se não estiver no formato 1. */
export function readMarkerLayout(json: unknown): MarkerLayout | null {
  if (typeof json !== "object" || json === null) return null;
  const l = json as Partial<MarkerLayout>;
  if (l.schema !== 1 || !Array.isArray(l.pieces) || !Array.isArray(l.placements) || !isNum(l.widthMm) || !isNum(l.lengthMm)) return null;
  return l as MarkerLayout;
}
