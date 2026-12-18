import {
  pieceAtSize,
  SEAM_EASE_MAX,
  SEAM_TOLERANCE_DEFAULT,
  SEAM_TOLERANCE_MAX,
  segmentLengths,
  type PatternDocument,
  type Seam,
  type SeamEdge,
} from "./pattern";

/**
 * Costuras do molde: pares de segmentos que se unem na Prova. Operações
 * puras, como as de `edit.ts`: devolvem documento novo, ou o mesmo quando a
 * operação não faz sentido.
 */

const edgeKey = (e: SeamEdge) => `${e.piece}#${e.segment}`;

function edgeExists(doc: PatternDocument, e: SeamEdge): boolean {
  const piece = doc.pieces.find((p) => p.id === e.piece);
  return !!piece && Number.isInteger(e.segment) && e.segment >= 0 && e.segment < piece.outline.length;
}

/** A costura que usa este segmento, se houver. */
export function seamAt(doc: PatternDocument, edge: SeamEdge): Seam | undefined {
  const key = edgeKey(edge);
  return doc.seams.find((s) => edgeKey(s.a) === key || edgeKey(s.b) === key);
}

/**
 * Costura dois segmentos. Recusa segmento inexistente, já costurado ou
 * dobra. O mesmo segmento dos dois lados só vale em parte de cortar par:
 * costura com o par espelhado (gancho), por padrão começo com começo.
 */
export function addSeam(
  doc: PatternDocument,
  a: SeamEdge,
  b: SeamEdge,
  direction?: Seam["direction"],
): { doc: PatternDocument; seamId: string | null } {
  if (!edgeExists(doc, a) || !edgeExists(doc, b)) return { doc, seamId: null };
  const self = edgeKey(a) === edgeKey(b);
  if (self && doc.pieces.find((p) => p.id === a.piece)?.cutPair !== true) return { doc, seamId: null };
  const isFold = (e: SeamEdge) => doc.pieces.find((p) => p.id === e.piece)?.fold === e.segment;
  if (isFold(a) || isFold(b)) return { doc, seamId: null };
  if (seamAt(doc, a) || seamAt(doc, b)) return { doc, seamId: null };
  const used = new Set(doc.seams.map((s) => s.id));
  let n = 1;
  while (used.has(`costura${n}`)) n++;
  const seam: Seam = { id: `costura${n}`, a: { ...a }, b: { ...b }, direction: direction ?? (self ? "same" : "opposite") };
  return { doc: { ...doc, seams: [...doc.seams, seam] }, seamId: seam.id };
}

/** Troca o sentido da costura (oposto ↔ mesmo). */
export function flipSeam(doc: PatternDocument, seamId: string): PatternDocument {
  if (!doc.seams.some((s) => s.id === seamId)) return doc;
  return {
    ...doc,
    seams: doc.seams.map((s) => (s.id === seamId ? { ...s, direction: s.direction === "opposite" ? "same" : "opposite" } : s)),
  };
}

export function removeSeam(doc: PatternDocument, seamId: string): PatternDocument {
  const seams = doc.seams.filter((s) => s.id !== seamId);
  return seams.length === doc.seams.length ? doc : { ...doc, seams };
}

/**
 * Ajusta as costuras de uma parte depois de uma edição que renumerou os
 * segmentos dela. `map` leva o índice antigo ao novo; `null` desfaz a
 * costura (o segmento sumiu ou mudou de comprimento por divisão).
 */
export function remapSeams(
  doc: PatternDocument,
  pieceId: string,
  map: (segment: number) => number | null,
): PatternDocument {
  let changed = false;
  const seams: Seam[] = [];
  for (const seam of doc.seams) {
    const move = (e: SeamEdge): SeamEdge | null => {
      if (e.piece !== pieceId) return e;
      const to = map(e.segment);
      return to === null ? null : to === e.segment ? e : { ...e, segment: to };
    };
    const a = move(seam.a);
    const b = move(seam.b);
    if (!a || !b) {
      changed = true;
      continue;
    }
    if (a !== seam.a || b !== seam.b) changed = true;
    seams.push(a === seam.a && b === seam.b ? seam : { ...seam, a, b });
  }
  return changed ? { ...doc, seams } : doc;
}

