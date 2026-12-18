import type { Piece, PatternDocument, Seam, SeamEdge, Segment } from "./pattern";
import { flattenOutline, segmentLengths } from "./pattern";
import { signedArea, type Point } from "./polygon";
import { segmentStart, splitSegment } from "./edit";
import { addSeam, removeSeam, seamAt } from "./seams";

/**
 * Mover só um trecho da borda (Fase 10.5): estreitar o joelho sem mexer no
 * quadril. Cada segmento do molde é uma reta ou uma cúbica só, que não fica
 * parada fora do trecho; então a borda ganha um ponto na altura pedida e só
 * ele se move, e as duas metades viram a transição até as pontas, que ficam
 * no lugar. A borda costurada ganha um ponto no mesmo lugar (pela fração do
 * comprimento, a mesma conta das costuras na Prova), e a costura vira duas:
 * nada se descostura e o formato do molde não muda.
 *
 * O pique do segmento vai junto para a metade em que cai; acabamento preso ao
 * segmento e pence recusam (ver `LocalSkipReason`).
 *
 * Com um ponto já perto (`LOCAL_SNAP_MM`), ele é o que se move: repetir o
 * ajuste não enche a borda de pontos, e a borda costurada, que ganhou o
 * ponto pela vizinha, usa o mesmo quando chega a vez dela.
 */
export type LocalMove = {
  /** Segmento do molde, na numeração do documento recebido. */
  edge: SeamEdge;
  /** Onde, pela fração do comprimento do segmento (0 = início, 1 = fim). */
  at: number;
  /** Quanto, em mm (positivo = para fora). */
  mm: number;
};

/** Um ponto a até esta distância (mm, ao longo da borda) é usado em vez de pôr outro. */
export const LOCAL_SNAP_MM = 20;

const round = (v: number) => Math.round(v * 10) / 10;
const key = (e: SeamEdge) => `${e.piece}#${e.segment}`;
const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Parâmetro da cúbica no ponto a uma fração `u` do comprimento (amostrada). */
function cubicParamAt(a: Point, c1: Point, c2: Point, b: Point, u: number): number {
  const N = 256;
  const at = (t: number): Point => {
    const s = 1 - t;
    return {
      x: s * s * s * a.x + 3 * s * s * t * c1.x + 3 * s * t * t * c2.x + t * t * t * b.x,
      y: s * s * s * a.y + 3 * s * s * t * c1.y + 3 * s * t * t * c2.y + t * t * t * b.y,
    };
  };
  const lens = [0];
  let prev = a;
  for (let i = 1; i <= N; i++) {
    const p = at(i / N);
    lens.push(lens[i - 1]! + Math.hypot(p.x - prev.x, p.y - prev.y));
    prev = p;
  }
  const target = u * lens[N]!;
  let i = 1;
  while (i < N && lens[i]! < target) i++;
  const span = lens[i]! - lens[i - 1]!;
  return (i - 1 + (span > 0 ? (target - lens[i - 1]!) / span : 0)) / N;
}

/** Parâmetro do segmento `index` no ponto a uma fração `u` do comprimento. */
function paramAt(p: Piece, index: number, u: number): number {
  const seg = p.outline[index]!;
  if (seg.kind === "line") return u;
  return cubicParamAt(p.points[segmentStart(p, index)]!, seg.c1, seg.c2, p.points[seg.to]!, u);
}

/**
 * Por que um trecho não pôde ser movido: dobra; gancho costurado com o próprio par; acabamento preso
 * ao segmento (pesponto, zíper, pedraria de borda) ou pence, que dividir desfaria; `ponta`: o lugar cai
 * a até `LOCAL_SNAP_MM` da ponta da borda (é a borda inteira que se move ali, não um trecho); `forma`:
 * mover viraria a peça do avesso.
 */
export type LocalSkipReason = "dobra" | "gancho" | "acabamento" | "pence" | "ponta" | "forma";

