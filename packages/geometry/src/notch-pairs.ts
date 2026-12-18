import { edgeNames } from "./edge-names";
import { segmentPolyline } from "./finishes";
import { addNotch, type Notch } from "./notches-darts";
import { pieceAtSize, segmentLengths, type PatternDocument, type Piece } from "./pattern";
import { distance } from "./polygon";
import { seamAt, seamTolerance } from "./seams";

/**
 * Piques nos dois lados da costura (Fase 12.8). O pique do outro lado é
 * **gravado** (decisão 3 do Paulo, 16/12/2026): vira um pique comum, que a
 * modelista pode mover, e os dois apontam um para o outro (`pairOf`). O
 * editor avisa quando eles se desencontram (`notchPairIssues`).
 *
 * Correspondência pela fração do comprimento: em costura `opposite` o `t`
 * vira `1 − t`, em `same` fica `t`. Como `t` já é fração do comprimento, o
 * embebimento combinado se distribui por igual ao longo da costura.
 */

/** Um lugar no contorno: segmento e fração `t` do comprimento dele. */
export type SeamPosition = { piece: string; segment: number; t: number };

/**
 * O lugar correspondente do outro lado da costura. `null` quando o segmento
 * não é costurado ou é costurado com o próprio par (gancho): lá o pique já
 * aparece no par espelhado.
 */
export function acrossSeam(doc: PatternDocument, pos: SeamPosition): SeamPosition | null {
  const seam = seamAt(doc, pos);
  if (!seam) return null;
  if (seam.a.piece === seam.b.piece && seam.a.segment === seam.b.segment) return null;
  const mine = seam.a.piece === pos.piece && seam.a.segment === pos.segment;
  const other = mine ? seam.b : seam.a;
  const t = seam.direction === "opposite" ? 1 - pos.t : pos.t;
  return { piece: other.piece, segment: other.segment, t: Math.round(t * 1000) / 1000 };
}

/** Distância (mm, no tamanho base) até a qual um pique que já está do outro lado é aproveitado. */
export const PAIR_SNAP_MM = 2;

const findPiece = (doc: PatternDocument, id: string) => doc.pieces.find((p) => p.id === id);
const findNotch = (doc: PatternDocument, piece: string, notch: string) => findPiece(doc, piece)?.notches?.find((n) => n.id === notch);
const sameRef = (n: Notch, piece: string, notch: string) => n.pairOf?.piece === piece && n.pairOf.notch === notch;

/** Troca um pique da parte, sem validar (quem chama garante o `t`). */
function patchNotch(doc: PatternDocument, pieceId: string, notchId: string, fn: (n: Notch) => Notch): PatternDocument {
  let changed = false;
  const pieces = doc.pieces.map((p) => {
    if (p.id !== pieceId || !p.notches) return p;
    const notches = p.notches.map((n) => {
      if (n.id !== notchId) return n;
      const next = fn(n);
      if (next !== n) changed = true;
      return next;
    });
    return changed ? { ...p, notches } : p;
  });
  return changed ? { ...doc, pieces } : doc;
}

const withoutPair = (n: Notch): Notch => {
  if (!n.pairOf) return n;
  const { pairOf: _gone, ...rest } = n;
  return rest;
};

/** Desliga o pique do par (os dois lados). Os piques ficam onde estão. */
export function unlinkNotch(doc: PatternDocument, pieceId: string, notchId: string): PatternDocument {
  const notch = findNotch(doc, pieceId, notchId);
  if (!notch?.pairOf) return doc;
  const pair = notch.pairOf;
  let next = patchNotch(doc, pieceId, notchId, withoutPair);
  const other = findNotch(next, pair.piece, pair.notch);
  if (other && sameRef(other, pieceId, notchId)) next = patchNotch(next, pair.piece, pair.notch, withoutPair);
  return next;
}

export type PairNotchResult = { doc: PatternDocument; partner: { piece: string; notch: string } | null; error?: string };

