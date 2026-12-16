import { remapFinishes } from "./finishes";
import { transformInternals } from "./internal";
import { segmentLengths, type BodyArm, type BodyLeg, type BodySide, type Finish, type PatternDocument, type Piece, type Seam, type Segment } from "./pattern";
import { distance, type Point } from "./polygon";

/**
 * Ferramentas de construção do molde (Fase 12.4): duplicar e espelhar uma
 * parte, e medir entre pontos e ao longo do contorno. Puras, como `edit.ts`.
 */

const round = (v: number) => Math.round(v * 10) / 10; // décimo de mm, como em edit.ts

function box(piece: Piece) {
  const pts: Point[] = Object.values(piece.points);
  for (const s of piece.outline) if (s.kind === "cubic") pts.push(s.c1, s.c2);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

// ---------------------------------------------------------------------------
// Duplicar
// ---------------------------------------------------------------------------

/**
 * Copia a parte com um id novo, à direita de todas as partes (ou deslocada
 * por `offset`, em mm). Leva tudo da parte (gradação, margens, dobra, piques, pences,
 * acabamentos, linhas internas e furos), menos as costuras, que são do
 * documento, e o vínculo dos piques com o outro lado da costura.
 */
export function duplicatePiece(doc: PatternDocument, pieceId: string, offset?: Point): { doc: PatternDocument; pieceId: string | null } {
  const piece = doc.pieces.find((p) => p.id === pieceId);
  if (!piece) return { doc, pieceId: null };
  // Sem deslocamento pedido: à direita de todas as partes, 5 cm depois da última.
  const b = box(piece);
  const right = Math.max(...doc.pieces.map((p) => box(p).maxX));
  const d = offset && Number.isFinite(offset.x) && Number.isFinite(offset.y) ? offset : { x: round(right + 50 - b.minX), y: 0 };
  const used = new Set(doc.pieces.map((p) => p.id));
  let id = `${piece.id}-copia`;
  for (let n = 2; used.has(id); n++) id = `${piece.id}-copia${n}`;

  const mv = (p: Point): Point => ({ x: round(p.x + d.x), y: round(p.y + d.y) });
  const points: Record<string, Point> = {};
  for (const [k, p] of Object.entries(piece.points)) points[k] = mv(p);
  const copy: Piece = {
    ...structuredClone(piece),
    id,
    name: `${piece.name} (cópia)`.slice(0, 80),
    points,
    outline: piece.outline.map((s): Segment => (s.kind === "cubic" ? { ...s, c1: mv(s.c1), c2: mv(s.c2) } : { ...s })),
  };
  if (piece.grainline) copy.grainline = { from: mv(piece.grainline.from), to: mv(piece.grainline.to) };
  if (copy.notches) copy.notches = copy.notches.map(({ pairOf: _pair, ...n }) => n);
  return { doc: { ...doc, pieces: [...doc.pieces, copy] }, pieceId: id };
}

// ---------------------------------------------------------------------------
// Espelhar
// ---------------------------------------------------------------------------

/**
 * Eixo do espelho: `vertical` troca a esquerda pela direita e `horizontal` o
 * alto pelo baixo (os dois pelo meio da caixa da parte); `{ segment }` espelha
 * pela reta de um segmento reto da própria parte (ele fica onde está).
 */
export type MirrorAxis = "vertical" | "horizontal" | { segment: number };

const otherSide = <T extends BodySide | BodyLeg | BodyArm>(s: T): T =>
  (s === "esquerda" ? "direita" : s === "direita" ? "esquerda" : s) as T;

/** Rotação de um retângulo espelhado por um eixo a `axisDeg` graus: continua "de pé" se estava. */
function mirroredRotation(rotation: number, axisDeg: number): number {
  let v = (((2 * axisDeg - rotation) % 180) + 180) % 180; // 0 … 180
  if (v > 90) v -= 180; // (−90, 90]
  if (Math.abs(rotation) > 90) v = v > 0 ? v - 180 : v + 180;
  return Math.round(v * 10) / 10 + 0;
}

/**
 * Espelha a parte no lugar, pelo eixo escolhido (`MirrorAxis`). O contorno passa
 * a andar ao contrário (para não virar do avesso), então o segmento i vira o
 * n − 1 − i: margens, dobra, piques e pences (t → 1 − t), acabamentos de
 * segmento e costuras acompanham; a costura com outra parte troca de sentido.
 * Gradação, fio, acabamentos de área, linhas internas e furos são espelhados.
 * No eixo vertical, a posição na Prova troca de lado (perna, braço, lado).
 * Segmento que não existe ou é curva: devolve o documento como está.
 */
export function mirrorPiece(doc: PatternDocument, pieceId: string, axis: MirrorAxis = "vertical"): PatternDocument {
  const piece = doc.pieces.find((p) => p.id === pieceId);
  if (!piece || piece.outline.length < 2) return doc;
  const n = piece.outline.length;
  const b = box(piece);
  // Reta do eixo: um ponto dela e a direção (unitária).
  let origin: Point;
  let u: Point;
  if (axis === "vertical") {
    origin = { x: (b.minX + b.maxX) / 2, y: 0 };
    u = { x: 0, y: 1 };
  } else if (axis === "horizontal") {
    origin = { x: 0, y: (b.minY + b.maxY) / 2 };
    u = { x: 1, y: 0 };
  } else {
    const seg = piece.outline[axis.segment];
    if (!seg || seg.kind !== "line") return doc;
    const a = piece.points[axis.segment === 0 ? piece.start : piece.outline[axis.segment - 1]!.to]!;
    const z = piece.points[seg.to]!;
    const len = Math.hypot(z.x - a.x, z.y - a.y);
    if (len < 1e-9) return doc;
    origin = a;
    u = { x: (z.x - a.x) / len, y: (z.y - a.y) / len };
  }
  const linearRaw = (v: Point): Point => {
    const d = 2 * (v.x * u.x + v.y * u.y);
    return { x: d * u.x - v.x, y: d * u.y - v.y };
  };
  const linear = (v: Point): Point => {
    const r = linearRaw(v);
    return { x: round(r.x) + 0, y: round(r.y) + 0 };
  };
  const reflect = (p: Point): Point => {
    const r = linearRaw({ x: p.x - origin.x, y: p.y - origin.y });
    return { x: round(origin.x + r.x) + 0, y: round(origin.y + r.y) + 0 };
  };
  const axisDeg = (Math.atan2(u.y, u.x) * 180) / Math.PI;
  const map = (i: number) => n - 1 - i;

  // Contorno ao contrário: começa no mesmo ponto e passa pelos outros na ordem inversa.
  const starts = piece.outline.map((_, i) => (i === 0 ? piece.start : piece.outline[i - 1]!.to));
  const outline: Segment[] = [];
  for (let j = 0; j < n; j++) {
    const i = map(j);
    const s = piece.outline[i]!;
    const to = starts[i]!;
    outline.push(s.kind === "cubic" ? { kind: "cubic", c1: reflect(s.c2), c2: reflect(s.c1), to } : { kind: "line", to });
  }

  const points: Record<string, Point> = {};
  for (const [k, p] of Object.entries(piece.points)) points[k] = reflect(p);

  let next: Piece = { ...piece, points, outline };
  if (piece.grainline) next.grainline = { from: reflect(piece.grainline.from), to: reflect(piece.grainline.to) };
  if (piece.grading) {
    const grading: NonNullable<Piece["grading"]> = {};
    for (const [pt, bySize] of Object.entries(piece.grading)) {
      grading[pt] = {};
      for (const [size, d] of Object.entries(bySize)) grading[pt]![size] = linear(d);
    }
    next.grading = grading;
  }
  if (piece.seamAllowanceByEdge) {
    const byEdge: Record<number, number> = {};
    for (const [k, v] of Object.entries(piece.seamAllowanceByEdge)) byEdge[map(Number(k))] = v;
    next.seamAllowanceByEdge = byEdge;
  }
  if (piece.fold !== undefined) next.fold = map(piece.fold);
  if (piece.notches) next.notches = piece.notches.map((x) => ({ ...x, segment: map(x.segment), t: round3(1 - x.t) }));
  if (piece.darts) next.darts = piece.darts.map((x) => ({ ...x, segment: map(x.segment), t: round3(1 - x.t) }));
  if (piece.finishes) {
    // Os de segmento trocam de índice (remapFinishes) e o trecho vira 1 − to … 1 − from; os de área espelham.
    const flipped: Finish[] = piece.finishes.map((f): Finish => {
      if ("anchor" in f) return { ...f, offset: linear(f.offset), rotation: mirroredRotation(f.rotation, axisDeg) };
      if ("from" in f) return { ...f, from: round3(1 - f.to), to: round3(1 - f.from) };
      return f;
    });
    next = remapFinishes({ ...next, finishes: flipped }, map);
  }
  next = transformInternals(next, linear);
  if (axis === "vertical" && piece.placement) {
    const pl = { ...piece.placement, side: otherSide(piece.placement.side) };
    if (pl.leg) pl.leg = otherSide(pl.leg);
    if (pl.arm) pl.arm = otherSide(pl.arm);
    next.placement = pl;
  }

  const seams = doc.seams.map((s): Seam => {
    const onA = s.a.piece === pieceId;
    const onB = s.b.piece === pieceId;
    if (!onA && !onB) return s;
    const out: Seam = { ...s };
    if (onA) out.a = { ...s.a, segment: map(s.a.segment) };
    if (onB) out.b = { ...s.b, segment: map(s.b.segment) };
    // Só um dos lados passou a andar ao contrário: o sentido da costura troca.
    if (onA !== onB) out.direction = s.direction === "opposite" ? "same" : "opposite";
    return out;
  });

  return { ...doc, pieces: doc.pieces.map((p) => (p.id === pieceId ? next : p)), seams };
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

// ---------------------------------------------------------------------------
// Medir
// ---------------------------------------------------------------------------

export type StraightMeasure = { distance: number; dx: number; dy: number };

/** Distância em linha reta entre dois pontos (de qualquer parte), com ΔX e ΔY, em mm. */
export function straightMeasure(a: Point, b: Point): StraightMeasure {
  return { distance: distance(a, b), dx: Math.abs(b.x - a.x), dy: Math.abs(b.y - a.y) };
}

/**
 * Comprimento pelo contorno entre dois pontos da mesma parte, nos dois
 * caminhos: `forward` segue o sentido do contorno de `from` até `to`, e
 * `backward` é o outro lado (o perímetro menos `forward`). Curvas medidas
 * pela curva. Passe a parte já no tamanho (`pieceAtSize`) para medir outro
 * tamanho. null se um dos pontos não está no contorno ou se são o mesmo.
 */
export function outlineMeasure(piece: Piece, fromId: string, toId: string): { forward: number; backward: number } | null {
  if (fromId === toId) return null;
  const order = [piece.start, ...piece.outline.slice(0, -1).map((s) => s.to)];
  const i = order.indexOf(fromId);
  const j = order.indexOf(toId);
  if (i < 0 || j < 0) return null;
  const lengths = segmentLengths(piece);
  const total = lengths.reduce((s, l) => s + l, 0);
  let forward = 0;
  for (let k = i; k !== j; k = (k + 1) % lengths.length) forward += lengths[k]!;
  return { forward, backward: total - forward };
}