/** O que, preso ao segmento, impede dividi-lo. O pique não impede: vai junto para a metade em que cai. */
function blocker(p: Piece, index: number): LocalSkipReason | null {
  if (p.fold === index) return "dobra";
  const on = (list: readonly object[] | undefined) => !!list?.some((f) => "segment" in f && f.segment === index);
  if (on(p.finishes)) return "acabamento";
  if (on(p.darts)) return "pence";
  return null;
}

/** Divide o segmento na fração `u` do comprimento, levando os piques dele para a metade em que caem. */
function splitAt(doc: PatternDocument, pieceId: string, index: number, u: number): { doc: PatternDocument; pointId: string } | null {
  const piece = doc.pieces.find((p) => p.id === pieceId)!;
  const notches = (piece.notches ?? []).filter((n) => n.segment === index);
  const r = splitSegment(doc, pieceId, index, paramAt(piece, index, u));
  if (!r.pointId) return null;
  if (notches.length === 0) return { doc: r.doc, pointId: r.pointId };
  // A fração do pique é pelo comprimento, a mesma conta da divisão.
  const clampT = (t: number) => Math.round(Math.min(0.98, Math.max(0.02, t)) * 1000) / 1000;
  const moved = notches.map((n) => (n.t < u ? { ...n, segment: index, t: clampT(n.t / u) } : { ...n, segment: index + 1, t: clampT((n.t - u) / (1 - u)) }));
  return {
    doc: { ...r.doc, pieces: r.doc.pieces.map((p) => (p.id === pieceId ? { ...p, notches: [...(p.notches ?? []), ...moved] } : p)) },
    pointId: r.pointId,
  };
}

/** Segmentos de `startId` até `endId`, pela ordem do contorno (a borda original, já dividida ou não). */
function chainOf(p: Piece, startId: string, endId: string): number[] | null {
  const n = p.outline.length;
  const first = p.outline.findIndex((_, i) => segmentStart(p, i) === startId);
  if (first < 0) return null;
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const i = (first + k) % n;
    out.push(i);
    if (p.outline[i]!.to === endId) return out;
  }
  return null;
}

/**
 * Divide o segmento `index` na fração `u` do comprimento e a borda costurada a
 * ele no lugar correspondente; a costura vira duas. Devolve o ponto criado,
 * ou o motivo da recusa.
 */
function splitWithSeam(doc: PatternDocument, edge: SeamEdge, u: number): { doc: PatternDocument; pointId: string } | { reason: LocalSkipReason } {
  const piece = doc.pieces.find((p) => p.id === edge.piece)!;
  const own = blocker(piece, edge.segment);
  if (own) return { reason: own };
  const seam = seamAt(doc, edge);
  if (!seam) return splitAt(doc, edge.piece, edge.segment, u) ?? { reason: "forma" };
  const other = key(seam.a) === key(edge) ? seam.b : seam.a;
  // Gancho com o próprio par: o ponto cairia nos dois lados da mesma borda.
  if (key(other) === key(edge)) return { reason: "gancho" };
  const theirs = blocker(doc.pieces.find((p) => p.id === other.piece)!, other.segment);
  if (theirs) return { reason: theirs };
  const flip = seam.direction === "opposite";
  const uo = flip ? 1 - u : u;

  let next = removeSeam(doc, seam.id);
  const a = splitAt(next, edge.piece, edge.segment, u);
  if (!a) return { reason: "forma" };
  next = a.doc;
  // Na mesma parte, depois do segmento dividido, a numeração andou um.
  const otherIndex = other.piece === edge.piece && other.segment > edge.segment ? other.segment + 1 : other.segment;
  const edgeIndex = other.piece === edge.piece && edge.segment > other.segment ? edge.segment + 1 : edge.segment;
  const b = splitAt(next, other.piece, otherIndex, uo);
  if (!b) return { reason: "forma" };
  next = b.doc;
  const A1: SeamEdge = { piece: edge.piece, segment: edgeIndex };
  const A2: SeamEdge = { piece: edge.piece, segment: edgeIndex + 1 };
  const B1: SeamEdge = { piece: other.piece, segment: otherIndex };
  const B2: SeamEdge = { piece: other.piece, segment: otherIndex + 1 };
  const dir: Seam["direction"] = seam.direction;
  // Mesmo sentido: começo com começo. Oposto: a primeira metade de um com a segunda do outro.
  const pairs: [SeamEdge, SeamEdge][] = flip ? [[A1, B2], [A2, B1]] : [[A1, B1], [A2, B2]];
  for (const [x, y] of pairs) {
    const r = addSeam(next, x, y, dir);
    if (!r.seamId) return { reason: "forma" };
    next = r.doc;
  }
  // A primeira das duas fica com o id da costura original (quem guardou o id continua achando).
  const created = next.seams.at(-2)!;
  next = { ...next, seams: next.seams.map((s) => (s === created ? { ...s, id: seam.id } : s)) };
  return { doc: next, pointId: a.pointId };
}

