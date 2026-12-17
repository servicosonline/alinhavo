import { cubicPoint, type Cubic } from "./bezier";
import { segmentStart, splitSegment } from "./edit";
import { anchorAt } from "./internal-edit";
import { transformInternals, type AnchoredPoint, type Hole, type InternalLine } from "./internal";
import type { Dart, Notch } from "./notches-darts";
import { flattenOutline, segmentLengths, type Finish, type PatternDocument, type Piece, type Seam, type SeamEdge, type Segment } from "./pattern";
import { addSeam } from "./seams";
import { polygonArea, signedArea, type Point } from "./polygon";

/**
 * Cortar e juntar partes (Fase 12.6).
 *
 * Cortar divide uma parte por uma reta entre dois lugares do contorno (o
 * recorte do pala, a vista da frente) e costura as duas metades pela borda
 * nova. Juntar faz o contrário: une duas partes por uma costura entre elas.
 * As duas levam as costuras, os acabamentos, os piques, as pences, a dobra, o
 * fio e a gradação; o que não dá para levar com segurança sai com um aviso.
 * Puras, como `edit.ts`.
 */

const round = (v: number) => Math.round(v * 10) / 10 + 0;
/** Medida em mm escrita em cm com vírgula, como a tela (o pacote não importa `units.ts` do app). */
const cmText = (mm: number) => String(Math.round(mm) / 10).replace(".", ",");
const round3 = (v: number) => Math.round(v * 1000) / 1000 + 0;

/** Lugar no contorno: o segmento e o parâmetro da curva (0 = onde ele começa, 1 = onde termina). */
export type ContourPosition = { segment: number; t: number };

export type CutResult = {
  doc: PatternDocument;
  /** As duas partes que saíram (a primeira fica com o id da original). Null quando o corte foi recusado. */
  pieces: [string, string] | null;
  /** A costura nova entre as duas metades. */
  seamId: string | null;
  /** O que não foi levado (costura no segmento cortado, zíper no meio do corte…). */
  warnings: string[];
  /** Por que o corte foi recusado. */
  error?: string;
};

export type JoinResult = { doc: PatternDocument; pieceId: string | null; warnings: string[]; error?: string };

/** Abaixo disso (mm) a ponta do corte encosta no ponto do contorno, em vez de criar um segmento minúsculo. */
export const CUT_SNAP_MM = 1;
/** Diferença máxima (mm) entre as duas bordas da costura para juntar as partes. */
export const JOIN_TOLERANCE_MM = 1;
/** Área mínima (mm²) de cada metade do corte. */
const MIN_HALF_AREA = 100;

// ---------------------------------------------------------------------------
// Auxiliares de geometria
// ---------------------------------------------------------------------------

function segmentCubic(piece: Piece, index: number): Cubic | null {
  const seg = piece.outline[index];
  if (!seg || seg.kind !== "cubic") return null;
  return { p0: piece.points[segmentStart(piece, index)]!, c1: seg.c1, c2: seg.c2, p3: piece.points[seg.to]! };
}

