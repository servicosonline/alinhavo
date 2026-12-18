import { polygonArea, type Point } from "@alinhavo/geometry";
import { EndType, FillRule, JoinType, difference, inflatePaths, union, type Path64, type Paths64 } from "clipper2-ts";
import { layoutOutline, type MarkerLayout, type MarkerPlacement } from "./layout";
import { SCALE, inflation, noFitPolygon, rotationsForMode, variantOf, type Affine, type NestPlacement, type NestRotation, type Variant } from "./nest";
import { overlappingPairs } from "./overlap";

/**
 * Mexer no risco à mão: arrastar, girar e encostar uma peça. Funções puras
 * sobre o risco no formato 1 (`MarkerLayout`), então valem para o risco que
 * acabou de ser calculado e para o salvo. Cada uma devolve um risco novo,
 * com o comprimento e o aproveitamento recalculados; a sobreposição é
 * permitida no meio do caminho e quem a acusa é `markerConflicts`.
 *
 * A peça é apontada pelo índice em `layout.placements` (a ordem nunca muda).
 */

export type SlideDirection = "left" | "right" | "up" | "down";

/** Pares de posições em conflito (índices em `placements`, o menor primeiro). */
export type MarkerConflicts = [number, number][];

const round1 = (v: number) => Math.round(v * 10) / 10;

type Box = { minX: number; minY: number; maxX: number; maxY: number };

function boxOf(points: readonly Point[]): Box {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of points) {
    b.minX = Math.min(b.minX, p.x);
    b.minY = Math.min(b.minY, p.y);
    b.maxX = Math.max(b.maxX, p.x);
    b.maxY = Math.max(b.maxY, p.y);
  }
  return b;
}

/** O risco com outra posição para uma peça: comprimento e aproveitamento pelos contornos reais. */
function withPlacement(layout: MarkerLayout, index: number, placement: MarkerPlacement): MarkerLayout {
  const placements = layout.placements.map((p, i) => (i === index ? placement : p));
  const areas = new Map(layout.pieces.map((p) => [p.id, polygonArea(p.outline.map(([x, y]) => ({ x, y })))]));
  let length = 0;
  let area = 0;
  for (const pl of placements) {
    length = Math.max(length, boxOf(layoutOutline(layout, pl)).maxX);
    area += areas.get(pl.pieceId) ?? 0;
  }
  const efficiency = length > 0 ? area / (length * layout.widthMm) : 0;
  // Com peças sobrepostas a conta pode passar de 100%: fica em 1, e o conflito já impede de salvar.
  return { ...layout, placements, lengthMm: round1(length), efficiency: Math.min(1, Math.round(efficiency * 1e5) / 1e5) };
}

const moved = (pl: MarkerPlacement, dx: number, dy: number): MarkerPlacement => {
  const [a, b, c, d, tx, ty] = pl.transform;
  return { ...pl, transform: [a, b, c, d, tx + dx, ty + dy] };
};

/** Quanto deslocar para a caixa voltar ao tecido (a peça mais larga que ele encosta em cima). */
function intoFabric(b: Box, widthMm: number): { dx: number; dy: number } {
  const dx = Math.max(0, -b.minX);
  let dy = 0;
  if (b.maxY > widthMm) dy = widthMm - b.maxY;
  if (b.minY + dy < 0) dy = -b.minY;
  return { dx, dy };
}

/** Desloca a peça (mm), sem deixar sair do tecido pelas bordas nem pelo começo. */
export function movePlacement(layout: MarkerLayout, index: number, dx: number, dy: number): MarkerLayout {
  const pl = layout.placements[index];
  if (!pl) return layout;
  const next = moved(pl, dx, dy);
  const fix = intoFabric(boxOf(layoutOutline(layout, next)), layout.widthMm);
  return withPlacement(layout, index, moved(next, fix.dx, fix.dy));
}

/** Giros permitidos neste risco (tecido com sentido: só 0). */
export const layoutRotations = (layout: Pick<MarkerLayout, "rotationMode" | "oneWay">): NestRotation[] => rotationsForMode(layout.rotationMode, layout.oneWay);

/** A peça girada cabe na largura do tecido? (aos 90° a peça comprida pode não caber) */
export function rotationFits(layout: MarkerLayout, index: number, by: 90 | 180): boolean {
  const pl = layout.placements[index];
  if (!pl) return false;
  const b = boxOf(layoutOutline(layout, pl));
  return by === 180 || b.maxX - b.minX <= layout.widthMm;
}

/**
 * Gira a peça em volta do meio dela, sem sair do tecido. Devolve o mesmo
 * risco quando o modo de giro não permite ou a peça girada não cabe na largura.
 */