/** Tangente (unitária) do segmento numa ponta: `end` = chegando ao fim, senão saindo do começo. */
function tangent(p: Piece, index: number, end: boolean): Point | null {
  const seg: Segment = p.outline[index]!;
  const a = p.points[segmentStart(p, index)]!;
  const b = p.points[seg.to]!;
  const cands = seg.kind === "line" ? [[a, b]] : end ? [[seg.c2, b], [seg.c1, b], [a, b]] : [[a, seg.c1], [a, seg.c2], [a, b]];
  for (const [from, to] of cands) {
    const l = Math.hypot(to!.x - from!.x, to!.y - from!.y);
    if (l > 1e-6) return { x: (to!.x - from!.x) / l, y: (to!.y - from!.y) / l };
  }
  return null;
}

/** Virada maior que esta (graus) entre a borda que chega e a que sai faz do ponto um canto. */
export const LOCAL_CORNER_DEG = 20;

function isCorner(p: Piece, pointId: string): boolean {
  const inIdx = p.outline.findIndex((s) => s.to === pointId);
  if (inIdx < 0) return true;
  const tin = tangent(p, inIdx, true);
  const tout = tangent(p, (inIdx + 1) % p.outline.length, false);
  if (!tin || !tout) return true;
  const cos = Math.max(-1, Math.min(1, tin.x * tout.x + tin.y * tout.y));
  return (Math.acos(cos) * 180) / Math.PI > LOCAL_CORNER_DEG;
}

/**
 * Move o ponto do contorno `mm` para fora (pela média das duas tangentes), com
 * as alças vizinhas junto. Recusa ponta da dobra e o que viraria a peça do avesso.
 */
function movePointOut(doc: PatternDocument, pieceId: string, pointId: string, mm: number): PatternDocument {
  let changed = false;
  const pieces = doc.pieces.map((p) => {
    if (p.id !== pieceId) return p;
    const n = p.outline.length;
    const inIdx = p.outline.findIndex((s) => s.to === pointId);
    if (inIdx < 0) return p;
    const outIdx = (inIdx + 1) % n;
    if (p.fold === inIdx || p.fold === outIdx) return p;
    const orient = Math.sign(signedArea(flattenOutline(p).polygon));
    const tin = tangent(p, inIdx, true);
    const tout = tangent(p, outIdx, false);
    if (!tin || !tout || orient === 0) return p;
    const tx = tin.x + tout.x;
    const ty = tin.y + tout.y;
    const tl = Math.hypot(tx, ty);
    if (tl < 1e-6) return p;
    // Normal para fora como em moveSegment: com área positiva, à direita do sentido.
    const d = { x: (ty / tl) * orient * mm, y: (-tx / tl) * orient * mm };
    const mv = (q: Point): Point => ({ x: round(q.x + d.x), y: round(q.y + d.y) });
    const outline = p.outline.map((s, i): Segment => {
      if (s.kind !== "cubic") return s;
      if (i === inIdx && i === outIdx) return { ...s, c1: mv(s.c1), c2: mv(s.c2) };
      if (i === inIdx) return { ...s, c2: mv(s.c2) };
      if (i === outIdx) return { ...s, c1: mv(s.c1) };
      return s;
    });
    const moved: Piece = { ...p, points: { ...p.points, [pointId]: mv(p.points[pointId]!) }, outline };
    const area = signedArea(flattenOutline(moved).polygon);
    if (Math.sign(area) !== orient || Math.abs(area) < 1) return p;
    changed = true;
    return moved;
  });
  return changed ? { ...doc, pieces } : doc;
}