/** Tira as costuras que tocam a parte (ao apagá-la). */
export function dropPieceSeams(doc: PatternDocument, pieceId: string): PatternDocument {
  return remapSeams(doc, pieceId, () => null);
}

/**
 * Segmentos que "continuam" este do outro lado das costuras: quem alonga a
 * barra da frente quase sempre alonga a das costas, senão a costura lateral
 * fica com comprimentos diferentes. Para cada ponta do segmento, olha o
 * vizinho que toca a ponta; se ele é costurado, o segmento que toca a ponta
 * correspondente do outro lado da costura entra na lista, e a busca segue
 * dali. A dobra não é atravessada (a metade espelhada é o próprio segmento).
 * Não inclui o segmento de partida.
 */
export function continuationSegments(doc: PatternDocument, edge: SeamEdge): SeamEdge[] {
  const byId = new Map(doc.pieces.map((p) => [p.id, p]));
  if (!edgeExists(doc, edge)) return [];
  const seen = new Set([edgeKey(edge)]);
  const out: SeamEdge[] = [];
  const queue: SeamEdge[] = [edge];
  while (queue.length) {
    const cur = queue.shift()!;
    const n = byId.get(cur.piece)!.outline.length;
    // Vizinho que termina no começo do segmento e vizinho que sai do fim dele.
    const ends = [
      { segment: (cur.segment - 1 + n) % n, atEnd: true },
      { segment: (cur.segment + 1) % n, atEnd: false },
    ];
    for (const { segment, atEnd } of ends) {
      const neighbor = { piece: cur.piece, segment };
      const seam = seamAt(doc, neighbor);
      // Costura com o próprio par (gancho): do outro lado está o mesmo segmento do molde.
      if (!seam || edgeKey(seam.a) === edgeKey(seam.b)) continue;
      const mine = edgeKey(seam.a) === edgeKey(neighbor);
      const other = mine ? seam.b : seam.a;
      // A ponta do vizinho que toca o segmento casa com qual ponta do outro lado?
      const otherAtEnd = seam.direction === "same" ? atEnd : !atEnd;
      const m = byId.get(other.piece)!.outline.length;
      // Fim do outro lado → o segmento seguinte sai dali; começo → o anterior chega ali.
      const next = { piece: other.piece, segment: otherAtEnd ? (other.segment + 1) % m : (other.segment - 1 + m) % m };
      const key = edgeKey(next);
      if (seen.has(key)) continue;
      seen.add(key);
      if (byId.get(next.piece)!.fold === next.segment) continue;
      out.push(next);
      queue.push(next);
    }
  }
  return out;
}

export type SeamLength = {
  a: number;
  b: number;
  /** a − b, em mm. */
  diff: number;
  /** Embebimento combinado da costura (mm, positivo = o lado `a` maior); 0 sem embebimento. */
  ease: number;
  /** O que sobra além do embebimento: `diff − ease`, em mm. É isto que a tolerância confere. */
  off: number;
};

/** Diferença aceita além do embebimento, em mm. */
export const seamTolerance = (seam: Seam): number => seam.tolerance ?? SEAM_TOLERANCE_DEFAULT;

/**
 * Comprimento dos dois lados de cada costura, em mm, no tamanho pedido (ou
 * no base). Para avisar quando um lado é maior que o outro além do
 * embebimento combinado (erro de desenho ou de gradação).
 */