export function rotatePlacement(layout: MarkerLayout, index: number, by: 90 | 180): MarkerLayout {
  const pl = layout.placements[index];
  if (!pl) return layout;
  const rotation = ((pl.rotation + by) % 360) as NestRotation;
  if (!layoutRotations(layout).includes(rotation) || !rotationFits(layout, index, by)) return layout;
  const [a, b, c, d] = pl.transform;
  const turned: MarkerPlacement["transform"] = by === 180 ? [-a, -b, -c, -d, 0, 0] : [-b, a, -d, c, 0, 0];
  const before = boxOf(layoutOutline(layout, pl));
  const after = boxOf(layoutOutline(layout, { ...pl, transform: turned }));
  const next = moved(
    { ...pl, rotation, transform: turned },
    (before.minX + before.maxX - after.minX - after.maxX) / 2,
    (before.minY + before.maxY - after.minY - after.maxY) / 2,
  );
  const fix = intoFabric(boxOf(layoutOutline(layout, next)), layout.widthMm);
  return withPlacement(layout, index, moved(next, fix.dx, fix.dy));
}

/**
 * Peças que se sobrepõem ou ficam mais perto que a folga do risco (a mesma
 * conta que `buildMarkerLayout` faz no servidor). Depois de mexer numa peça
 * só, passe o índice dela e os conflitos de antes: confere só ela.
 */
export function markerConflicts(layout: MarkerLayout, changed?: { index: number; before: MarkerConflicts }): MarkerConflicts {
  const outlines = layout.placements.map((pl) => layoutOutline(layout, pl));
  if (!changed) return overlappingPairs(outlines, layout.gapMm);
  const { index, before } = changed;
  return [...before.filter(([i, j]) => i !== index && j !== index), ...overlappingPairs(outlines, layout.gapMm, index)];
}

/** As posições como o servidor as confere (`buildMarkerLayout`): o risco guarda a transformação em lista. */
export function layoutPlacements(layout: Pick<MarkerLayout, "placements">): NestPlacement[] {
  return layout.placements.map(({ pieceId, copy, rotation, mirrored, transform: [a, b, c, d, tx, ty] }) => ({
    pieceId,
    copy,
    rotation,
    mirrored,
    transform: { a, b, c, d, tx, ty },
  }));
}

type Cell = { variant: Variant; x: number; y: number };

/** NFP já calculado por par de formas, enquanto as peças do risco forem as mesmas (o risco mexido divide a lista `pieces`). */
const caches = new WeakMap<MarkerLayout["pieces"], { gapMm: number; variants: Map<string, Variant>; nfps: Map<string, Path64> }>();

function cacheOf(layout: MarkerLayout) {
  let cache = caches.get(layout.pieces);
  if (!cache || cache.gapMm !== layout.gapMm) {
    cache = { gapMm: layout.gapMm, variants: new Map(), nfps: new Map() };
    caches.set(layout.pieces, cache);
  }
  return cache;
}

/**
 * Onde a peça pode ficar: os NFP das outras (as mesmas formas inchadas do
 * motor, com a folga) e o retângulo do tecido, na escala interna, para a
 * origem da peça.
 */
function obstacles(layout: MarkerLayout, index: number) {
  const cache = cacheOf(layout);
  const { inflate, tolerance } = inflation(layout.gapMm);
  const cell = (pl: MarkerPlacement): Cell => {
    const key = `${pl.pieceId}|${pl.rotation}`;
    let variant = cache.variants.get(key);
    if (!variant) {
      const [a, b, c, d] = pl.transform;
      const linear: Affine = { a, b, c, d, tx: 0, ty: 0 };
      variant = variantOf(pl.pieceId, layoutOutline(layout, { ...pl, transform: [1, 0, 0, 1, 0, 0] }), pl.rotation, linear, inflate, tolerance);
      cache.variants.set(key, variant);
    }
    return { variant, x: Math.round(pl.transform[4] * SCALE), y: Math.round(pl.transform[5] * SCALE) };
  };
  const me = cell(layout.placements[index]!);
  const v = me.variant;
  const others = layout.placements.flatMap((pl, i) => (i === index ? [] : [cell(pl)]));
  const nfpOf = (o: Cell): Path64 => {
    const key = `${o.variant.key}>${v.key}`;
    let nfp = cache.nfps.get(key);
    if (!nfp) {
      nfp = noFitPolygon(o.variant, v);
      cache.nfps.set(key, nfp);
    }
    return nfp.map((q) => ({ x: q.x + o.x, y: q.y + o.y }));
  };
  const W = Math.round(layout.widthMm * SCALE);
  const yMin = -v.minY;
  const yMax = W - v.maxY;
  return { me, v, others, nfpOf, xMin: -v.minX, yMin, yMax };
}

const distance2 = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/** Ponto da região livre mais perto de `p` (o próprio `p`, se já estiver livre). */
function nearestFree(p: { x: number; y: number }, fit: Path64, blocked: Paths64): { x: number; y: number } | null {
  const free = blocked.length ? difference([fit], union(blocked, FillRule.NonZero), FillRule.NonZero) : [fit];
  if (free.length === 0) return null;
  // Dentro de um número ímpar de contornos (de fora e buracos) = livre.
  let crossings = 0;
  let best: { x: number; y: number } | null = null;
  for (const ring of free) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      if (a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x)) crossings++;
      const len2 = distance2(a, b);
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len2));
      const q = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
      if (!best || distance2(p, q) < distance2(p, best)) best = q;
    }
  }
  return crossings % 2 === 1 ? p : best;
}