export type LocalMoveResult = {
  doc: PatternDocument;
  /** O que entrou e o ponto que se moveu (na parte da borda). */
  applied: (LocalMove & { pointId: string })[];
  skipped: (LocalMove & { reason: LocalSkipReason })[];
};

/**
 * Move cada borda só no lugar `at`. As bordas se referem ao documento
 * recebido, mesmo que um movimento anterior tenha dividido a borda (ou a
 * costurada a ela): cada uma é achada pelos pontos das pontas.
 */
export function moveEdgesAt(doc: PatternDocument, moves: readonly LocalMove[]): LocalMoveResult {
  const applied: LocalMoveResult["applied"] = [];
  const skipped: LocalMoveResult["skipped"] = [];
  let next = doc;
  for (const move of moves) {
    const original = doc.pieces.find((p) => p.id === move.edge.piece);
    const seg = original?.outline[move.edge.segment];
    if (!original || !seg || !(move.at >= 0 && move.at <= 1) || !Number.isFinite(move.mm) || move.mm === 0 || Math.abs(move.mm) > 1000) {
      skipped.push({ ...move, reason: "forma" });
      continue;
    }
    const startId = segmentStart(original, move.edge.segment);
    const piece = next.pieces.find((p) => p.id === move.edge.piece)!;
    const chain = chainOf(piece, startId, seg.to);
    if (!chain) {
      skipped.push({ ...move, reason: "forma" });
      continue;
    }
    const lens = segmentLengths(piece);
    const total = chain.reduce((s, i) => s + lens[i]!, 0);
    const target = move.at * total;
    // Pontos da borda (as pontas e os de dentro) e onde ficam ao longo dela.
    let acc = 0;
    let best: { id: string; dist: number } | null = null;
    const stops: { id: string; pos: number }[] = [{ id: startId, pos: 0 }];
    for (const i of chain) {
      acc += lens[i]!;
      stops.push({ id: piece.outline[i]!.to, pos: acc });
    }
    for (const s of stops) {
      const dist = Math.abs(s.pos - target);
      if (dist <= LOCAL_SNAP_MM && (!best || dist < best.dist)) best = { id: s.id, dist };
    }
    // Perto de um canto da borda (cintura com lateral), mexer nele leva a borda vizinha junto: isso é mover a
    // borda inteira. A ponta sem canto (o ponto do joelho de um ajuste anterior) é o lugar certo.
    if (best && (best.id === startId || best.id === seg.to) && isCorner(piece, best.id)) {
      skipped.push({ ...move, reason: "ponta" });
      continue;
    }
    let pointId = best?.id ?? null;
    let working = next;
    if (!pointId) {
      // O segmento da borda em que o lugar cai, e a fração dentro dele.
      let before = 0;
      let k = chain[chain.length - 1]!;
      for (const i of chain) {
        if (target <= before + lens[i]!) {
          k = i;
          break;
        }
        before += lens[i]!;
      }
      const u = Math.min(1, Math.max(0, (target - before) / lens[k]!));
      const split = splitWithSeam(working, { piece: move.edge.piece, segment: k }, u);
      if ("reason" in split) {
        skipped.push({ ...move, reason: split.reason });
        continue;
      }
      working = split.doc;
      pointId = split.pointId;
    }
    const moved = movePointOut(working, move.edge.piece, pointId, move.mm);
    if (moved === working) {
      skipped.push({ ...move, reason: "forma" });
      continue;
    }
    next = moved;
    applied.push({ ...move, pointId });
  }
  return { doc: next, applied, skipped };
}
