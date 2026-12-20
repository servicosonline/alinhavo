import { polygonArea, type Point } from "@alinhavo/geometry";
import { EndType, FillRule, JoinType, difference, inflatePaths, union, type Path64, type Paths64 } from "clipper2-ts";
import { layoutEdges, layoutOutline, matchGaps, occupiedWidthMm, onFabric, type MarkerLayout, type MarkerPlacement } from "./layout";
import { copyKey, hasRepeat } from "./match";
import { SCALE, foldShift, inflation, noFitPolygon, rotationsForMode, variantOf, type Affine, type NestPlacement, type NestRotation, type Variant } from "./nest";
import { overlappingPairs } from "./overlap";
import { freeSpans, lastInPhase, nextInPhase, phaseGap, type Phase } from "./scan";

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
  const outlines = placements.map((pl) => layoutOutline(layout, pl));
  const length = Math.max(0, ...outlines.map((o) => boxOf(o).maxX));
  let area = 0;
  for (const pl of placements) {
    area += areas.get(pl.pieceId) ?? 0;
  }
  const efficiency = length > 0 ? area / (length * layout.widthMm) : 0;
  // Com peças sobrepostas a conta pode passar de 100%: fica em 1, e o conflito já impede de salvar.
  return { ...layout, placements, lengthMm: round1(length), usedWidthMm: occupiedWidthMm(outlines, layout), efficiency: Math.min(1, Math.round(efficiency * 1e5) / 1e5) };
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

/**
 * A peça de volta ao lugar permitido na largura: dentro do tecido ou, se é
 * meia peça na dobra do tubo, com a dobra exatamente na borda dela.
 */
function settle(layout: MarkerLayout, pl: MarkerPlacement): MarkerPlacement {
  const box = boxOf(layoutOutline(layout, pl));
  const fix = intoFabric(box, layout.widthMm);
  const fold = foldOf(layout, pl);
  if (!fold) return moved(pl, fix.dx, fix.dy);
  const [a, b, c, d, tx] = pl.transform;
  const outline = layout.pieces.find((p) => p.id === pl.pieceId)!.outline.map(([x, y]) => ({ x, y }));
  return { ...pl, transform: [a, b, c, d, tx + fix.dx, foldShift(fold, outline, { a, b, c, d, tx: 0, ty: 0 }, layout.widthMm)] };
}

function foldOf(layout: Pick<MarkerLayout, "pieces">, pl: MarkerPlacement): [Point, Point] | null {
  const f = layout.pieces.find((p) => p.id === pl.pieceId)?.fold;
  return f ? [{ x: f[0], y: f[1] }, { x: f[2], y: f[3] }] : null;
}

/** Desloca a peça (mm), sem deixar sair do tecido pelas bordas nem pelo começo (a da dobra do tubo só anda no comprimento). */
export function movePlacement(layout: MarkerLayout, index: number, dx: number, dy: number): MarkerLayout {
  const pl = layout.placements[index];
  if (!pl) return layout;
  return withPlacement(layout, index, settle(layout, moved(pl, dx, dy)));
}

/** Giros permitidos neste risco (tecido com sentido: só 0; com listra ou xadrez, nunca 90°). */
export const layoutRotations = (layout: Pick<MarkerLayout, "rotationMode" | "oneWay" | "repeat">): NestRotation[] =>
  rotationsForMode(layout.rotationMode, layout.oneWay).filter((r) => !hasRepeat(layout.repeat) || r === 0 || r === 180);

/** A peça girada cabe na largura do tecido? (aos 90° a peça comprida pode não caber) */
export function rotationFits(layout: MarkerLayout, index: number, by: 90 | 180): boolean {
  const pl = layout.placements[index];
  if (!pl || (by === 90 && foldOf(layout, pl))) return false;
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
  return withPlacement(layout, index, settle(layout, next));
}

/** O que a peça casa: a vizinha de referência e a repetição travada em cada sentido, mm (0 = livre). */
function matchOf(layout: MarkerLayout, index: number) {
  const pl = layout.placements[index];
  if (!pl || !layout.links?.length || !hasRepeat(layout.repeat)) return null;
  const me = copyKey(pl.pieceId, pl.copy);
  const byKey = new Map(layout.placements.map((p) => [copyKey(p.pieceId, p.copy), p]));
  for (const e of layoutEdges(layout)) {
    if (!e.binding || (e.a !== me && e.b !== me)) continue;
    const other = byKey.get(e.a === me ? e.b : e.a);
    if (!other) continue;
    const [mine, theirs] = e.a === me ? [e.link.a, e.link.b] : [e.link.b, e.link.a];
    return { other, target: onFabric(other, theirs), mine, warp: layout.repeat.warpMm, weft: layout.repeat.weftMm };
  }
  return null;
}

/** A repetição que a peça precisa respeitar ao andar, mm (0 = anda livre naquele sentido). */
export function matchStep(layout: MarkerLayout, index: number): { warp: number; weft: number } {
  const m = matchOf(layout, index);
  return { warp: m?.warp ?? 0, weft: m?.weft ?? 0 };
}

/**
 * Casa a peça de novo: põe no giro da vizinha com que ela casa e leva à
 * fase mais perto de onde está (pode cair em cima de outra: `markerConflicts`
 * acusa). Sem nada a casar, ou já casada, devolve o mesmo risco.
 */
