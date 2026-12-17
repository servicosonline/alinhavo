import { nearestParam, splitContour, type ContourPosition } from "./cut-join";
import { segmentStart } from "./edit";
import { anchorAt } from "./internal-edit";
import type { AnchoredPoint } from "./internal";
import { dartShapes, pointAndFrameOnSegment, type Dart } from "./notches-darts";
import { flattenOutline, segmentLengths, type Finish, type PatternDocument, type Piece, type Seam, type SeamEdge, type Segment } from "./pattern";
import type { Point } from "./polygon";

/**
 * Transferir pence e abrir e girar (Fase 12.7). As duas cortam a parte por
 * dentro e giram um pedaço em volta de um pivô: a pence fecha num lugar e
 * abre noutro com o mesmo ângulo; as fatias do godê abrem na barra e ficam
 * presas na cintura. Usam `splitContour` (o mesmo do corte), então piques e
 * acabamentos de borda vão para o pedaço certo. Puras, como `edit.ts`.
 */

const round = (v: number) => Math.round(v * 10) / 10 + 0;

export type TransferResult = { doc: PatternDocument; dartId: string | null; warnings: string[]; error?: string };
export type SpreadResult = { doc: PatternDocument; warnings: string[]; error?: string };

/** Qual lado gira na transferência: o que vem depois da pence pelo contorno, o de antes, ou o que não tem a dobra (senão o mais curto). */
export type TransferSide = "auto" | "after" | "before";

export const SPREAD_MAX_SLASHES = 12;
export const SPREAD_MAX_MM = 300;

type Rigid = { c: Point; cos: number; sin: number; angle: number; t: Point };
const IDENTITY: Rigid = { c: { x: 0, y: 0 }, cos: 1, sin: 0, angle: 0, t: { x: 0, y: 0 } };

/** Giro de `angle` (rad) em volta de `c`, depois do movimento `before`. */
function rotateAbout(c: Point, angle: number, before: Rigid = IDENTITY): Rigid {
  // Composição: p ↦ R_c(before(p)). Guardamos como p ↦ R(p − before.c) + before.t' ... mais simples: aplicar em série.
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // before(p) = Rb (p − cb) + cb + tb ; R_c(q) = Ra (q − c) + c
  // total(p) = Ra Rb (p − cb) + Ra (cb + tb − c) + c
  const q = { x: before.c.x + before.t.x - c.x, y: before.c.y + before.t.y - c.y };
  const rq = { x: q.x * cos - q.y * sin, y: q.x * sin + q.y * cos };
  const totalCos = before.cos * cos - before.sin * sin;
  const totalSin = before.sin * cos + before.cos * sin;
  return { c: before.c, cos: totalCos, sin: totalSin, angle: before.angle + angle, t: { x: rq.x + c.x - before.c.x, y: rq.y + c.y - before.c.y } };
}

function apply(m: Rigid, p: Point): Point {
  const dx = p.x - m.c.x;
  const dy = p.y - m.c.y;
  return { x: dx * m.cos - dy * m.sin + m.c.x + m.t.x, y: dx * m.sin + dy * m.cos + m.c.y + m.t.y };
}
function applyVec(m: Rigid, v: Point): Point {
  return { x: v.x * m.cos - v.y * m.sin, y: v.x * m.sin + v.y * m.cos };
}
const r1 = (p: Point): Point => ({ x: round(p.x), y: round(p.y) });

