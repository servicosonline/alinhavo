import { flattenCubic } from "./bezier";
import { cutCount } from "./cut";
import { holeShapes, internalLineShapes } from "./internal";
import { dartShapes } from "./notches-darts";
import { FABRIC_ROLE_PT, type Piece } from "./pattern";
import type { Point, Polygon } from "./polygon";

/**
 * Etiqueta do molde (Fase 12.12): o que a modelista escreve em cada parte, igual na tela, no PDF e no DXF.
 * `pieceLabel` dá as linhas; `labelSpot` acha onde elas cabem dentro da parte.
 */

export type LabelInfo = {
  /** Referência do produto ligado ao molde. */
  reference?: string | null;
  /** Nome do tecido do produto (vale para as partes do tecido principal). */
  fabricName?: string | null;
  /** Nome do molde: só aparece sem referência, para o papel dizer de que molde é. */
  title?: string | null;
};

const LINE_MAX = 36;
const clip = (t: string) => (t.length > LINE_MAX ? `${t.slice(0, LINE_MAX - 3).trimEnd()}...` : t);

/** "Cortar 1 na dobra", "Cortar 2 (par espelhado)" ou "Cortar 1". A mesma conta da ficha (`cutCount`). */
export function cutText(piece: Pick<Piece, "cutPair" | "fold">): string {
  const { quantity, onFold } = cutCount(piece);
  return `Cortar ${quantity}${onFold ? " na dobra" : quantity === 2 ? " (par espelhado)" : ""}`;
}

/** "Tamanho M" ou, no ninho, "Tamanhos P, M, G" (grade comprida: "Tamanhos 36 a 54"). */
export function labelSizeText(sizes: readonly string[]): string {
  if (sizes.length === 1) return `Tamanho ${sizes[0]}`;
  return `Tamanhos ${sizes.length > 4 ? `${sizes[0]} a ${sizes.at(-1)}` : sizes.join(", ")}`;
}

/** As linhas da etiqueta de uma parte: referência, parte, tamanho, matéria-prima e quantas cortar. */
export function pieceLabel(piece: Piece, sizes: readonly string[], info: LabelInfo = {}): string[] {
  const role = piece.fabricRole ?? "principal";
  const reference = info.reference?.trim();
  const title = info.title?.trim();
  const fabric = role === "principal" ? info.fabricName?.trim() : "";
  return [
    ...(reference ? [`Ref. ${reference}`] : title ? [title] : []),
    piece.name,
    labelSizeText(sizes),
    fabric ? `Tecido: ${fabric}` : FABRIC_ROLE_PT[role],
    cutText(piece),
  ].map(clip);
}

/** O que a etiqueta não deve cobrir: fio, pences, linhas internas e furos, em retas. */
export function labelObstacles(piece: Piece): [Point, Point][] {
  const out: [Point, Point][] = [];
  if (piece.grainline) out.push([piece.grainline.from, piece.grainline.to]);
  for (const d of dartShapes(piece)) out.push([d.left, d.apex], [d.apex, d.right]);
  for (const l of internalLineShapes(piece)) {
    const pts = l.c1 && l.c2 ? [l.from, ...flattenCubic({ p0: l.from, c1: l.c1, c2: l.c2, p3: l.to }, 1)] : [l.from, l.to];
    for (let i = 1; i < pts.length; i++) out.push([pts[i - 1]!, pts[i]!]);
  }
  for (const h of holeShapes(piece)) {
    const { x, y } = h.center;
    out.push([{ x: x - h.diameter, y }, { x: x + h.diameter, y }], [{ x, y: y - h.diameter }, { x, y: y + h.diameter }]);
  }
  return out;
}

/** Largura média da letra e distância entre linhas, em alturas de letra. */
export const LABEL_CHAR_WIDTH = 0.6;
export const LABEL_LINE_HEIGHT = 1.45;
/** Alturas de letra no papel, em mm: da melhor para a menor que ainda se lê. */
export const LABEL_HEIGHTS_MM = [6, 5, 4, 3.2, 2.5] as const;