export function matchPlacement(layout: MarkerLayout, index: number): MarkerLayout {
  const m = matchOf(layout, index);
  if (!m) return layout;
  const start = layout.placements[index]!;
  const base = start.rotation === m.other.rotation ? layout : rotatePlacement(layout, index, 180);
  const pl = base.placements[index]!;
  const at = onFabric(pl, m.mine);
  const box = boxOf(layoutOutline(base, pl));
  let dx = m.warp > 0 ? phaseGap(m.target.x - at.x, m.warp) : 0;
  let dy = m.weft > 0 ? phaseGap(m.target.y - at.y, m.weft) : 0;
  // Fora do tecido: a repetição seguinte para dentro.
  if (m.warp > 0 && box.minX + dx < 0) dx += Math.ceil(-(box.minX + dx) / m.warp) * m.warp;
  if (m.weft > 0 && box.minY + dy < 0) dy += Math.ceil(-(box.minY + dy) / m.weft) * m.weft;
  if (m.weft > 0 && box.maxY + dy > layout.widthMm) dy -= Math.ceil((box.maxY + dy - layout.widthMm) / m.weft) * m.weft;
  if (base === layout && Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return layout;
  return movePlacement(base, index, dx, dy);
}

/**
 * Anda com a peça como `movePlacement`, parando na fase mais perto em que
 * ela casa. Devolve o mesmo risco quando ela acaba onde já estava.
 */
export function moveMatched(layout: MarkerLayout, index: number, dx: number, dy: number): MarkerLayout {
  const next = matchPlacement(movePlacement(layout, index, dx, dy), index);
  const before = layout.placements[index]?.transform;
  const after = next.placements[index]?.transform;
  return before && after && before.every((v, i) => Math.abs(v - after[i]!) < 1e-6) ? layout : next;
}

/** Pares de posições que deviam casar a listra e não casam (impedem de salvar, como a sobreposição). */
export const matchConflicts = (layout: MarkerLayout): MarkerConflicts => matchGaps(layout).broken.map((g) => g.pair);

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
    const key = `${pl.pieceId}|${pl.rotation}${pl.mirrored ? "m" : ""}`;
    let variant = cache.variants.get(key);
    if (!variant) {
      const [a, b, c, d] = pl.transform;
      const linear: Affine = { a, b, c, d, tx: 0, ty: 0 };
      variant = variantOf(pl.pieceId, layoutOutline(layout, { ...pl, transform: [1, 0, 0, 1, 0, 0] }), pl.rotation, linear, inflate, tolerance, pl.mirrored);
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
  // Na dobra do tubo a peça não sai da borda.
  const onFold = foldOf(layout, layout.placements[index]!) !== null;
  const yMin = onFold ? me.y : -v.minY;
  const yMax = onFold ? me.y : W - v.maxY;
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
  const m = matchOf(layout, index);
  if (m || yMin === yMax) {
    return nearestOnLines(layout, matchPlacement(layout, index), index);
  }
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

/**
 * O mesmo, para a peça que só pode ficar em certas retas (a fase da listra,
 * a dobra do tubo): o lugar livre mais perto que ainda casa.
 */
function nearestOnLines(layout: MarkerLayout, matched: MarkerLayout, index: number): MarkerLayout | null {
  const { me, v, others, nfpOf, xMin, yMin, yMax } = obstacles(matched, index);
  const home = layout.placements[index]!;
  const from = { x: Math.round(home.transform[4] * SCALE), y: Math.round(home.transform[5] * SCALE) };
  if (matched.placements[index]!.rotation !== home.rotation) Object.assign(from, { x: me.x, y: me.y });
  const step = matchStep(matched, index);
  const phase = (mm: number, at: number): Phase | null => (mm > 0 ? { m: mm * SCALE, at: at * SCALE } : null);
  const [, , , , tx, ty] = matched.placements[index]!.transform;
  const px = phase(step.warp, tx);
  const py = phase(step.weft, ty);
  const blocked = others.map(nfpOf);
  const xMax = Math.max(from.x, me.x, ...others.map((o) => o.x + o.variant.maxX - v.minX)) + 2 * Math.ceil(px?.m ?? 1);
  let best: { x: number; y: number } | null = null;
  const consider = (q: { x: number; y: number }) => {
    if (!best || distance2(from, q) < distance2(from, best)) best = q;
  };
  /** Dentro do vão, o valor mais perto de `want` na fase pedida. */
  const inSpan = (s: { from: number; to: number }, want: number, p: Phase | null): number | null => {
    const near = Math.min(s.to, Math.max(s.from, want));
    if (!p) return near;
    const options = [nextInPhase(near, p), lastInPhase(near, p)].filter((q) => q >= s.from && q <= s.to);
    return options.length ? options.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a)) : null;
  };
  if (px && yMin < yMax) {
    for (let x = nextInPhase(xMin, px); x <= xMax; x = nextInPhase(x + 1, px)) {
      for (const s of freeSpans(blocked, x, "x", yMin, yMax)) {
        const y = inSpan(s, from.y, py);
        if (y !== null) consider({ x, y });
      }
    }
  } else {
    for (let y = py ? nextInPhase(yMin, py) : yMin; y <= yMax; y = py ? nextInPhase(y + 1, py) : yMax + 1) {
      for (const s of freeSpans(blocked, y, "y", xMin, xMax)) {
        const x = inSpan(s, from.x, px);
        if (x !== null) consider({ x, y });
      }
    }
  }
  if (!best) return null;
  return place(matched, index, me, best);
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
  // Casada, a peça anda de repetição em repetição: para antes de encostar, se preciso.
  const step = matchStep(layout, index);
  const unit = (horizontal ? step.warp : step.weft) * SCALE;
  travel = unit > 0 ? Math.round(Math.floor(travel / unit) * unit) : Math.floor(travel);
  if (travel <= 0) return layout;
  return place(layout, index, me, horizontal ? { x: me.x + sign * travel, y: me.y } : { x: me.x, y: me.y + sign * travel });
}