function pointInPolygon(p: Point, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** A reta de a até b fica dentro da parte (tolerância de meio mm na borda). */
function insideSegment(a: Point, b: Point, poly: readonly Point[]): boolean {
  for (let k = 1; k < 40; k++) {
    const q = { x: a.x + ((b.x - a.x) * k) / 40, y: a.y + ((b.y - a.y) * k) / 40 };
    if (!pointInPolygon(q, poly)) {
      let near = Infinity;
      for (let i = 0; i < poly.length; i++) {
        const u = poly[i]!;
        const v = poly[(i + 1) % poly.length]!;
        const dx = v.x - u.x;
        const dy = v.y - u.y;
        const l2 = dx * dx + dy * dy;
        const s = l2 > 0 ? Math.max(0, Math.min(1, ((q.x - u.x) * dx + (q.y - u.y) * dy) / l2)) : 0;
        near = Math.min(near, Math.hypot(u.x + dx * s - q.x, u.y + dy * s - q.y));
      }
      if (near > 0.5) return false;
    }
  }
  return true;
}

/** Lugar no contorno a uma fração do comprimento do segmento. */
function positionAtFraction(piece: Piece, segment: number, f: number): ContourPosition | null {
  const fr = pointAndFrameOnSegment(piece, segment, f);
  if (!fr) return null;
  return { segment, t: nearestParam(piece, segment, fr.point) };
}

function anchoredPos(piece: Piece, a: AnchoredPoint): Point | null {
  const base = piece.points[a.anchor];
  return base ? { x: base.x + a.offset.x, y: base.y + a.offset.y } : null;
}

function normAngle(a: number) {
  while (a <= -Math.PI) a += 2 * Math.PI;
  while (a > Math.PI) a -= 2 * Math.PI;
  return a;
}

function uniquePointId(used: Set<string>, base: string) {
  let n = 1;
  while (used.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

// ---------------------------------------------------------------------------
// Transferir pence
// ---------------------------------------------------------------------------

/**
 * Transfere a pence para outro lugar do contorno, girando em volta da ponta:
 * corta da ponta até o lugar novo, fecha a pence antiga girando um dos lados
 * e a abertura aparece no lugar novo, com o mesmo ângulo. O contorno de fora
 * (sem as bocas) mantém o comprimento.
 */
export function transferDart(doc: PatternDocument, pieceId: string, dartId: string, to: ContourPosition, side: TransferSide = "auto"): TransferResult {
  const refuse = (error: string): TransferResult => ({ doc, dartId: null, warnings: [], error });
  const piece = doc.pieces.find((p) => p.id === pieceId);
  const dart = piece?.darts?.find((d) => d.id === dartId);
  const shape = piece ? dartShapes(piece).find((d) => d.id === dartId) : undefined;
  if (!piece || !dart || !shape) return refuse("A pence não existe.");
  if (!Number.isInteger(to.segment) || to.segment < 0 || to.segment >= piece.outline.length || !(to.t >= 0 && to.t <= 1)) {
    return refuse("Escolha um lugar no contorno da parte.");
  }
  if (piece.fold !== undefined && to.segment === piece.fold) return refuse("A dobra não recebe pence: escolha outra borda.");
  const P = shape.apex;
  const tL = nearestParam(piece, dart.segment, shape.left);
  const tR = nearestParam(piece, dart.segment, shape.right);
  if (to.segment === dart.segment && to.t >= tL - 1e-6 && to.t <= tR + 1e-6) return refuse("O lugar novo fica dentro da boca da pence.");
  const poly = flattenOutline(piece, 0.2).polygon;
  if (!pointInPolygon(P, poly)) return refuse("A ponta da pence está fora da parte.");

  const withoutDart: Piece = { ...piece, darts: piece.darts!.filter((d) => d.id !== dartId) };
  if (!withoutDart.darts!.length) delete withoutDart.darts;
  const doc0: PatternDocument = { ...doc, pieces: doc.pieces.map((p) => (p.id === pieceId ? withoutDart : p)) };
  const r = splitContour(doc0, pieceId, [
    { segment: dart.segment, t: tL },
    { segment: dart.segment, t: tR },
    to,
  ]);
  if ("error" in r) return refuse(r.error);
  const [iL, iR, iQ] = r.ids as [string, string, string];
  if (new Set([iL, iR, iQ]).size < 3) return refuse("O lugar novo encosta na pence: escolha um ponto mais longe.");
  const S = r.piece;
  const Q = S.points[iQ]!;
  if (!insideSegment(P, Q, flattenOutline(S, 0.2).polygon)) return refuse("A reta da ponta da pence até o lugar novo sai da parte.");

  const n = S.outline.length;
  const starts = S.outline.map((_, i) => segmentStart(S, i));
  const idx = (id: string) => starts.indexOf(id);
  const m = idx(iL);
  if (m < 0 || S.outline[m]!.to !== iR) return refuse("Não deu para achar a boca da pence no contorno.");
  const c1 = (idx(iQ) - idx(iR) + n) % n; // de R até Q
  const c2 = (idx(iL) - idx(iQ) + n) % n; // de Q até L
  const lens = segmentLengths(S);
  const arcLen = (first: number, count: number) => Array.from({ length: count }, (_, k) => lens[(first + k) % n]!).reduce((a, b) => a + b, 0);
  const inArc = (seg: number | undefined, first: number, count: number) => seg !== undefined && (seg - first + n) % n < count;
  let rotateAfter: boolean;
  if (side === "after") rotateAfter = true;
  else if (side === "before") rotateAfter = false;
  else if (inArc(S.fold, idx(iR), c1)) rotateAfter = false;
  else if (inArc(S.fold, idx(iQ), c2)) rotateAfter = true;
  else rotateAfter = arcLen(idx(iR), c1) <= arcLen(idx(iQ), c2);

  const L = S.points[iL]!;
  const R = S.points[iR]!;
  const angL = Math.atan2(L.y - P.y, L.x - P.x);
  const angR = Math.atan2(R.y - P.y, R.x - P.x);
  const phi = rotateAfter ? normAngle(angL - angR) : normAngle(angR - angL);
  const rot = rotateAbout(P, phi);

  const usedIds = new Set(Object.keys(S.points));
  const qNew = uniquePointId(usedIds, "P");
  const keepPt = rotateAfter ? iL : iR; // o ponto onde a pence fecha
  const gonePt = rotateAfter ? iR : iL;
  const rotFirst = rotateAfter ? idx(iR) : idx(iQ);
  const rotCount = rotateAfter ? c1 : c2;
  const rotated = new Set<string>();
  for (let k = 0; k < rotCount - 1; k++) rotated.add(S.outline[(rotFirst + k) % n]!.to);

  const segOut = (s: Segment, toId: string, turn: boolean): Segment =>
    s.kind === "cubic" ? { kind: "cubic", c1: turn ? r1(apply(rot, s.c1)) : s.c1, c2: turn ? r1(apply(rot, s.c2)) : s.c2, to: toId } : { kind: "line", to: toId };

  const outline: Segment[] = [];
  const oldToNew = new Map<number, number>();
  let start: string;
  if (rotateAfter) {
    // L → (R…Q girado, termina em Q') → boca Q'→Q → Q…L
    start = iL;
    for (let k = 0; k < c1; k++) {
      const s = S.outline[(idx(iR) + k) % n]!;
      oldToNew.set((idx(iR) + k) % n, outline.length);
      outline.push(segOut(s, k === c1 - 1 ? qNew : s.to, true));
    }
    outline.push({ kind: "line", to: iQ });
    for (let k = 0; k < c2; k++) {
      const s = S.outline[(idx(iQ) + k) % n]!;
      oldToNew.set((idx(iQ) + k) % n, outline.length);
      outline.push(s);
    }
  } else {
    // R → R…Q → boca Q→Q' → (Q…L girado, termina em R)
    start = iR;
    for (let k = 0; k < c1; k++) {
      const s = S.outline[(idx(iR) + k) % n]!;
      oldToNew.set((idx(iR) + k) % n, outline.length);
      outline.push(s);
    }
    outline.push({ kind: "line", to: qNew });
    for (let k = 0; k < c2; k++) {
      const s = S.outline[(idx(iQ) + k) % n]!;
      oldToNew.set((idx(iQ) + k) % n, outline.length);
      outline.push(segOut(s, k === c2 - 1 ? iR : s.to, true));
    }
  }
  const mouth = c1;
  const map = (s: number) => oldToNew.get(s) ?? null;

  const points: Record<string, Point> = {};
  for (const [k, p] of Object.entries(S.points)) {
    if (k === gonePt) continue;
    points[k] = rotated.has(k) ? r1(apply(rot, p)) : p;
  }
  points[qNew] = r1(apply(rot, Q));

  const next: Piece = { ...S, points, outline, start };
  if (S.grading) {
    const grading: NonNullable<Piece["grading"]> = {};
    for (const [k, bySize] of Object.entries(S.grading)) {
      if (k === gonePt) continue;
      if (!rotated.has(k)) {
        grading[k] = bySize;
        continue;
      }
      grading[k] = Object.fromEntries(Object.entries(bySize).map(([size, d]) => [size, r1(applyVec(rot, d))]));
    }
    if (S.grading[iQ]) grading[qNew] = Object.fromEntries(Object.entries(S.grading[iQ]!).map(([size, d]) => [size, r1(applyVec(rot, d))]));
    if (Object.keys(grading).length) next.grading = grading;
  }
  const warnings = [...r.warnings];
  const remap = <T extends { segment: number }>(list: readonly T[] | undefined, what: string) => {
    const out: T[] = [];
    for (const x of list ?? []) {
      const to2 = map(x.segment);
      if (to2 === null) warnings.push(`${what} dentro da boca da pence saiu.`);
      else out.push({ ...x, segment: to2 });
    }
    return out;
  };
  const notches = remap(S.notches, "Um pique");
  if (notches.length) next.notches = notches;
  else delete next.notches;

  // Pence nova: boca reta de Q a Q', ponta no pivô.
  const QN = points[qNew]!;
  const mid = { x: (Q.x + QN.x) / 2, y: (Q.y + QN.y) / 2 };
  const width = round(Math.hypot(Q.x - QN.x, Q.y - QN.y));
  const depth = round(Math.hypot(P.x - mid.x, P.y - mid.y));
  if (width < 2 || width > 120) return refuse(`A pence ficaria com ${round(width / 10)} cm de boca (de 0,2 a 12 cm).`);
  if (depth < 5 || depth > 500) return refuse(`A pence ficaria com ${round(depth / 10)} cm de profundidade (de 0,5 a 50 cm).`);
  const newDart: Dart = { ...dart, segment: mouth, t: 0.5, width, depth };
  next.darts = [...remap(S.darts, "Uma pence"), newDart];

  const rotDeg = (phi * 180) / Math.PI;
  const turnAnchor = (a: AnchoredPoint): AnchoredPoint => {
    if (a.anchor === gonePt) return { anchor: keepPt, offset: r1(applyVec(rot, a.offset)) };
    if (rotated.has(a.anchor)) return { anchor: a.anchor, offset: r1(applyVec(rot, a.offset)) };
    return a;
  };
  if (S.finishes) {
    const fin: Finish[] = [];
    for (const f of S.finishes) {
      if ("segment" in f) {
        const to2 = map(f.segment);
        if (to2 === null) warnings.push(`O acabamento ${f.id} dentro da boca da pence saiu.`);
        else fin.push({ ...f, segment: to2 });
        continue;
      }
      const turned = rotated.has(f.anchor) || f.anchor === gonePt;
      const at = turnAnchor(f);
      fin.push({ ...f, anchor: at.anchor, offset: at.offset, rotation: turned ? round((((f.rotation + rotDeg) % 360) + 360) % 360) : f.rotation });
    }
    if (fin.length) next.finishes = fin;
    else delete next.finishes;
  }
  if (S.lines) {
    next.lines = S.lines.map((l) => {
      const out = { ...l, from: turnAnchor(l.from), to: turnAnchor(l.to) };
      const fromTurned = rotated.has(l.from.anchor) || l.from.anchor === gonePt;
      const toTurned = rotated.has(l.to.anchor) || l.to.anchor === gonePt;
      if (l.c1 && fromTurned) out.c1 = r1(applyVec(rot, l.c1));
      if (l.c2 && toTurned) out.c2 = r1(applyVec(rot, l.c2));
      return out;
    });
  }
  if (S.holes) next.holes = S.holes.map((h) => ({ ...h, ...turnAnchor(h) }));
  if (S.seamAllowanceByEdge) {
    const byEdge: Record<number, number> = {};
    for (const [k, v] of Object.entries(S.seamAllowanceByEdge)) {
      const to2 = map(Number(k));
      if (to2 !== null) byEdge[to2] = v;
    }
    // A boca nova leva a margem da borda onde ela abriu.
    const nextTo = rotateAfter ? map(idx(iQ)) : map((idx(iQ) - 1 + n) % n);
    if (nextTo !== null && byEdge[nextTo] !== undefined) byEdge[mouth] = byEdge[nextTo]!;
    if (Object.keys(byEdge).length) next.seamAllowanceByEdge = byEdge;
    else delete next.seamAllowanceByEdge;
  }
  if (S.fold !== undefined) {
    const f = map(S.fold);
    if (f === null) delete next.fold;
    else next.fold = f;
  }
  if (S.grading?.[iL] && S.grading?.[iR]) {
    // As duas bordas da boca antiga viram um ponto só: avisa se a gradação delas não girava junto.
    warnings.push("Confira a gradação perto das duas pences: os pontos que giraram levaram a gradação girada.");
  }
  // Onde a pence fechou, a borda fica com um bico.
  warnings.push("Onde a pence fechou, a borda ficou com um bico: suavize a curva se precisar.");

  const moveEdge = (e: SeamEdge): SeamEdge => (e.piece === pieceId ? { piece: pieceId, segment: map(e.segment)! } : e);
  const seams: Seam[] = r.doc.seams.map((s) => ({ ...s, a: moveEdge(s.a), b: moveEdge(s.b) }));
  return {
    doc: { ...r.doc, pieces: r.doc.pieces.map((p) => (p.id === pieceId ? next : p)), seams },
    dartId,
    warnings: [...new Set(warnings)],
  };
}

// ---------------------------------------------------------------------------
// Abrir e girar
// ---------------------------------------------------------------------------

export type SpreadSpec = {
  /** A borda que abre (a barra do godê, a cabeça da manga bufante). */
  segment: number;
  /** A borda oposta, onde as fatias ficam presas (a cintura). */
  pivotSegment: number;
  /** Quantos cortes, igualmente espaçados (1 a SPREAD_MAX_SLASHES). */
  count: number;
  /** Quanto cada corte abre na borda, em mm. */
  amount: number;
};

/** Curva lisa (Catmull-Rom) pelos pontos: um cúbico entre cada par. */
function smoothThrough(pts: readonly Point[]): { c1: Point; c2: Point }[] {
  const out: { c1: Point; c2: Point }[] = [];
  const at = (i: number): Point => {
    if (i < 0) return { x: 2 * pts[0]!.x - pts[1]!.x, y: 2 * pts[0]!.y - pts[1]!.y };
    if (i >= pts.length) {
      const a = pts[pts.length - 1]!;
      const b = pts[pts.length - 2]!;
      return { x: 2 * a.x - b.x, y: 2 * a.y - b.y };
    }
    return pts[i]!;
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    out.push({
      c1: r1({ x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }),
      c2: r1({ x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }),
    });
  }
  return out;
}

/**
 * Abre a parte em fatias (slash and spread): `count` cortes da borda que abre
 * até a borda oposta, cada um girado em volta da ponta na borda oposta até
 * abrir `amount` mm. A fatia da dobra fica parada (sem dobra, a do começo da
 * borda). A borda que abriu é redesenhada como curva lisa; a oposta continua
 * com o mesmo comprimento, alisada nas emendas.
 */
export function spreadPiece(doc: PatternDocument, pieceId: string, spec: SpreadSpec): SpreadResult {
  const refuse = (error: string): SpreadResult => ({ doc, warnings: [], error });
  const piece = doc.pieces.find((p) => p.id === pieceId);
  if (!piece) return refuse("A parte não existe.");
  const n0 = piece.outline.length;
  const okSeg = (s: number) => Number.isInteger(s) && s >= 0 && s < n0;
  if (!okSeg(spec.segment) || !okSeg(spec.pivotSegment) || spec.segment === spec.pivotSegment) return refuse("Escolha duas bordas diferentes: a que abre e a que fica presa.");
  if (!Number.isInteger(spec.count) || spec.count < 1 || spec.count > SPREAD_MAX_SLASHES) return refuse(`De 1 a ${SPREAD_MAX_SLASHES} cortes.`);
  if (!(spec.amount > 0) || spec.amount > SPREAD_MAX_MM) return refuse(`Cada corte abre de 0,1 a ${SPREAD_MAX_MM / 10} cm.`);
  if (piece.fold === spec.segment || piece.fold === spec.pivotSegment) return refuse("A dobra não abre: escolha outras bordas.");

  const N = spec.count;
  const fr = Array.from({ length: N }, (_, k) => (k + 1) / (N + 1));
  const hemPos = fr.map((f) => positionAtFraction(piece, spec.segment, f));
  const pivPos = fr.map((f) => positionAtFraction(piece, spec.pivotSegment, 1 - f));
  if (hemPos.some((p) => !p) || pivPos.some((p) => !p)) return refuse("A borda é curta demais para tantos cortes.");
  const r = splitContour(doc, pieceId, [...(hemPos as ContourPosition[]), ...(pivPos as ContourPosition[])]);
  if ("error" in r) return refuse(r.error);
  const S = r.piece;
  const H = r.ids.slice(0, N); // H[k-1] = H_k
  const V = r.ids.slice(N); // V[k-1] = V_k
  if (new Set(r.ids).size < 2 * N) return refuse("Cortes demais para o tamanho das bordas.");
  const poly = flattenOutline(S, 0.2).polygon;
  for (let k = 0; k < N; k++) {
    if (!insideSegment(S.points[H[k]!]!, S.points[V[k]!]!, poly)) return refuse("Um dos cortes sai da parte: as duas bordas precisam se enxergar por dentro.");
  }

  const n = S.outline.length;
  const starts = S.outline.map((_, i) => segmentStart(S, i));
  const idx = (id: string) => starts.indexOf(id);
  const hemStart = segmentStart(piece, spec.segment);
  const hemEnd = piece.outline[spec.segment]!.to;
  const pivStart = segmentStart(piece, spec.pivotSegment);
  const pivEnd = piece.outline[spec.pivotSegment]!.to;
  const hemChain = [hemStart, ...H, hemEnd]; // H_0 … H_{N+1}
  const pivChain = [pivStart, ...[...V].reverse(), pivEnd]; // V_{N+1} … V_0 no sentido do contorno

  // Fatia de cada segmento.
  const sliceOfSeg = new Array<number>(n).fill(-1);
  for (let j = 0; j <= N; j++) sliceOfSeg[idx(hemChain[j]!)] = j;
  for (let q = 0; q <= N; q++) sliceOfSeg[idx(pivChain[q]!)] = N - q;
  // Entre o fim da barra e o começo da oposta: fatia N; entre o fim da oposta e o começo da barra: fatia 0.
  for (let i = idx(hemEnd); i !== idx(pivStart); i = (i + 1) % n) sliceOfSeg[i] = N;
  for (let i = idx(pivEnd); i !== idx(hemStart); i = (i + 1) % n) sliceOfSeg[i] = 0;
  if (sliceOfSeg.some((x) => x < 0)) return refuse("Não deu para separar as fatias.");

  const fixedSlice = S.fold !== undefined && sliceOfSeg[S.fold] === N ? N : 0;
  const pt = (id: string) => S.points[id]!;
  const T: Rigid[] = new Array(N + 1).fill(IDENTITY);
  const alpha = (k: number) => 2 * Math.asin(Math.min(1, spec.amount / (2 * Math.hypot(pt(H[k - 1]!).x - pt(V[k - 1]!).x, pt(H[k - 1]!).y - pt(V[k - 1]!).y))));
  if (fixedSlice === 0) {
    for (let k = 1; k <= N; k++) {
      const prev = T[k - 1]!;
      const hinge = apply(prev, pt(V[k - 1]!));
      const hf = apply(prev, pt(hemChain[k]!));
      const back = apply(prev, pt(hemChain[k - 1]!));
      const a = alpha(k);
      const cand = [rotateAbout(hinge, a, prev), rotateAbout(hinge, -a, prev)];
      T[k] = cand.find((m) => {
        const hr = apply(m, pt(hemChain[k]!));
        return (hr.x - hf.x) * (hf.x - back.x) + (hr.y - hf.y) * (hf.y - back.y) > 0;
      }) ?? cand[0]!;
    }
  } else {
    for (let k = N; k >= 1; k--) {
      const prev = T[k]!;
      const hinge = apply(prev, pt(V[k - 1]!));
      const hf = apply(prev, pt(hemChain[k]!));
      const ahead = apply(prev, pt(hemChain[k + 1]!));
      const a = alpha(k);
      const cand = [rotateAbout(hinge, a, prev), rotateAbout(hinge, -a, prev)];
      T[k - 1] = cand.find((m) => {
        const hr = apply(m, pt(hemChain[k]!));
        return (hr.x - hf.x) * (hf.x - ahead.x) + (hr.y - hf.y) * (hf.y - ahead.y) > 0;
      }) ?? cand[0]!;
    }
  }

  // Fatia de cada ponto (fora das duas bordas): a do segmento que chega nele.
  const sliceOfPt = new Map<string, number>();
  S.outline.forEach((s, i) => sliceOfPt.set(s.to, sliceOfSeg[i]!));
  const hemSet = new Set(hemChain);
  const pivSet = new Set(pivChain);

  const points: Record<string, Point> = {};
  for (const [k, p] of Object.entries(S.points)) points[k] = r1(apply(T[sliceOfPt.get(k) ?? 0]!, p));
  // Barra: começo, o meio de cada abertura e o fim.
  const hemPts: Point[] = [apply(T[0]!, pt(hemStart))];
  for (let k = 1; k <= N; k++) {
    const a = apply(T[k - 1]!, pt(hemChain[k]!));
    const b = apply(T[k]!, pt(hemChain[k]!));
    hemPts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  hemPts.push(apply(T[N]!, pt(hemEnd)));
  hemChain.forEach((id, j) => (points[id] = r1(hemPts[j]!)));
  // Oposta: os pivôs não andam entre as fatias vizinhas.
  pivChain.forEach((id, q) => {
    const slice = q === 0 ? N : N - q + 1; // V_{N+1}=pivStart na fatia N; V_k na fatia k−1 (= k, é o pivô)
    points[id] = r1(apply(T[Math.min(N, slice)]!, pt(id)));
  });

  const hemCurves = smoothThrough(hemPts.map(r1));
  // Oposta alisada: cada pedaço vira cúbica e, nas emendas, as alças ficam na mesma direção.
  const pivPts = pivChain.map((id) => points[id]!);
  const outline: Segment[] = S.outline.map((s, i) => {
    const slice = sliceOfSeg[i]!;
    const j = hemChain.indexOf(starts[i]!);
    if (j >= 0 && j <= N && hemChain[j + 1] === s.to) return { kind: "cubic", c1: hemCurves[j]!.c1, c2: hemCurves[j]!.c2, to: s.to };
    if (s.kind === "cubic") return { kind: "cubic", c1: r1(apply(T[slice]!, s.c1)), c2: r1(apply(T[slice]!, s.c2)), to: s.to };
    return s;
  });
  // Alças da borda oposta: direção média nas emendas (pivôs), mesmo comprimento de alça.
  for (let q = 0; q <= N; q++) {
    const i = idx(pivChain[q]!);
    const s = outline[i]!;
    const a = pivPts[q]!;
    const b = pivPts[q + 1]!;
    const third = { x: (b.x - a.x) / 3, y: (b.y - a.y) / 3 };
    const tanAt = (k: number): Point | null => {
      if (k <= 0 || k >= pivPts.length - 1) return null;
      const d = { x: pivPts[k + 1]!.x - pivPts[k - 1]!.x, y: pivPts[k + 1]!.y - pivPts[k - 1]!.y };
      const l = Math.hypot(d.x, d.y) || 1;
      return { x: d.x / l, y: d.y / l };
    };
    const len = Math.hypot(third.x, third.y);
    const ta = tanAt(q);
    const tb = tanAt(q + 1);
    const cc1 = s.kind === "cubic" && !ta ? s.c1 : ta ? { x: a.x + ta.x * len, y: a.y + ta.y * len } : { x: a.x + third.x, y: a.y + third.y };
    const cc2 = s.kind === "cubic" && !tb ? s.c2 : tb ? { x: b.x - tb.x * len, y: b.y - tb.y * len } : { x: b.x - third.x, y: b.y - third.y };
    outline[i] = { kind: "cubic", c1: r1(cc1), c2: r1(cc2), to: s.to };
  }

  const next: Piece = { ...S, points, outline };
  const sliceOfAnyPt = (id: string) => (hemSet.has(id) || pivSet.has(id) ? -1 : (sliceOfPt.get(id) ?? 0));
  if (S.grading) {
    const grading: NonNullable<Piece["grading"]> = {};
    for (const [k, bySize] of Object.entries(S.grading)) {
      let m: Rigid;
      const sl = sliceOfAnyPt(k);
      if (sl >= 0) m = T[sl]!;
      else if (hemSet.has(k)) m = T[Math.min(N, hemChain.indexOf(k))]!;
      else m = T[Math.max(0, N - pivChain.indexOf(k))]!;
      grading[k] = Object.fromEntries(Object.entries(bySize).map(([size, d]) => [size, r1(applyVec(m, d))]));
    }
    next.grading = grading;
  }

  // O que é preso a ponto vai com a fatia onde está (pelo lado de cada corte).
  const sideOf = (pos: Point) => {
    const ref = pt(hemStart);
    let count = 0;
    for (let k = 0; k < N; k++) {
      const v = pt(V[k]!);
      const h = pt(H[k]!);
      const cr = (p: Point) => (h.x - v.x) * (p.y - v.y) - (h.y - v.y) * (p.x - v.x);
      if (Math.sign(cr(pos)) !== Math.sign(cr(ref))) count++;
    }
    return count;
  };
  const place = (a: AnchoredPoint): AnchoredPoint => {
    const pos = anchoredPos(S, a);
    if (!pos) return a;
    const moved = apply(T[sideOf(pos)]!, pos);
    return anchorAt(next, moved) ?? a;
  };
  const angleOf = (a: AnchoredPoint) => {
    const pos = anchoredPos(S, a);
    return pos ? T[sideOf(pos)]!.angle : 0;
  };
  if (S.finishes) {
    next.finishes = S.finishes.map((f) => {
      if ("segment" in f) return f;
      const at = place(f);
      const deg = (angleOf(f) * 180) / Math.PI;
      return { ...f, anchor: at.anchor, offset: at.offset, rotation: round((((f.rotation + deg) % 360) + 360) % 360) };
    });
  }
  if (S.lines) {
    next.lines = S.lines.map((l) => {
      const out = { ...l, from: place(l.from), to: place(l.to) };
      if (l.c1) out.c1 = r1(applyVec(T[sideOf(anchoredPos(S, l.from) ?? pt(hemStart))]!, l.c1));
      if (l.c2) out.c2 = r1(applyVec(T[sideOf(anchoredPos(S, l.to) ?? pt(hemStart))]!, l.c2));
      return out;
    });
  }
  if (S.holes) next.holes = S.holes.map((h) => ({ ...h, ...place(h) }));

  const warnings = [...r.warnings];
  const lensBefore = segmentLengths(piece);
  const lensAfter = segmentLengths(next);
  const sumChain = (from: number, count: number) => Array.from({ length: count }, (_, k) => lensAfter[(from + k) % n]!).reduce((a, b) => a + b, 0);
  const hemBefore = lensBefore[spec.segment]!;
  const hemAfter = sumChain(idx(hemStart), N + 1);
  const pivBefore = lensBefore[spec.pivotSegment]!;
  const pivAfter = sumChain(idx(pivStart), N + 1);
  warnings.push(
    `A borda que abriu passou de ${round(hemBefore / 10)} para ${round(hemAfter / 10)} cm; a presa, de ${round(pivBefore / 10)} para ${round(pivAfter / 10)} cm.`,
  );
  if (S.grading) warnings.push("A gradação dos pontos novos foi interpolada e girada com as fatias: confira os tamanhos.");
  return { doc: { ...r.doc, pieces: r.doc.pieces.map((p) => (p.id === pieceId ? next : p)) }, warnings };
}