/**
 * "Repetir do outro lado": cria o pique na costura parceira, no `t` certo, e
 * liga os dois. Se já houver um pique livre a até `PAIR_SNAP_MM` do lugar,
 * ele é aproveitado (e posto no lugar exato). Um par antigo deste pique é
 * desligado.
 */
export function pairNotchAcrossSeam(doc: PatternDocument, pieceId: string, notchId: string): PairNotchResult {
  const notch = findNotch(doc, pieceId, notchId);
  if (!notch) return { doc, partner: null, error: "O pique não existe." };
  const seam = seamAt(doc, { piece: pieceId, segment: notch.segment });
  if (!seam) return { doc, partner: null, error: "Este segmento não está costurado: costure antes de repetir o pique." };
  const target = acrossSeam(doc, { piece: pieceId, segment: notch.segment, t: notch.t });
  if (!target) return { doc, partner: null, error: "Costura com o próprio par: o pique já aparece no par espelhado." };
  const other = findPiece(doc, target.piece)!;
  const otherLen = segmentLengths(other)[target.segment] ?? 0;
  const existing = (other.notches ?? []).find(
    (n) =>
      !(other.id === pieceId && n.id === notchId) &&
      n.segment === target.segment &&
      Math.abs(n.t - target.t) * otherLen <= PAIR_SNAP_MM &&
      (!n.pairOf || sameRef(n, pieceId, notchId)),
  );
  let next = doc;
  if (notch.pairOf && !(existing && notch.pairOf.piece === other.id && notch.pairOf.notch === existing.id)) {
    next = unlinkNotch(next, pieceId, notchId);
  }
  let partnerId: string;
  if (existing) {
    partnerId = existing.id;
    next = patchNotch(next, other.id, existing.id, (n) => ({ ...n, t: target.t, pairOf: { piece: pieceId, notch: notchId } }));
  } else {
    const created = addNotch(next, other.id, {
      segment: target.segment,
      t: target.t,
      ...(notch.count === 2 ? { count: 2 as const } : {}),
      ...(notch.label ? { label: notch.label } : {}),
    });
    if (!created.notchId) return { doc, partner: null, error: "Não deu para pôr o pique do outro lado." };
    partnerId = created.notchId;
    next = patchNotch(created.doc, other.id, partnerId, (n) => ({ ...n, pairOf: { piece: pieceId, notch: notchId } }));
  }
  next = patchNotch(next, pieceId, notchId, (n) => ({ ...n, pairOf: { piece: other.id, notch: partnerId } }));
  return { doc: next, partner: { piece: other.id, notch: partnerId } };
}

/** Leva o par deste pique de volta ao lugar certo do outro lado da costura (o vínculo continua). */
export function realignNotchPair(doc: PatternDocument, pieceId: string, notchId: string): PatternDocument {
  const notch = findNotch(doc, pieceId, notchId);
  if (!notch?.pairOf) return doc;
  const pair = notch.pairOf;
  const target = acrossSeam(doc, { piece: pieceId, segment: notch.segment, t: notch.t });
  if (!target || target.piece !== pair.piece || !findNotch(doc, pair.piece, pair.notch)) return doc;
  return patchNotch(doc, pair.piece, pair.notch, (n) =>
    n.segment === target.segment && n.t === target.t ? n : { ...n, segment: target.segment, t: target.t },
  );
}

export type NotchPairIssue = {
  piece: string;
  notch: string;
  /** `sumiu`: o pique do outro lado não existe mais; `fora`: os dois não estão mais na mesma costura; `desencontrado`: passam da tolerância da costura. */
  kind: "sumiu" | "fora" | "desencontrado";
  /** O par (quando existe). */
  pair: { piece: string; notch: string };
  /** Quanto se desencontram ao longo da borda do par, em mm (o maior entre os tamanhos). */
  mm?: number;
  /** Tolerância da costura, em mm. */
  toleranceMm?: number;
};

/**
 * Pares de piques que não batem mais. Cada par aparece uma vez. Um vínculo
 * quebrado nunca invalida o molde: vira aviso aqui.
 */