/** Ponto do segmento no parâmetro t. */
function pointAtParam(piece: Piece, index: number, t: number): Point {
  const cubic = segmentCubic(piece, index);
  if (cubic) return cubicPoint(cubic, t);
  const a = piece.points[segmentStart(piece, index)]!;
  const b = piece.points[piece.outline[index]!.to]!;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Parâmetro do segmento mais perto de `p` (exato na reta; amostragem e refino na curva). */
export function nearestParam(piece: Piece, index: number, p: Point): number {
  const seg = piece.outline[index];
  if (!seg) return 0;
  if (seg.kind === "line") {
    const a = piece.points[segmentStart(piece, index)]!;
    const b = piece.points[seg.to]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-12) return 0;
    return Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  }
  const cubic = segmentCubic(piece, index)!;
  const d2 = (t: number) => {
    const q = cubicPoint(cubic, t);
    return (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
  };
  let best = 0;
  let bestD = Infinity;
  const N = 64;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const d = d2(t);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  // Refino por seção áurea no intervalo vizinho.
  let lo = Math.max(0, best - 1 / N);
  let hi = Math.min(1, best + 1 / N);
  const g = (Math.sqrt(5) - 1) / 2;
  for (let k = 0; k < 40; k++) {
    const m1 = hi - g * (hi - lo);
    const m2 = lo + g * (hi - lo);
    if (d2(m1) < d2(m2)) hi = m2;
    else lo = m1;
  }
  return (lo + hi) / 2;
}

function pointInPolygon(p: Point, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function distanceToPolygon(p: Point, poly: readonly Point[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const u = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(a.x + dx * u - p.x, a.y + dy * u - p.y));
  }
  return best;
}

function uniqueId(used: Set<string>, base: string): string {
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

function anchoredPos(piece: Piece, a: AnchoredPoint): Point | null {
  const base = piece.points[a.anchor];
  return base ? { x: base.x + a.offset.x, y: base.y + a.offset.y } : null;
}

/** Prende de novo ao ponto mais perto da parte quando o ponto de antes não está nela. */
function reanchor(piece: Piece, a: AnchoredPoint, pos: Point): AnchoredPoint {
  if (piece.points[a.anchor]) return a;
  return anchorAt(piece, pos) ?? a;
}

// ---------------------------------------------------------------------------
// Cortar
// ---------------------------------------------------------------------------

/** Pedaços de um segmento depois de dividido: índice novo e o trecho [de, até) em fração do comprimento. */
type Sub = { index: number; from: number; to: number };

/** O que mora num segmento e precisa ser redistribuído quando ele é dividido. */
type SegmentStuff = {
  notches: Notch[];
  darts: Dart[];
  finishes: Finish[];
  fold: boolean;
  allowance?: number;
};

function sliceStuff(stuff: Map<number, SegmentStuff>, subsOf: Map<number, Sub[]>, warnings: string[], pieceName: string) {
  const notches: Notch[] = [];
  const darts: Dart[] = [];
  const finishes: Finish[] = [];
  const fold = new Set<number>();
  const allowance: Record<number, number> = {};
  const usedFinish = new Set<string>();
  for (const s of stuff.values()) for (const f of s.finishes) usedFinish.add(f.id);

  for (const [old, s] of stuff) {
    const subs = subsOf.get(old) ?? [{ index: old, from: 0, to: 1 }];
    const local = (sub: Sub, t: number) => (t - sub.from) / (sub.to - sub.from);
    const subAt = (t: number) => subs.find((x, i) => t >= x.from && (t < x.to || i === subs.length - 1))!;
    for (const sub of subs) {
      if (s.fold) fold.add(sub.index);
      if (s.allowance !== undefined) allowance[sub.index] = s.allowance;
    }
    for (const n of s.notches) {
      const sub = subAt(n.t);
      const t = local(sub, n.t);
      if (t < 0.02 || t > 0.98) {
        warnings.push(`${pieceName}: o pique ${n.label ?? n.id} caía em cima do corte e saiu.`);
        continue;
      }
      notches.push({ ...n, segment: sub.index, t: round3(t) });
    }
    for (const d of s.darts) {
      const sub = subAt(d.t);
      const t = local(sub, d.t);
      if (t < 0.05 || t > 0.95) {
        warnings.push(`${pieceName}: a pence ${d.id} caía em cima do corte e saiu.`);
        continue;
      }
      darts.push({ ...d, segment: sub.index, t: round3(t) });
    }
    for (const f of s.finishes) {
      if (!("segment" in f)) continue;
      if (!("from" in f)) {
        // Pesponto: o segmento inteiro; cada pedaço leva o seu.
        subs.forEach((sub, i) => {
          const id = i === 0 ? f.id : uniqueId(usedFinish, `${f.id}-`);
          usedFinish.add(id);
          finishes.push({ ...f, id, segment: sub.index });
        });
        continue;
      }
      const pieces = subs.filter((sub) => f.to > sub.from && f.from < sub.to);
      if (pieces.length > 1 && f.kind === "ziper") {
        warnings.push(`${pieceName}: o zíper passava pelo corte e saiu (um zíper não atravessa costura).`);
        continue;
      }
      pieces.forEach((sub, i) => {
        const from = round3(Math.max(0, local(sub, Math.max(f.from, sub.from))));
        const to = round3(Math.min(1, local(sub, Math.min(f.to, sub.to))));
        if (to - from < 0.01) return;
        const id = i === 0 ? f.id : uniqueId(usedFinish, `${f.id}-`);
        usedFinish.add(id);
        finishes.push({ ...f, id, segment: sub.index, from, to });
      });
    }
  }
  return { notches, darts, finishes, fold, allowance };
}

/** Normaliza a ponta do corte: perto de um ponto do contorno, usa o ponto. */
function snapPosition(piece: Piece, pos: ContourPosition): ContourPosition {
  const len = segmentLengths(piece)[pos.segment] ?? 0;
  if (pos.t * len < CUT_SNAP_MM) return { segment: pos.segment, t: 0 };
  if ((1 - pos.t) * len < CUT_SNAP_MM) return { segment: pos.segment, t: 1 };
  return pos;
}

/**
 * Divide o contorno nos lugares dados, levando o que mora em cada segmento
 * (piques, pences, acabamentos de borda, margem) para o pedaço certo pela
 * fração do comprimento. A dobra dividida em mais de um pedaço volta em
 * `folds` (quem chama decide); com um pedaço só, fica na parte. Costuras nos
 * segmentos divididos se desfazem (com aviso). `ids` são os pontos de cada
 * lugar, na ordem pedida (perto de um ponto do contorno, o próprio ponto).
 */
export function splitContour(
  doc: PatternDocument,
  pieceId: string,
  positions: readonly ContourPosition[],
): { doc: PatternDocument; piece: Piece; ids: string[]; folds: Set<number>; warnings: string[] } | { error: string } {
  const original = doc.pieces.find((p) => p.id === pieceId);
  if (!original) return { error: "A parte não existe." };
  const n0 = original.outline.length;
  const norm = (p: ContourPosition): ContourPosition => {
    const s = snapPosition(original, p);
    return s.t === 1 ? { segment: (s.segment + 1) % n0, t: 0 } : s;
  };
  const places = positions.map(norm);
  const warnings: string[] = [];
  const pieceName = original.name || original.id;

  const stuff = new Map<number, SegmentStuff>();
  for (let i = 0; i < n0; i++) {
    stuff.set(i, {
      notches: (original.notches ?? []).filter((x) => x.segment === i),
      darts: (original.darts ?? []).filter((x) => x.segment === i),
      finishes: (original.finishes ?? []).filter((f) => "segment" in f && f.segment === i),
      fold: original.fold === i,
      allowance: original.seamAllowanceByEdge?.[i],
    });
  }
  const stripped: Piece = { ...original };
  delete stripped.notches;
  delete stripped.darts;
  delete stripped.fold;
  delete stripped.seamAllowanceByEdge;
  const anchored = (original.finishes ?? []).filter((f) => !("segment" in f));
  if (anchored.length) stripped.finishes = anchored;
  else delete stripped.finishes;
  let work: PatternDocument = { ...doc, pieces: doc.pieces.map((p) => (p.id === pieceId ? stripped : p)) };

  // Divide do fim para o começo: os índices de antes não mudam.
  const key = (p: ContourPosition) => `${p.segment}:${p.t}`;
  const splits = [...new Map(places.filter((p) => p.t > 0).map((p) => [key(p), p])).values()].sort((x, y) => y.segment - x.segment || y.t - x.t);
  const upper = new Map<number, number>();
  const idOf = new Map<string, string>();
  for (const p of splits) {
    const top = upper.get(p.segment) ?? 1;
    const r = splitSegment(work, pieceId, p.segment, p.t / top);
    if (!r.pointId) return { error: "Não deu para dividir o contorno." };
    work = r.doc;
    idOf.set(key(p), r.pointId);
    upper.set(p.segment, p.t);
  }
  if (work.seams.length < doc.seams.length) warnings.push(`${pieceName}: a costura do segmento dividido se desfez. Para costurar de novo, divida a borda da outra parte na mesma medida (inserir ponto) e costure pedaço com pedaço.`);
  const split = work.pieces.find((p) => p.id === pieceId)!;
  const lens = segmentLengths(split);

  const subsOf = new Map<number, Sub[]>();
  for (let i = 0; i < n0; i++) {
    const before = splits.filter((p) => p.segment < i).length;
    const parts = 1 + splits.filter((p) => p.segment === i).length;
    const idx = i + before;
    const pieceLens = Array.from({ length: parts }, (_, k) => lens[idx + k]!);
    const total = pieceLens.reduce((sum, v) => sum + v, 0) || 1;
    const subs: Sub[] = [];
    let acc = 0;
    pieceLens.forEach((l, k) => {
      subs.push({ index: idx + k, from: acc / total, to: k === parts - 1 ? 1 : (acc + l) / total });
      acc += l;
    });
    subsOf.set(i, subs);
  }
  const sliced = sliceStuff(stuff, subsOf, warnings, pieceName);
  const piece: Piece = { ...split };
  if (sliced.notches.length) piece.notches = sliced.notches;
  if (sliced.darts.length) piece.darts = sliced.darts;
  const finishes = [...anchored, ...sliced.finishes];
  if (finishes.length) piece.finishes = finishes;
  if (Object.keys(sliced.allowance).length) piece.seamAllowanceByEdge = sliced.allowance;
  if (sliced.fold.size === 1) piece.fold = [...sliced.fold][0]!;
  const ids = places.map((p) => (p.t > 0 ? idOf.get(key(p))! : segmentStart(original, p.segment)));
  return { doc: { ...work, pieces: work.pieces.map((p) => (p.id === pieceId ? piece : p)) }, piece, ids, folds: sliced.fold, warnings };
}

/**
 * Corta a parte pela reta entre dois lugares do contorno. A primeira parte que
 * sai (de `a` até `b` pelo contorno) fica com o id da original; a segunda ganha
 * um id novo. As duas ficam no mesmo lugar, costuradas pela borda nova.
 */
export function cutPiece(doc: PatternDocument, pieceId: string, a: ContourPosition, b: ContourPosition, dropLineId?: string): CutResult {
  const refuse = (error: string): CutResult => ({ doc, pieces: null, seamId: null, warnings: [], error });
  const original = doc.pieces.find((p) => p.id === pieceId);
  if (!original) return refuse("A parte não existe.");
  const n0 = original.outline.length;
  const valid = (p: ContourPosition) => Number.isInteger(p.segment) && p.segment >= 0 && p.segment < n0 && p.t >= 0 && p.t <= 1;
  if (!valid(a) || !valid(b)) return refuse("O corte precisa começar e terminar no contorno da parte.");

  // Ponta no fim de um segmento = começo do seguinte (um lugar só para cada ponto).
  const norm = (p: ContourPosition): ContourPosition => {
    const s = snapPosition(original, p);
    return s.t === 1 ? { segment: (s.segment + 1) % n0, t: 0 } : s;
  };
  let pa = norm(a);
  let pb = norm(b);
  if (pa.segment > pb.segment || (pa.segment === pb.segment && pa.t > pb.t)) [pa, pb] = [pb, pa];
  if (pa.segment === pb.segment && Math.abs(pa.t - pb.t) < 1e-9) return refuse("As duas pontas do corte estão no mesmo lugar.");
  if (pa.segment === pb.segment && original.outline[pa.segment]!.kind === "line") {
    return refuse("As duas pontas estão na mesma borda reta: o corte passaria por cima dela.");
  }

  // A reta do corte precisa ficar dentro da parte.
  const posA = pointAtParam(original, pa.segment, pa.t);
  const posB = pointAtParam(original, pb.segment, pb.t);
  const poly = flattenOutline(original, 0.2).polygon;
  for (let k = 1; k < 40; k++) {
    const q = { x: posA.x + ((posB.x - posA.x) * k) / 40, y: posA.y + ((posB.y - posA.y) * k) / 40 };
    if (!pointInPolygon(q, poly) && distanceToPolygon(q, poly) > 0.5) return refuse("A reta do corte sai da parte: escolha duas pontas que se enxerguem por dentro.");
  }

  const warnings: string[] = [];
  const pieceName = original.name || original.id;

  const r = splitContour(doc, pieceId, [pa, pb]);
  if ("error" in r) return refuse(r.error);
  warnings.push(...r.warnings);
  const work = r.doc;
  const split = r.piece;
  const [idA, idB] = r.ids as [string, string];
  const sliced = {
    notches: split.notches ?? [],
    darts: split.darts ?? [],
    finishes: (split.finishes ?? []).filter((f) => "segment" in f),
    fold: r.folds,
    allowance: split.seamAllowanceByEdge ?? {},
  };
  const anchoredFinishes = (split.finishes ?? []).filter((f) => !("segment" in f));
  const stripped: Piece = { ...split };
  delete stripped.notches;
  delete stripped.darts;
  delete stripped.finishes;
  delete stripped.fold;
  delete stripped.seamAllowanceByEdge;

  // 3. As duas metades.
  const n = split.outline.length;
  const starts = split.outline.map((_, i) => segmentStart(split, i));
  const idxA = starts.indexOf(idA);
  const idxB = starts.indexOf(idB);
  if (idxA < 0 || idxB < 0) return refuse("Não deu para achar as pontas do corte no contorno.");
  const count1 = (idxB - idxA + n) % n;
  const count2 = n - count1;

  const usedPieceIds = new Set(doc.pieces.map((p) => p.id));
  const id2 = uniqueId(usedPieceIds, `${pieceId}-2`);
  const baseName = original.name.replace(/ \(parte \d+\)$/, "");

  const build = (first: number, count: number, startId: string, id: string, name: string) => {
    const map = (s: number) => {
      const k = (s - first + n) % n;
      return k < count ? k : null;
    };
    const outline: Segment[] = [];
    for (let k = 0; k < count; k++) outline.push(split.outline[(first + k) % n]!);
    outline.push({ kind: "line", to: startId });
    const used = new Set([startId, ...outline.map((s) => s.to)]);
    const points: Record<string, Point> = {};
    for (const k of used) points[k] = split.points[k]!;
    const piece: Piece = { ...stripped, id, name, points, start: startId, outline };
    delete piece.grading;
    delete piece.lines;
    delete piece.holes;
    if (split.grading) {
      const grading: NonNullable<Piece["grading"]> = {};
      for (const k of used) if (split.grading[k]) grading[k] = split.grading[k]!;
      if (Object.keys(grading).length) piece.grading = grading;
    }
    const allowance: Record<number, number> = {};
    for (const [k, v] of Object.entries(sliced.allowance)) {
      const m = map(Number(k));
      if (m !== null) allowance[m] = v;
    }
    if (Object.keys(allowance).length) piece.seamAllowanceByEdge = allowance;
    const folds = [...sliced.fold].map(map).filter((x): x is number => x !== null);
    if (folds.length) piece.fold = folds[0];
    const notches = sliced.notches.flatMap((x) => {
      const m = map(x.segment);
      return m === null ? [] : [{ ...x, segment: m }];
    });
    if (notches.length) piece.notches = notches;
    const darts = sliced.darts.flatMap((x) => {
      const m = map(x.segment);
      return m === null ? [] : [{ ...x, segment: m }];
    });
    if (darts.length) piece.darts = darts;
    const segFinishes = sliced.finishes.flatMap((f) => {
      if (!("segment" in f)) return [];
      const m = map(f.segment);
      return m === null ? [] : [{ ...f, segment: m }];
    });
    if (segFinishes.length) piece.finishes = segFinishes;
    return { piece, map };
  };

  const h1 = build(idxA, count1, idA, pieceId, `${baseName} (parte 1)`);
  const h2 = build(idxB, count2, idB, id2, `${baseName} (parte 2)`);
  if (count1 === 1 && h1.piece.outline[0]!.kind === "line") return refuse("O corte passaria por cima de uma borda.");
  if (count2 === 1 && h2.piece.outline[0]!.kind === "line") return refuse("O corte passaria por cima de uma borda.");
  const poly1 = flattenOutline(h1.piece, 0.2).polygon;
  const poly2 = flattenOutline(h2.piece, 0.2).polygon;
  if (polygonArea(poly1) < MIN_HALF_AREA || polygonArea(poly2) < MIN_HALF_AREA) return refuse("Uma das metades ficaria pequena demais.");

  // 4. O que é preso a ponto vai para a metade onde está.
  const halfOf = (pos: Point) => (pointInPolygon(pos, poly1) ? 0 : pointInPolygon(pos, poly2) ? 1 : distanceToPolygon(pos, poly1) <= distanceToPolygon(pos, poly2) ? 0 : 1);
  const halves = [h1.piece, h2.piece];
  for (const f of anchoredFinishes) {
    if (!("anchor" in f)) continue;
    const pos = anchoredPos(split, f);
    if (!pos) continue;
    const h = halves[halfOf(pos)]!;
    const at = reanchor(h, f, pos);
    h.finishes = [...(h.finishes ?? []), { ...f, anchor: at.anchor, offset: at.offset }];
  }
  for (const l of split.lines ?? []) {
    if (l.id === dropLineId) continue;
    const from = anchoredPos(split, l.from);
    const to = anchoredPos(split, l.to);
    if (!from || !to) continue;
    const h = halves[halfOf({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 })]!;
    const line: InternalLine = { ...l, from: reanchor(h, l.from, from), to: reanchor(h, l.to, to) };
    h.lines = [...(h.lines ?? []), line];
  }
  for (const hole of split.holes ?? []) {
    const pos = anchoredPos(split, hole);
    if (!pos) continue;
    const h = halves[halfOf(pos)]!;
    const at = reanchor(h, hole, pos);
    const next: Hole = { ...hole, anchor: at.anchor, offset: at.offset };
    h.holes = [...(h.holes ?? []), next];
  }
  if (original.placement) warnings.push("As duas metades ficaram com a mesma posição na Prova: confira a altura de referência de cada uma.");

  // 5. Costuras e vínculos de pique passam para a metade certa.
  const movedNotches = new Set((h2.piece.notches ?? []).map((x) => x.id));
  const moveEdge = (e: SeamEdge): SeamEdge => {
    if (e.piece !== pieceId) return e;
    const m1 = h1.map(e.segment);
    if (m1 !== null) return { piece: pieceId, segment: m1 };
    return { piece: id2, segment: h2.map(e.segment)! };
  };
  const seams: Seam[] = work.seams.map((s) => ({ ...s, a: moveEdge(s.a), b: moveEdge(s.b) }));
  const fixPair = (p: Piece): Piece => {
    if (!p.notches?.some((x) => x.pairOf?.piece === pieceId && movedNotches.has(x.pairOf.notch))) return p;
    return {
      ...p,
      notches: p.notches.map((x) => (x.pairOf?.piece === pieceId && movedNotches.has(x.pairOf.notch) ? { ...x, pairOf: { piece: id2, notch: x.pairOf.notch } } : x)),
    };
  };
  const pieces: Piece[] = [];
  for (const p of work.pieces) {
    if (p.id === pieceId) pieces.push(fixPair(h1.piece), fixPair(h2.piece));
    else pieces.push(fixPair(p));
  }
  const joined = addSeam({ ...work, pieces, seams }, { piece: pieceId, segment: count1 }, { piece: id2, segment: count2 }, "opposite");
  return { doc: joined.doc, pieces: [pieceId, id2], seamId: joined.seamId, warnings };
}

/**
 * Corta a parte por uma linha interna reta: a reta dela, prolongada até o
 * contorno pelos dois lados (a modelista não precisa acertar a borda). A linha
 * usada some (vira a borda nova).
 */
export function cutPieceByLine(doc: PatternDocument, pieceId: string, lineId: string): CutResult {
  const refuse = (error: string): CutResult => ({ doc, pieces: null, seamId: null, warnings: [], error });
  const piece = doc.pieces.find((p) => p.id === pieceId);
  const line = piece?.lines?.find((l) => l.id === lineId);
  if (!piece || !line) return refuse("A linha não existe.");
  if (line.c1 || line.c2) return refuse("Por enquanto o corte é só por linha reta.");
  const from = anchoredPos(piece, line.from);
  const to = anchoredPos(piece, line.to);
  if (!from || !to) return refuse("A linha não está presa à parte.");
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.hypot(dx, dy) < 1) return refuse("A linha é curta demais para cortar.");

  const { polygon, edgeSegment } = flattenOutline(piece, 0.05);
  // Encontros da reta (infinita) com o contorno: s = posição ao longo da linha (0 em from, 1 em to).
  const hits: { s: number; p: Point; segment: number }[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const s = ((a.x - from.x) * ey - (a.y - from.y) * ex) / den;
    const u = ((a.x - from.x) * dy - (a.y - from.y) * dx) / den;
    if (u < 0 || u >= 1) continue;
    hits.push({ s, p: { x: from.x + dx * s, y: from.y + dy * s }, segment: edgeSegment[i] ?? edgeSegment.at(-1)! });
  }
  const below = hits.filter((h) => h.s < 0.5).sort((x, y) => y.s - x.s)[0];
  const above = hits.filter((h) => h.s >= 0.5).sort((x, y) => x.s - y.s)[0];
  if (!below || !above) return refuse("A reta da linha não atravessa a parte de borda a borda.");
  const mid = { x: (below.p.x + above.p.x) / 2, y: (below.p.y + above.p.y) / 2 };
  if (!pointInPolygon(mid, polygon)) return refuse("A linha precisa passar por dentro da parte.");
  const pos = (h: { p: Point; segment: number }): ContourPosition => ({ segment: h.segment, t: nearestParam(piece, h.segment, h.p) });
  return cutPiece(doc, pieceId, pos(below), pos(above), lineId);
}

// ---------------------------------------------------------------------------
// Juntar
// ---------------------------------------------------------------------------

/**
 * Junta as duas partes de uma costura numa só: a segunda é girada e levada até
 * a borda da primeira, e a costura some. Recusa quando as bordas não têm o
 * mesmo comprimento, quando a costura tem embebimento ou é de sentido igual,
 * quando as duas têm dobra ou quando só uma é de cortar par.
 */
export function joinPieces(doc: PatternDocument, seamId: string): JoinResult {
  const refuse = (error: string): JoinResult => ({ doc, pieceId: null, warnings: [], error });
  const seam = doc.seams.find((s) => s.id === seamId);
  if (!seam) return refuse("A costura não existe.");
  if (seam.a.piece === seam.b.piece) return refuse("A costura é da parte com ela mesma: não há o que juntar.");
  if (seam.direction !== "opposite") return refuse("Só dá para juntar uma costura de sentido oposto (vire o sentido ou espelhe uma das partes antes).");
  if (seam.ease) return refuse("A costura tem embebimento: tire o embebimento antes de juntar.");
  const A = doc.pieces.find((p) => p.id === seam.a.piece);
  const B = doc.pieces.find((p) => p.id === seam.b.piece);
  if (!A || !B) return refuse("Uma das partes não existe.");
  if (!!A.cutPair !== !!B.cutPair) return refuse("Só uma das partes é de cortar par: deixe as duas iguais antes de juntar.");
  const winding = (p: Piece) => Math.sign(signedArea(flattenOutline(p, 0.5).polygon));
  if (winding(A) !== winding(B)) return refuse("As duas partes estão desenhadas em sentidos contrários: espelhe uma delas antes de juntar.");
  const sa = seam.a.segment;
  const sb = seam.b.segment;
  const la = segmentLengths(A)[sa]!;
  const lb = segmentLengths(B)[sb]!;
  if (Math.abs(la - lb) > JOIN_TOLERANCE_MM) {
    return refuse(`As duas bordas têm comprimentos diferentes (${cmText(la)} e ${cmText(lb)} cm): acerte antes de juntar.`);
  }
  const warnings: string[] = [];
  const na = A.outline.length;
  const nb = B.outline.length;
  const a0 = segmentStart(A, sa);
  const a1 = A.outline[sa]!.to;
  const b0 = segmentStart(B, sb);
  const b1 = B.outline[sb]!.to;
  const PA0 = A.points[a0]!;
  const PA1 = A.points[a1]!;
  const PB0 = B.points[b0]!;
  const PB1 = B.points[b1]!;
  // B0 vai para A1 e B1 para A0 (sentido oposto).
  const angA = Math.atan2(PA0.y - PA1.y, PA0.x - PA1.x);
  const angB = Math.atan2(PB1.y - PB0.y, PB1.x - PB0.x);
  const theta = angA - angB;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const rotRaw = (v: Point): Point => ({ x: v.x * cos - v.y * sin, y: v.x * sin + v.y * cos });
  const rot = (v: Point): Point => {
    const r = rotRaw(v);
    return { x: round(r.x), y: round(r.y) };
  };
  const move = (p: Point): Point => {
    const r = rotRaw({ x: p.x - PB0.x, y: p.y - PB0.y });
    return { x: round(PA1.x + r.x), y: round(PA1.y + r.y) };
  };
  const thetaDeg = (theta * 180) / Math.PI;

  // Ids dos pontos de B: as pontas da costura viram as de A; os outros, se repetem, ganham id novo.
  const usedPts = new Set(Object.keys(A.points));
  const rename = new Map<string, string>([
    [b0, a1],
    [b1, a0],
  ]);
  for (const k of Object.keys(B.points)) {
    if (rename.has(k)) continue;
    const id = usedPts.has(k) ? uniqueId(usedPts, `${k}b`) : k;
    usedPts.add(id);
    rename.set(k, id);
  }
  const rn = (k: string) => rename.get(k) ?? k;

  const mapA = (s: number) => (s === sa ? null : (s - (sa + 1) + na) % na);
  const mapB = (s: number) => (s === sb ? null : na - 1 + ((s - (sb + 1) + nb) % nb));

  const outline: Segment[] = [];
  for (let k = 1; k < na; k++) outline.push(A.outline[(sa + k) % na]!);
  for (let k = 1; k < nb; k++) {
    const s = B.outline[(sb + k) % nb]!;
    outline.push(s.kind === "cubic" ? { kind: "cubic", c1: move(s.c1), c2: move(s.c2), to: rn(s.to) } : { kind: "line", to: rn(s.to) });
  }

  const points: Record<string, Point> = { ...A.points };
  for (const [k, p] of Object.entries(B.points)) if (k !== b0 && k !== b1) points[rn(k)] = move(p);

  // Gradação: a de A nas pontas; a de B girada no resto. Avisa se as pontas não batem.
  let grading: Piece["grading"] = A.grading ? { ...A.grading } : undefined;
  if (B.grading) {
    grading = grading ?? {};
    for (const [k, bySize] of Object.entries(B.grading)) {
      const rotated: Record<string, Point> = {};
      for (const [size, d] of Object.entries(bySize)) rotated[size] = rot(d);
      if (k === b0 || k === b1) {
        const mine = A.grading?.[rn(k)] ?? {};
        const differs = Object.entries(rotated).some(([size, d]) => {
          const m = mine[size] ?? { x: 0, y: 0 };
          return Math.hypot(m.x - d.x, m.y - d.y) > 0.5;
        });
        if (differs) warnings.push("A gradação das pontas da costura não era igual nas duas partes: ficou a da primeira. Confira.");
        continue;
      }
      grading[rn(k)] = rotated;
    }
  }

  // Ids de piques, pences, acabamentos, linhas e furos de B que repetem os de A.
  const fresh = <T extends { id: string }>(mine: readonly T[] | undefined, theirs: readonly T[]) => {
    const used = new Set((mine ?? []).map((x) => x.id));
    const ren = new Map<string, string>();
    for (const x of theirs) {
      const id = used.has(x.id) ? uniqueId(used, `${x.id}b`) : x.id;
      used.add(id);
      ren.set(x.id, id);
    }
    return ren;
  };
  const notchRen = fresh(A.notches, B.notches ?? []);
  const dartRen = fresh(A.darts, B.darts ?? []);
  const finRen = fresh(A.finishes, B.finishes ?? []);
  const lineRen = fresh(A.lines, B.lines ?? []);
  const holeRen = fresh(A.holes, B.holes ?? []);

  const remapList = <T extends { segment: number }>(list: readonly T[] | undefined, map: (s: number) => number | null, what: string): T[] => {
    const out: T[] = [];
    for (const x of list ?? []) {
      const m = map(x.segment);
      if (m === null) {
        warnings.push(`${what} na borda juntada saiu.`);
        continue;
      }
      out.push({ ...x, segment: m });
    }
    return out;
  };
  const notches = [
    ...remapList(A.notches, mapA, "Um pique"),
    ...remapList(
      (B.notches ?? []).map((x) => ({ ...x, id: notchRen.get(x.id)! })),
      mapB,
      "Um pique",
    ),
  ];
  const darts = [
    ...remapList(A.darts, mapA, "Uma pence"),
    ...remapList(
      (B.darts ?? []).map((x) => ({ ...x, id: dartRen.get(x.id)! })),
      mapB,
      "Uma pence",
    ),
  ];
  const finishes: Finish[] = [];
  const finishFrom = (list: readonly Finish[] | undefined, map: (s: number) => number | null, fromB: boolean) => {
    for (const f0 of list ?? []) {
      let f: Finish = fromB ? { ...f0, id: finRen.get(f0.id)! } : f0;
      if ("anchor" in f) {
        if (fromB) f = { ...f, anchor: rn(f.anchor), offset: rot(f.offset), rotation: round(((f.rotation + thetaDeg) % 360 + 360) % 360) };
        finishes.push(f);
        continue;
      }
      if ("segment" in f) {
        const m = map(f.segment);
        if (m === null) {
          warnings.push(`O acabamento ${f.id} na borda juntada saiu.`);
          continue;
        }
        finishes.push({ ...f, segment: m });
      }
    }
  };
  finishFrom(A.finishes, mapA, false);
  finishFrom(B.finishes, mapB, true);

  const movedB = transformInternals(B, rot);
  const lines: InternalLine[] = [
    ...(A.lines ?? []),
    ...(movedB.lines ?? []).map((l) => ({
      ...l,
      id: lineRen.get(l.id)!,
      from: { anchor: rn(l.from.anchor), offset: l.from.offset },
      to: { anchor: rn(l.to.anchor), offset: l.to.offset },
    })),
  ];
  const holes: Hole[] = [...(A.holes ?? []), ...(movedB.holes ?? []).map((h) => ({ ...h, id: holeRen.get(h.id)!, anchor: rn(h.anchor) }))];

  const allowance: Record<number, number> = {};
  for (const [k, v] of Object.entries(A.seamAllowanceByEdge ?? {})) {
    const m = mapA(Number(k));
    if (m !== null) allowance[m] = v;
  }
  for (const [k, v] of Object.entries(B.seamAllowanceByEdge ?? {})) {
    const m = mapB(Number(k));
    if (m !== null) allowance[m] = v;
  }

  const baseA = A.name.replace(/ \(parte \d+\)$/, "");
  const baseB = B.name.replace(/ \(parte \d+\)$/, "");
  const merged: Piece = { ...A, name: baseA === baseB ? baseA : A.name, points, start: a1, outline };
  for (const k of ["grading", "seamAllowanceByEdge", "fold", "notches", "darts", "finishes", "lines", "holes", "grainline", "placement"] as const) delete merged[k];
  if (grading && Object.keys(grading).length) merged.grading = grading;
  if (Object.keys(allowance).length) merged.seamAllowanceByEdge = allowance;
  // As dobras das duas: só ficam as duas se emendarem numa reta só (abaixo).
  const folds = new Set<number>();
  if (A.fold !== undefined && mapA(A.fold) !== null) folds.add(mapA(A.fold)!);
  if (B.fold !== undefined && mapB(B.fold) !== null) folds.add(mapB(B.fold)!);
  if (notches.length) merged.notches = notches;
  if (darts.length) merged.darts = darts;
  if (finishes.length) merged.finishes = finishes;
  if (lines.length) merged.lines = lines;
  if (holes.length) merged.holes = holes;
  if (A.grainline) {
    merged.grainline = A.grainline;
    if (B.grainline) {
      const ga = Math.atan2(A.grainline.to.y - A.grainline.from.y, A.grainline.to.x - A.grainline.from.x);
      const gbFrom = move(B.grainline.from);
      const gbTo = move(B.grainline.to);
      const gb = Math.atan2(gbTo.y - gbFrom.y, gbTo.x - gbFrom.x);
      const diff = Math.abs((((ga - gb) * 180) / Math.PI) % 180);
      if (Math.min(diff, 180 - diff) > 1) warnings.push("O fio das duas partes não era o mesmo: ficou o da primeira.");
    }
  } else if (B.grainline) merged.grainline = { from: move(B.grainline.from), to: move(B.grainline.to) };
  if (A.placement) merged.placement = A.placement;
  else if (B.placement) merged.placement = B.placement;

  // Costuras: a juntada some; as outras passam para a parte nova.
  const moveEdge = (e: SeamEdge): SeamEdge => {
    if (e.piece === A.id) return { piece: A.id, segment: mapA(e.segment)! };
    if (e.piece === B.id) return { piece: A.id, segment: mapB(e.segment)! };
    return e;
  };
  const seams = doc.seams.filter((s) => s.id !== seamId).map((s) => ({ ...s, a: moveEdge(s.a), b: moveEdge(s.b) }));
  const fixPair = (p: Piece): Piece => {
    if (!p.notches?.some((x) => x.pairOf?.piece === B.id)) return p;
    return {
      ...p,
      notches: p.notches.map((x) => (x.pairOf?.piece === B.id ? { ...x, pairOf: { piece: A.id, notch: notchRen.get(x.pairOf.notch) ?? x.pairOf.notch } } : x)),
    };
  };
  // Nas duas pontas da costura juntada, bordas retas que continuam uma na outra viram uma só
  // (o pala cortado na dobra volta a ter uma dobra, a lateral cortada volta inteira).
  let piece = merged;
  let seamList: Seam[] = seams;
  for (const joint of [a0, a1]) {
    const r = dropJoint(piece, joint, seamList, folds, doc.sizes);
    if (!r) continue;
    piece = r.piece;
    seamList = r.seams;
    const next = new Set<number>();
    for (const f of folds) next.add(r.map(f));
    folds.clear();
    for (const f of next) folds.add(f);
  }
  if (folds.size > 1) return refuse("As duas partes têm dobra e as dobras não ficam numa reta só: a parte junta teria duas.");
  if (folds.size === 1) piece = { ...piece, fold: [...folds][0]! };
  const pieces = doc.pieces.filter((p) => p.id !== B.id).map((p) => fixPair(p.id === A.id ? piece : p));
  return { doc: { ...doc, pieces, seams: seamList }, pieceId: A.id, warnings: [...new Set(warnings)] };
}

/** Distância (mm) de q à reta por a e b. */
function offLine(a: Point, b: Point, q: Point): number {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 1e-9) return Math.hypot(q.x - a.x, q.y - a.y);
  return Math.abs((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / len;
}

/** Quanto um ponto do meio pode sair da reta (mm) para os dois segmentos virarem um só. */
const JOINT_COLLINEAR_MM = 0.2;

/**
 * Tira o ponto `joint` do contorno quando os dois segmentos que o tocam são
 * retas na mesma linha (em todos os tamanhos), sem nada preso a eles (costura,
 * pique, pence, acabamento de borda) e com a mesma margem e a mesma dobra.
 * Devolve a parte, as costuras e o mapa dos índices; null quando não dá.
 */
function dropJoint(piece: Piece, joint: string, seams: readonly Seam[], folds: ReadonlySet<number>, sizes: readonly string[]) {
  const n = piece.outline.length;
  if (n < 4) return null;
  const i = piece.outline.findIndex((s) => s.to === joint);
  if (i < 0) return null;
  const j = (i + 1) % n;
  const si = piece.outline[i]!;
  const sj = piece.outline[j]!;
  if (si.kind !== "line" || sj.kind !== "line") return null;
  const busy = (k: number) =>
    seams.some((s) => (s.a.piece === piece.id && s.a.segment === k) || (s.b.piece === piece.id && s.b.segment === k)) ||
    (piece.notches ?? []).some((x) => x.segment === k) ||
    (piece.darts ?? []).some((x) => x.segment === k) ||
    (piece.finishes ?? []).some((f) => "segment" in f && f.segment === k);
  if (busy(i) || busy(j)) return null;
  if (folds.has(i) !== folds.has(j)) return null;
  if ((piece.seamAllowanceByEdge?.[i] ?? piece.seamAllowance) !== (piece.seamAllowanceByEdge?.[j] ?? piece.seamAllowance)) return null;
  const x = segmentStart(piece, i);
  const y = sj.to;
  for (const size of ["", ...sizes]) {
    const at = (id: string) => {
      const p = piece.points[id]!;
      const d = size ? piece.grading?.[id]?.[size] : undefined;
      return d ? { x: p.x + d.x, y: p.y + d.y } : p;
    };
    const px = at(x);
    const py = at(y);
    const pj = at(joint);
    if (offLine(px, py, pj) > JOINT_COLLINEAR_MM) return null;
    // O ponto precisa ficar entre os dois (senão a borda volta sobre ela mesma).
    if ((pj.x - px.x) * (py.x - px.x) + (pj.y - px.y) * (py.y - px.y) <= 0) return null;
    if ((pj.x - py.x) * (px.x - py.x) + (pj.y - py.y) * (px.y - py.y) <= 0) return null;
  }

  let outline: Segment[];
  let start = piece.start;
  let map: (k: number) => number;
  if (j !== 0) {
    outline = piece.outline.filter((_, k) => k !== j).map((s, k) => (k === i ? { kind: "line", to: y } : s));
    map = (k) => (k < j ? k : k === j ? i : k - 1);
  } else {
    // O ponto tirado é o começo do contorno: o começo passa a ser o fim do segmento 0.
    outline = [...piece.outline.slice(1, n - 1), { kind: "line", to: y }];
    start = y;
    map = (k) => (k === 0 || k === n - 1 ? n - 2 : k - 1);
  }
  const pos = piece.points[joint]!;
  const points = { ...piece.points };
  delete points[joint];
  let next: Piece = { ...piece, points, outline, start };
  if (piece.grading?.[joint]) {
    const grading = { ...piece.grading };
    delete grading[joint];
    if (Object.keys(grading).length) next.grading = grading;
    else delete next.grading;
  }
  if (piece.seamAllowanceByEdge) {
    const byEdge: Record<number, number> = {};
    for (const [k, v] of Object.entries(piece.seamAllowanceByEdge)) byEdge[map(Number(k))] = v;
    next.seamAllowanceByEdge = byEdge;
  }
  if (piece.fold !== undefined) next.fold = map(piece.fold);
  if (piece.notches) next.notches = piece.notches.map((x) => ({ ...x, segment: map(x.segment) }));
  if (piece.darts) next.darts = piece.darts.map((x) => ({ ...x, segment: map(x.segment) }));
  if (piece.finishes) {
    next.finishes = piece.finishes.map((f) => {
      if ("segment" in f) return { ...f, segment: map(f.segment) };
      if (f.anchor !== joint) return f;
      const at = anchorAt(next, { x: pos.x + f.offset.x, y: pos.y + f.offset.y });
      return at ? { ...f, anchor: at.anchor, offset: at.offset } : f;
    });
  }
  // Linhas e furos presos ao ponto tirado passam ao ponto mais perto, no mesmo lugar.
  const keep = (a: AnchoredPoint): AnchoredPoint => (a.anchor === joint ? (anchorAt(next, { x: pos.x + a.offset.x, y: pos.y + a.offset.y }) ?? a) : a);
  if (piece.lines) next.lines = piece.lines.map((l) => ({ ...l, from: keep(l.from), to: keep(l.to) }));
  if (piece.holes) next.holes = piece.holes.map((h) => ({ ...h, ...keep(h) }));
  const moveEdge = (e: SeamEdge): SeamEdge => (e.piece === piece.id ? { piece: e.piece, segment: map(e.segment) } : e);
  const nextSeams = seams.map((s) => ({ ...s, a: moveEdge(s.a), b: moveEdge(s.b) }));
  return { piece: next, seams: nextSeams, map };
}