export type LabelSpot = {
  center: Point;
  /** Altura da letra, em mm. */
  height: number;
  /** 90 = texto de pé, para parte estreita e comprida (lido de baixo para cima). */
  angle: 0 | 90;
  /** False quando não coube nem na menor letra: o texto passa da borda. */
  fits: boolean;
  /** True quando, além de caber, o lugar não cobre nenhum obstáculo. No papel a etiqueta sai mesmo assim; na tela, não. */
  clear: boolean;
};

/** Onde a linha `i` de `n` fica (o meio dela), a partir do centro da etiqueta; Y para baixo. */
export function labelLineCenter(spot: LabelSpot, i: number, n: number): Point {
  const d = (i - (n - 1) / 2) * spot.height * LABEL_LINE_HEIGHT;
  return spot.angle === 0 ? { x: spot.center.x, y: spot.center.y + d } : { x: spot.center.x + d, y: spot.center.y };
}

/**
 * Acha o lugar da etiqueta dentro do contorno, o mais perto do meio, na maior letra que couber,
 * sem cobrir os `obstacles`. Se só couber por cima deles, cobre; se não couber, vai no ponto mais folgado.
 */
export function labelSpot(
  polygon: Polygon,
  lines: readonly string[],
  obstacles: readonly (readonly [Point, Point])[] = [],
  heights: readonly number[] = LABEL_HEIGHTS_MM,
): LabelSpot {
  const xs = polygon.map((p) => p.x);
  const ys = polygon.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(...xs) - minX;
  const h = Math.max(...ys) - minY;
  const mid = { x: minX + w / 2, y: minY + h / 2 };
  const edges = polygon.map((p, i) => [p, polygon[(i + 1) % polygon.length]!] as const);
  const spots: Point[] = [];
  const NX = 24;
  const NY = 32;
  for (let i = 0; i <= NX; i++) {
    for (let j = 0; j <= NY; j++) {
      const p = { x: minX + (w * i) / NX, y: minY + (h * j) / NY };
      if (inside(polygon, p)) spots.push(p);
    }
  }
  const far = (p: Point) => Math.hypot(p.x - mid.x, p.y - mid.y);
  spots.sort((a, b) => far(a) - far(b));

  const chars = Math.max(1, ...lines.map((l) => l.length));
  for (const clear of obstacles.length ? [true, false] : [true]) {
    const avoid = clear ? [...edges, ...obstacles] : edges;
    for (const height of heights) {
      const along = (chars * LABEL_CHAR_WIDTH * height) / 2 + height / 2;
      const across = (lines.length * LABEL_LINE_HEIGHT * height) / 2 + height / 2;
      for (const angle of [0, 90] as const) {
        const hw = angle === 0 ? along : across;
        const hh = angle === 0 ? across : along;
        if (hw * 2 > w || hh * 2 > h) continue;
        // Centro dentro e nenhuma borda cruzando o retângulo: ele está todo dentro.
        const center = spots.find((c) => !avoid.some(([a, b]) => crossesBox(a, b, c, hw, hh)));
        if (center) return { center, height, angle, fits: true, clear };
      }
    }
  }
  let center = mid;
  let best = -1;
  for (const p of spots) {
    const d = Math.min(...edges.map(([a, b]) => distanceToSegment(p, a, b)));
    if (d > best) [best, center] = [d, p];
  }
  return { center, height: heights.at(-1) ?? 2.5, angle: h > w * 1.5 ? 90 : 0, fits: false, clear: false };
}

function inside(poly: Polygon, p: Point): boolean {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) odd = !odd;
  }
  return odd;
}

/** A reta a–b passa pelo retângulo de centro `c` e meias medidas `hw` × `hh`? (Liang–Barsky) */
function crossesBox(a: Point, b: Point, c: Point, hw: number, hh: number): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  for (const [d, q0, q1] of [
    [dx, c.x - hw - a.x, c.x + hw - a.x],
    [dy, c.y - hh - a.y, c.y + hh - a.y],
  ] as const) {
    if (d === 0) {
      if (q0 > 0 || q1 < 0) return false;
      continue;
    }
    t0 = Math.max(t0, Math.min(q0 / d, q1 / d));
    t1 = Math.min(t1, Math.max(q0 / d, q1 / d));
    if (t0 > t1) return false;
  }
  return true;
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