export function notchPairIssues(doc: PatternDocument): NotchPairIssue[] {
  const out: NotchPairIssue[] = [];
  const seen = new Set<string>();
  const lengthsBySize = new Map<string, Map<string, number[]>>();
  const lengthAt = (size: string, piece: Piece) => {
    let bySize = lengthsBySize.get(size);
    if (!bySize) lengthsBySize.set(size, (bySize = new Map()));
    let l = bySize.get(piece.id);
    if (!l) bySize.set(piece.id, (l = segmentLengths(pieceAtSize(piece, size))));
    return l;
  };
  for (const piece of doc.pieces) {
    for (const n of piece.notches ?? []) {
      if (!n.pairOf) continue;
      const pair = n.pairOf;
      const key = [`${piece.id}/${n.id}`, `${pair.piece}/${pair.notch}`].sort().join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      const otherPiece = findPiece(doc, pair.piece);
      const other = otherPiece?.notches?.find((x) => x.id === pair.notch);
      if (!otherPiece || !other) {
        out.push({ piece: piece.id, notch: n.id, kind: "sumiu", pair });
        continue;
      }
      const target = acrossSeam(doc, { piece: piece.id, segment: n.segment, t: n.t });
      if (!target || target.piece !== otherPiece.id || target.segment !== other.segment) {
        out.push({ piece: piece.id, notch: n.id, kind: "fora", pair });
        continue;
      }
      const seam = seamAt(doc, { piece: piece.id, segment: n.segment })!;
      const tol = seamTolerance(seam);
      let mm = 0;
      for (const size of doc.sizes.length ? doc.sizes : [doc.baseSize]) {
        mm = Math.max(mm, Math.abs(other.t - target.t) * (lengthAt(size, otherPiece)[other.segment] ?? 0));
      }
      if (mm > tol + 1e-9) out.push({ piece: piece.id, notch: n.id, kind: "desencontrado", pair, mm: Math.round(mm * 10) / 10, toleranceMm: tol });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Piques antitorção da perna (jeans)

/** Altura do quadril: fração da profundidade do gancho, a partir da cintura (~2/3 a 3/4 na prática). */
export const ANTITWIST_HIP_FRACTION = 0.7;
/** Joelho: abaixo do gancho, esta fração da profundidade do gancho (~32 cm numa profundidade de 28 cm). */
export const ANTITWIST_KNEE_FROM_CROTCH = 1.15;
/** Pique da barra na entreperna: esta distância (mm) acima da linha da barra. */
export const ANTITWIST_HEM_RISE_MM = 100;
/** Pique já existente a até esta distância (mm) do lugar conta como o mesmo. */
const ANTITWIST_SAME_MM = 5;

export type AntiTwistResult = {
  doc: PatternDocument;
  /** Piques novos nesta parte. */
  added: number;
  /** Pares criados ou ligados do outro lado. */
  paired: number;
  /** Avisos em português (o que ficou de fora e por quê). */
  warnings: string[];
  /** Quando recusa (a parte não é uma perna). */
  error?: string;
};

type Target = { label: string; y: number; edges: number[] };

/** Primeiro lugar (segmento e `t`) das bordas onde o contorno passa pela altura `y`, no tamanho base. */
function positionAtHeight(piece: Piece, edges: number[], y: number): { segment: number; t: number } | null {
  for (const segment of edges) {
    const poly = segmentPolyline(piece, segment);
    let total = 0;
    for (let i = 1; i < poly.length; i++) total += distance(poly[i - 1]!, poly[i]!);
    if (total < 1e-6) continue;
    let walked = 0;
    for (let i = 1; i < poly.length; i++) {
      const a = poly[i - 1]!;
      const b = poly[i]!;
      const step = distance(a, b);
      const lo = Math.min(a.y, b.y);
      const hi = Math.max(a.y, b.y);
      if (y >= lo - 1e-9 && y <= hi + 1e-9 && hi - lo > 1e-9) {
        const t = (walked + step * ((y - a.y) / (b.y - a.y))) / total;
        // Junto à ponta do segmento o pique encosta no 2% / 98% (no máximo 2% do comprimento).
        return { segment, t: Math.min(0.98, Math.max(0.02, t)) };
      }
      walked += step;
    }
  }
  return null;
}

/**
 * "+ piques antitorção (jeans)": divide os piques entre a lateral (quadril,
 * altura do gancho, joelho) e a entreperna (joelho, barra), achadas por
 * `edgeNames`, e já cria o par de cada um do outro lado da costura. As
 * alturas saem da própria parte, no tamanho base (Y para baixo, como em
 * `edgeNames`): cintura no alto da lateral, gancho no alto da entreperna,
 * barra embaixo. O que não cabe (joelho num short) fica de fora, com aviso.
 */
export function addAntiTwistNotches(doc: PatternDocument, pieceId: string): AntiTwistResult {
  const piece = findPiece(doc, pieceId);
  const names = edgeNames(doc)[pieceId] ?? [];
  const lateral = names.flatMap((n, i) => (n?.startsWith("lateral") ? [i] : []));
  const inseam = names.flatMap((n, i) => (n?.startsWith("entrepernas") ? [i] : []));
  const refuse = (error: string): AntiTwistResult => ({ doc, added: 0, paired: 0, warnings: [], error });
  if (!piece || lateral.length === 0 || inseam.length === 0) {
    return refuse("Os piques antitorção são para a perna da calça: a parte precisa ter a lateral e a entreperna costuradas.");
  }
  const ys = (edges: number[]) => edges.flatMap((i) => segmentPolyline(piece, i).map((p) => p.y));
  const waist = Math.min(...ys(lateral));
  const crotch = Math.min(...ys(inseam));
  const hem = Math.max(...ys(inseam), ...ys(lateral));
  const depth = crotch - waist;
  if (!(depth > 10) || !(hem - crotch > 10)) return refuse("Não deu para achar a cintura, o gancho e a barra desta parte.");

  const knee = crotch + ANTITWIST_KNEE_FROM_CROTCH * depth;
  const hemMark = hem - ANTITWIST_HEM_RISE_MM;
  const warnings: string[] = [];
  const targets: Target[] = [
    { label: "quadril", y: waist + ANTITWIST_HIP_FRACTION * depth, edges: lateral },
    { label: "gancho", y: crotch, edges: lateral },
  ];
  const kneeFits = knee < hem - 20;
  if (kneeFits) targets.push({ label: "joelho", y: knee, edges: lateral }, { label: "joelho", y: knee, edges: inseam });
  else warnings.push("A barra fica acima do joelho: sem os piques do joelho.");
  if (hemMark > (kneeFits ? knee : crotch) + 50) targets.push({ label: "barra", y: hemMark, edges: inseam });
  else warnings.push("A perna é curta demais para o pique da barra.");

  let next = doc;
  let added = 0;
  let paired = 0;
  const unsewn = new Set<string>();
  for (const target of targets) {
    const pos = positionAtHeight(piece, target.edges, target.y);
    if (!pos) {
      warnings.push(`O pique "${target.label}" ficou de fora (a borda não passa por essa altura).`);
      continue;
    }
    const cur = findPiece(next, pieceId)!;
    const len = segmentLengths(cur)[pos.segment] ?? 0;
    let id = (cur.notches ?? []).find((n) => n.segment === pos.segment && Math.abs(n.t - pos.t) * len <= ANTITWIST_SAME_MM)?.id;
    if (!id) {
      const r = addNotch(next, pieceId, { segment: pos.segment, t: pos.t, label: target.label });
      if (!r.notchId) continue;
      next = r.doc;
      id = r.notchId;
      added++;
    }
    const notch = findNotch(next, pieceId, id)!;
    if (notch.pairOf && findNotch(next, notch.pairOf.piece, notch.pairOf.notch)) continue;
    const pr = pairNotchAcrossSeam(next, pieceId, id);
    if (pr.partner) {
      next = pr.doc;
      paired++;
    } else {
      unsewn.add(names[pos.segment] ?? `segmento ${pos.segment + 1}`);
    }
  }
  if (unsewn.size > 0) warnings.push(`Sem costura em ${[...unsewn].join(", ")}: os piques ficaram só deste lado.`);
  return { doc: next, added, paired, warnings };
}