export function seamLengths(doc: PatternDocument, size = doc.baseSize): Map<string, SeamLength> {
  const lengths = new Map<string, number[]>();
  for (const piece of doc.pieces) lengths.set(piece.id, segmentLengths(pieceAtSize(piece, size)));
  const out = new Map<string, SeamLength>();
  for (const seam of doc.seams) {
    const a = lengths.get(seam.a.piece)?.[seam.a.segment];
    const b = lengths.get(seam.b.piece)?.[seam.b.segment];
    if (a === undefined || b === undefined) continue;
    const ease = seam.ease ?? 0;
    out.set(seam.id, { a, b, diff: a - b, ease, off: a - b - ease });
  }
  return out;
}

export type SeamGradeIssue = {
  seamId: string;
  /** Tamanhos onde |diff − embebimento| passa da tolerância da costura. */
  bySize: Record<string, SeamLength>;
};

/**
 * Confere o casamento de todas as costuras em todos os tamanhos da grade: a
 * diferença entre os lados, descontado o embebimento combinado (`ease`),
 * contra a tolerância de cada costura (`tolerance`, padrão
 * `SEAM_TOLERANCE_DEFAULT`). Devolve só as costuras que passam dela em pelo
 * menos um tamanho.
 */
export function seamIssuesAcrossSizes(doc: PatternDocument): SeamGradeIssue[] {
  if (doc.seams.length === 0 || doc.sizes.length === 0) return [];
  const bySizeMap = new Map<string, Map<string, SeamLength>>();
  for (const size of doc.sizes) bySizeMap.set(size, seamLengths(doc, size));
  const issues: SeamGradeIssue[] = [];
  for (const seam of doc.seams) {
    const limit = seamTolerance(seam) + 1e-9;
    const bySize: Record<string, SeamLength> = {};
    for (const size of doc.sizes) {
      const len = bySizeMap.get(size)?.get(seam.id);
      if (len && Math.abs(len.off) > limit) bySize[size] = len;
    }
    if (Object.keys(bySize).length > 0) issues.push({ seamId: seam.id, bySize });
  }
  return issues;
}

const round01 = (v: number) => Math.round(v * 10) / 10 + 0;

function mapSeam(doc: PatternDocument, seamId: string, fn: (s: Seam) => Seam): PatternDocument {
  let changed = false;
  const seams = doc.seams.map((s) => {
    if (s.id !== seamId) return s;
    const next = fn(s);
    if (next !== s) changed = true;
    return next;
  });
  return changed ? { ...doc, seams } : doc;
}

/**
 * Embebimento combinado da costura, em mm: positivo quando o lado `a` é o
 * maior (é ele que embebe), negativo quando é o `b`; 0 tira. Recusa além de
 * ±`SEAM_EASE_MAX`. Vale para todos os tamanhos: a gradação mantém a mesma
 * folga.
 */
export function setSeamEase(doc: PatternDocument, seamId: string, easeMm: number): PatternDocument {
  if (!Number.isFinite(easeMm) || Math.abs(easeMm) > SEAM_EASE_MAX) return doc;
  const ease = round01(easeMm);
  return mapSeam(doc, seamId, (s) => {
    if ((s.ease ?? 0) === ease) return s;
    const next = { ...s };
    if (ease === 0) delete next.ease;
    else next.ease = ease;
    return next;
  });
}

/** Tolerância da costura, em mm (0 a `SEAM_TOLERANCE_MAX`); `null` volta ao padrão. */
export function setSeamTolerance(doc: PatternDocument, seamId: string, toleranceMm: number | null): PatternDocument {
  if (toleranceMm !== null && (!Number.isFinite(toleranceMm) || toleranceMm < 0 || toleranceMm > SEAM_TOLERANCE_MAX)) return doc;
  const tol = toleranceMm === null || round01(toleranceMm) === SEAM_TOLERANCE_DEFAULT ? undefined : round01(toleranceMm);
  return mapSeam(doc, seamId, (s) => {
    if (s.tolerance === tol) return s;
    const next = { ...s };
    if (tol === undefined) delete next.tolerance;
    else next.tolerance = tol;
    return next;
  });
}