const place = (layout: MarkerLayout, index: number, me: Cell, to: { x: number; y: number }) => {
  if (to.x === me.x && to.y === me.y) return layout;
  const pl = layout.placements[index]!;
  return movePlacement(layout, index, to.x / SCALE - pl.transform[4], to.y / SCALE - pl.transform[5]);
};

/**
 * Leva a peça ao lugar livre mais perto de onde ela está (solta em cima de
 * outra, vai para o vão ao lado). Já livre, não mexe. null = não há lugar.
 */
export function freePlacement(layout: MarkerLayout, index: number): MarkerLayout | null {
  if (!layout.placements[index]) return null;
  const { me, v, others, nfpOf, xMin, yMin, yMax } = obstacles(layout, index);
  if (yMax < yMin) return null;
  // Depois da última peça sempre há lugar.
  const xMax = Math.max(me.x, ...others.map((o) => o.x + o.variant.maxX - v.minX)) + 1;
  // Só as vizinhas de uma janela em volta da peça (cada NFP novo custa dezenas de ms em peça curva). Um lugar
  // a menos de `reach` é o mais perto de todos; senão, a janela cresce até cobrir o risco.
  for (let reach = 100 * SCALE; ; reach *= 4) {
    const x0 = Math.max(xMin, me.x - reach);
    const x1 = Math.min(xMax, me.x + reach);
    const y0 = Math.max(yMin, Math.min(yMax, me.y - reach));
    const y1 = Math.min(yMax, Math.max(yMin, me.y + reach));
    const whole = x0 === xMin && x1 === xMax && y0 === yMin && y1 === yMax;
    const near = others.filter(
      ({ variant: b, x, y }) => x + b.maxX - v.minX > x0 && x + b.minX - v.maxX < x1 && y + b.maxY - v.minY > y0 && y + b.minY - v.maxY < y1,
    );
    const fit: Path64 = [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
    const to = x1 > x0 || y1 > y0 ? nearestFree(me, fit, near.map(nfpOf)) : null;
    if (to && (whole || distance2(me, to) <= reach * reach)) return place(layout, index, me, to);
    if (whole) return null;
  }
}

/** Entrada menor que isto numa vizinha é arredondamento: raspar nela não trava a peça (escala interna, 0,2 mm). */
const GRAZE = 2;

/**
 * Encosta a peça: desliza em linha reta até tocar a vizinha ou a borda do
 * tecido. Para a direita, para no fim do risco (nunca o alonga). Uma peça já
 * encostada, ou em cima de outra naquele sentido, não anda (use `freePlacement`).
 */
export function slidePlacement(layout: MarkerLayout, index: number, direction: SlideDirection): MarkerLayout {
  if (!layout.placements[index]) return layout;
  const { me, v, others, nfpOf, xMin, yMin, yMax } = obstacles(layout, index);
  const horizontal = direction === "left" || direction === "right";
  const sign = direction === "right" || direction === "down" ? 1 : -1;
  const end = Math.max(0, ...others.map((o) => o.x + o.variant.maxX)) - v.maxX;
  const limit = direction === "left" ? xMin : direction === "right" ? end : direction === "up" ? yMin : yMax;
  const from = horizontal ? me.x : me.y;
  const across = horizontal ? me.y : me.x;
  let travel = (limit - from) * sign;
  if (!(travel > 0)) return layout;

  // Só as vizinhas no corredor por onde a peça passa.
  const x0 = me.x + v.minX + (direction === "left" ? -travel : 0);
  const x1 = me.x + v.maxX + (direction === "right" ? travel : 0);
  const y0 = me.y + v.minY + (direction === "up" ? -travel : 0);
  const y1 = me.y + v.maxY + (direction === "down" ? travel : 0);
  for (const o of others) {
    const b = o.variant;
    if (o.x + b.maxX <= x0 || o.x + b.minX >= x1 || o.y + b.maxY <= y0 || o.y + b.minY >= y1) continue;
    for (const ring of inflatePaths([nfpOf(o)], -GRAZE, JoinType.Miter, EndType.Polygon, 2)) {
      // Onde a reta do deslize cruza o contorno proibido, medido no sentido do deslize.
      const cuts: number[] = [];
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i]!;
        const q = ring[(i + 1) % ring.length]!;
        const [pa, pf] = horizontal ? [p.y, p.x] : [p.x, p.y];
        const [qa, qf] = horizontal ? [q.y, q.x] : [q.x, q.y];
        if (pa > across === qa > across) continue;
        cuts.push((pf + ((across - pa) / (qa - pa)) * (qf - pf) - from) * sign);
      }
      cuts.sort((s, t) => s - t);
      // Os trechos proibidos são os pares [entra, sai]; o que já ficou para trás não conta.
      for (let i = 0; i + 1 < cuts.length; i += 2) if (cuts[i + 1]! > 0) travel = Math.min(travel, Math.max(0, cuts[i]!));
    }
  }
  travel = Math.floor(travel);
  if (travel <= 0) return layout;
  return place(layout, index, me, horizontal ? { x: me.x + sign * travel, y: me.y } : { x: me.x, y: me.y + sign * travel });
}
