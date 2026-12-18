import type { Point } from "@alinhavo/geometry";
import { EndType, FillRule, JoinType, area, inflatePaths, intersect, union, type Paths64 } from "clipper2-ts";

/**
 * Teste de sobreposição entre contornos já posicionados no risco (mm). É a
 * mesma regra na tela (mexer à mão) e no servidor (`buildMarkerLayout`).
 */

/**
 * Quanto duas peças podem entrar uma na outra (ou na folga) sem contar, mm:
 * cobre o arredondamento dos contornos e das posições, e deixa duas peças
 * encostadas valerem. Bem abaixo da espessura do risco na mesa.
 */
export const OVERLAP_TOLERANCE_MM = 0.3;

/** Escala interna: 1 unidade = 0,01 mm. */
const SCALE = 100;

type Footprint = { paths: Paths64; minX: number; minY: number; maxX: number; maxY: number };

/** A peça com metade da folga em volta e um pouco encolhida pela tolerância: duas dessas se cruzam só no choque de verdade. */
function footprint(outline: readonly Point[], gapMm: number): Footprint {
  const path = outline.map((p) => ({ x: Math.round(p.x * SCALE), y: Math.round(p.y * SCALE) }));
  // A união acerta o sentido (peça espelhada anda ao contrário) antes de inchar ou encolher.
  const clean = union([area(path) < 0 ? [...path].reverse() : path], FillRule.NonZero);
  const delta = ((Math.max(0, gapMm) - OVERLAP_TOLERANCE_MM) / 2) * SCALE;
  const paths = inflatePaths(clean, delta, delta > 0 ? JoinType.Round : JoinType.Miter, EndType.Polygon, 2);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const ring of paths) {
    for (const p of ring) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }
  return { paths, minX, minY, maxX, maxY };
}

const clash = (a: Footprint, b: Footprint) =>
  a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY && intersect(a.paths, b.paths, FillRule.NonZero).some((p) => area(p) !== 0);

/**
 * Pares de contornos (pelos índices, o menor primeiro) que se sobrepõem ou
 * ficam mais perto que `gapMm`. Com `only`, confere só esse contorno contra
 * os outros (enquanto a peça é arrastada).
 */
export function overlappingPairs(outlines: readonly (readonly Point[])[], gapMm = 0, only?: number): [number, number][] {
  const shapes = outlines.map((o, i) => (only === undefined || i === only || near(o, outlines[only]!, gapMm) ? footprint(o, gapMm) : null));
  const out: [number, number][] = [];
  const check = (i: number, j: number) => {
    const a = shapes[i];
    const b = shapes[j];
    if (a && b && clash(a, b)) out.push([Math.min(i, j), Math.max(i, j)]);
  };
  if (only !== undefined) {
    for (let j = 0; j < shapes.length; j++) if (j !== only) check(only, j);
    return out;
  }
  // Varredura pelo começo de cada peça no comprimento: só compara quem se cruza em X.
  const order = shapes.map((_, i) => i).sort((i, j) => shapes[i]!.minX - shapes[j]!.minX);
  for (let k = 0; k < order.length; k++) {
    const end = shapes[order[k]!]!.maxX;
    for (let m = k + 1; m < order.length && shapes[order[m]!]!.minX < end; m++) check(order[k]!, order[m]!);
  }
  return out;
}

/** As caixas das duas peças, com a folga, se tocam? (barato, antes de montar a forma) */
function near(a: readonly Point[], b: readonly Point[], gapMm: number): boolean {
  const box = (o: readonly Point[]) => {
    const xs = o.map((p) => p.x);
    const ys = o.map((p) => p.y);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
  };
  const [ax0, ay0, ax1, ay1] = box(a);
  const [bx0, by0, bx1, by1] = box(b);
  return ax0 < bx1 + gapMm && bx0 < ax1 + gapMm && ay0 < by1 + gapMm && by0 < ay1 + gapMm;
}
