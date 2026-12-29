import type { GarmentMeasureKey } from "./garment-measurements";
import { GARMENT_MEASURE_KEYS, garmentMeasurements } from "./garment-measurements";
import { flattenOutline, type PatternDocument, type Piece } from "./pattern";
import type { Point } from "./polygon";

/** Comparar duas versões do molde (Fase 20): o que mudou no desenho do tamanho base e nas medidas da peça pronta. */

/** Menos que isto (mm) é arredondamento, não mudança. */
const SAME_MM = 0.15;

export type PieceChange = {
  id: string;
  name: string;
  /** `mudou`: o contorno se afastou até `maxMm` do anterior; `detalhe`: contorno igual, mudou o resto (margem, pique, gradação…). */
  kind: "nova" | "saiu" | "mudou" | "detalhe";
  maxMm?: number;
};

export type PatternDiff = {
  pieces: PieceChange[];
  /** A grade ou o tamanho base mudou. */
  sizesChanged: boolean;
  /** Costuras feitas, desfeitas ou com outro embebimento ou tolerância. */
  seamsChanged: boolean;
  /** A compensação de encolhimento gravada no molde mudou. */
  shrinkageChanged: boolean;
  /** Medidas da peça pronta no tamanho base de `to`, quando as duas versões as têm: quanto cresceu (mm). */
  measures: { key: GarmentMeasureKey; from: number; to: number }[];
};

/**
 * Quanto a parte andou no quadro de uma versão para a outra: arrastar a parte
 * para outro canto não é mudança no molde. É o deslocamento mais repetido entre
 * os pontos em comum e, no empate, o menor (descer a barra de um retângulo move
 * metade dos pontos, e a parte não andou).
 */
export function pieceShift(from: Piece, to: Piece): Point {
  const count = new Map<string, { d: Point; n: number }>();
  for (const [id, p] of Object.entries(to.points)) {
    const old = from.points[id];
    if (!old) continue;
    const d = { x: Math.round((p.x - old.x) * 10) / 10, y: Math.round((p.y - old.y) * 10) / 10 };
    const key = `${d.x + 0};${d.y + 0}`;
    count.set(key, { d, n: (count.get(key)?.n ?? 0) + 1 });
  }
  const best = [...count.values()].sort((a, b) => b.n - a.n || Math.hypot(a.d.x, a.d.y) - Math.hypot(b.d.x, b.d.y))[0];
  return best?.d ?? { x: 0, y: 0 };
}

function toSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/** O ponto de `a` mais longe do contorno `b`. */
const farthest = (a: readonly Point[], b: readonly Point[]) =>
  Math.max(...a.map((p) => Math.min(...b.map((q, i) => toSegment(p, q, b[(i + 1) % b.length]!)))));

/** A parte sem o lugar no quadro, para comparar o que não é contorno. */
function details(p: Piece): string {
  const { points, outline, grainline, ...rest } = p;
  const angle = grainline ? Math.round(Math.atan2(grainline.to.y - grainline.from.y, grainline.to.x - grainline.from.x) * 1000) : null;
  return stable({ ...rest, grain: angle, points: Object.keys(points).sort(), outline: outline.map((s) => [s.kind, s.to]) });
}

/** Texto igual para o mesmo conteúdo em qualquer ordem de campos (o jsonb do banco troca a ordem). */
const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x,
  );

export function comparePatterns(from: PatternDocument, to: PatternDocument): PatternDiff {
  const pieces: PieceChange[] = [];
  // O mesmo tamanho dos dois lados só existe com o mesmo base; com o base trocado, o contorno não se compara.
  const sameBase = from.baseSize === to.baseSize;
  for (const p of to.pieces) {
    const old = from.pieces.find((q) => q.id === p.id);
    if (!old) {
      pieces.push({ id: p.id, name: p.name, kind: "nova" });
      continue;
    }
    if (!sameBase) continue;
    const d = pieceShift(old, p);
    const a = flattenOutline(old).polygon.map((q) => ({ x: q.x + d.x, y: q.y + d.y }));
    const b = flattenOutline(p).polygon;
    const max = Math.max(farthest(a, b), farthest(b, a));
    if (max > SAME_MM) pieces.push({ id: p.id, name: p.name, kind: "mudou", maxMm: Math.round(max * 10) / 10 });
    else if (details(old) !== details(p)) pieces.push({ id: p.id, name: p.name, kind: "detalhe" });
  }
  for (const p of from.pieces) if (!to.pieces.some((q) => q.id === p.id)) pieces.push({ id: p.id, name: p.name, kind: "saiu" });

  const measures: PatternDiff["measures"] = [];
  if (from.sizes.includes(to.baseSize)) {
    const a = garmentMeasurements(from, to.baseSize).values;
    const b = garmentMeasurements(to, to.baseSize).values;
    for (const key of GARMENT_MEASURE_KEYS) {
      const x = a[key];
      const y = b[key];
      if (x !== undefined && y !== undefined && Math.abs(y - x) >= 0.5) measures.push({ key, from: x, to: y });
    }
  }
  const seams = (d: PatternDocument) => stable([...d.seams].sort((a, b) => (a.id < b.id ? -1 : 1)));
  return {
    pieces,
    seamsChanged: seams(from) !== seams(to),
    shrinkageChanged: stable(from.shrinkage ?? null) !== stable(to.shrinkage ?? null),
    sizesChanged: !sameBase || from.sizes.join() !== to.sizes.join(),
    measures,
  };
}
