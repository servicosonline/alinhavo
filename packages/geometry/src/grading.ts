import { stepGrading, type PatternDocument, type Piece, type Segment } from "./pattern";
import type { Point } from "./polygon";

/**
 * Edição da gradação. Lembrete do modelo: as coordenadas de cada ponto são as
 * do tamanho base; `grading[ponto][tamanho]` é o deslocamento em relação a ele.
 */

const round = (v: number) => Math.round(v * 10) / 10 + 0; // décimo de mm, sem -0
const ZERO: Point = { x: 0, y: 0 };
const TOLERANCE = 0.05; // mm

function mapPieces(doc: PatternDocument, fn: (p: Piece) => Piece): PatternDocument {
  return { ...doc, pieces: doc.pieces.map(fn) };
}

function withGrading(piece: Piece, grading: Record<string, Record<string, Point>>): Piece {
  const clean: Record<string, Record<string, Point>> = {};
  for (const [id, bySize] of Object.entries(grading)) {
    const kept = Object.fromEntries(Object.entries(bySize).filter(([, d]) => d.x !== 0 || d.y !== 0));
    if (Object.keys(kept).length) clean[id] = kept;
  }
  const next: Piece = { ...piece };
  if (Object.keys(clean).length) next.grading = clean;
  else delete next.grading;
  return next;
}

/**
 * Se o ponto anda o mesmo tanto a cada tamanho, devolve esse passo.
 * Sem gradação = passo zero. Gradação irregular = null.
 */
export function linearStep(piece: Piece, pointId: string, sizes: string[], baseSize: string): Point | null {
  const g = piece.grading?.[pointId];
  if (!g) return { ...ZERO };
  const base = sizes.indexOf(baseSize);
  if (base < 0) return null;
  const ref = sizes[base + 1] ? g[sizes[base + 1]!] ?? ZERO : sizes[base - 1] ? neg(g[sizes[base - 1]!] ?? ZERO) : ZERO;
  const expected = stepGrading(sizes, baseSize, ref);
  for (const size of sizes) {
    if (size === baseSize) continue;
    const d = g[size] ?? ZERO;
    const e = expected[size] ?? ZERO;
    if (Math.abs(d.x - e.x) > TOLERANCE || Math.abs(d.y - e.y) > TOLERANCE) return null;
  }
  return { x: round(ref.x), y: round(ref.y) };
}

const neg = (p: Point): Point => ({ x: -p.x + 0, y: -p.y + 0 });

/** O ponto anda `perStep` mm por tamanho (zero apaga a gradação do ponto). */
export function setPointStepGrading(doc: PatternDocument, pieceId: string, pointId: string, perStep: Point): PatternDocument {
  if (!Number.isFinite(perStep.x) || !Number.isFinite(perStep.y)) return doc;
  if (!doc.sizes.includes(doc.baseSize)) return doc;
  const step = { x: round(perStep.x), y: round(perStep.y) };
  return mapPieces(doc, (p) => {
    if (p.id !== pieceId || !(pointId in p.points)) return p;
    const grading = { ...(p.grading ?? {}) };
    grading[pointId] = stepGrading(doc.sizes, doc.baseSize, step);
    return withGrading(p, grading);
  });
}

/** Deslocamento de um ponto num tamanho específico (null = não se move nesse tamanho). */
export function setPointGrading(
  doc: PatternDocument,
  pieceId: string,
  pointId: string,
  size: string,
  delta: Point | null,
): PatternDocument {
  if (size === doc.baseSize || !doc.sizes.includes(size)) return doc;
  if (delta && (!Number.isFinite(delta.x) || !Number.isFinite(delta.y))) return doc;
  return mapPieces(doc, (p) => {
    if (p.id !== pieceId || !(pointId in p.points)) return p;
    const grading = { ...(p.grading ?? {}) };
    const bySize = { ...(grading[pointId] ?? {}) };
    if (delta) bySize[size] = { x: round(delta.x), y: round(delta.y) };
    else delete bySize[size];
    grading[pointId] = bySize;
    return withGrading(p, grading);
  });
}

/**
 * Troca a lista de tamanhos (incluir, tirar, reordenar). O tamanho base precisa
 * continuar na lista; para trocar o base use `setBaseSize`.
 * Pontos com passo regular continuam regulares na grade nova (um tamanho novo
 * ganha o passo); os irregulares mantêm os valores dos tamanhos que ficaram.
 */
export function setSizes(doc: PatternDocument, sizes: string[]): PatternDocument {
  const clean = sizes.map((s) => s.trim()).filter(Boolean);
  if (clean.length === 0 || new Set(clean).size !== clean.length || !clean.includes(doc.baseSize)) return doc;
  if (clean.length === doc.sizes.length && clean.every((s, i) => s === doc.sizes[i])) return doc;

  const next = { ...doc, sizes: clean };
  return mapPieces(next, (p) => {
    if (!p.grading) return p;
    const grading: Record<string, Record<string, Point>> = {};
    for (const [id, bySize] of Object.entries(p.grading)) {
      const step = linearStep(p, id, doc.sizes, doc.baseSize);
      if (step) {
        grading[id] = stepGrading(clean, doc.baseSize, step);
      } else {
        grading[id] = Object.fromEntries(Object.entries(bySize).filter(([s]) => clean.includes(s)));
      }
    }
    return withGrading(p, grading);
  });
}

/**
 * Troca o tamanho base sem mudar nenhum tamanho: os pontos passam a ter as
 * coordenadas do novo base e todos os deslocamentos são recalculados a partir dele.
 */
export function setBaseSize(doc: PatternDocument, newBase: string): PatternDocument {
  if (newBase === doc.baseSize || !doc.sizes.includes(newBase)) return doc;
  const old = doc.baseSize;
  return {
    ...mapPieces(doc, (p) => {
      const at = (id: string): Point => p.grading?.[id]?.[newBase] ?? ZERO;
      const points: Record<string, Point> = {};
      for (const [id, q] of Object.entries(p.points)) {
        const d = at(id);
        points[id] = { x: round(q.x + d.x), y: round(q.y + d.y) };
      }
      let from = p.start;
      const outline = p.outline.map((seg): Segment => {
        const out: Segment =
          seg.kind === "line"
            ? seg
            : {
                ...seg,
                c1: { x: round(seg.c1.x + at(from).x), y: round(seg.c1.y + at(from).y) },
                c2: { x: round(seg.c2.x + at(seg.to).x), y: round(seg.c2.y + at(seg.to).y) },
              };
        from = seg.to;
        return out;
      });
      const grading: Record<string, Record<string, Point>> = {};
      for (const id of Object.keys(p.points)) {
        const shift = at(id);
        const bySize: Record<string, Point> = {};
        for (const size of doc.sizes) {
          if (size === newBase) continue;
          const d = size === old ? ZERO : p.grading?.[id]?.[size] ?? ZERO;
          bySize[size] = { x: round(d.x - shift.x), y: round(d.y - shift.y) };
        }
        grading[id] = bySize;
      }
      return withGrading({ ...p, points, outline }, grading);
    }),
    baseSize: newBase,
  };
}

/**
 * Adota a grade de uma tabela de medidas (lista e tamanho base).
 * Só dá para trocar o base para um tamanho que o molde já tem (senão não há
 * como saber onde ficam os pontos nele); nesse caso devolve o motivo.
 */
export function applyGrade(
  doc: PatternDocument,
  sizes: string[],
  baseSize: string,
): { doc: PatternDocument } | { error: string } {
  const clean = sizes.map((s) => s.trim()).filter(Boolean);
  if (clean.length === 0 || new Set(clean).size !== clean.length) return { error: "A tabela não tem uma grade válida." };
  if (!clean.includes(baseSize)) return { error: `O tamanho base ${baseSize} não está na grade da tabela.` };
  if (!doc.sizes.includes(baseSize)) {
    return {
      error: `O molde não tem o tamanho ${baseSize}. Acrescente ${baseSize} à grade do molde e gradue os pontos antes de adotar esta tabela.`,
    };
  }
  const rebased = setBaseSize(doc, baseSize);
  const next = setSizes(rebased, clean);
  if (next === rebased && (clean.length !== rebased.sizes.length || clean.some((s, i) => s !== rebased.sizes[i]))) {
    return { error: "Não foi possível aplicar a grade." };
  }
  return { doc: next };
}

const REGULAR_SIZES = new Set(["PP", "P", "M", "G", "34", "36", "38", "40", "42", "44"]);
const PLUS_SIZES = new Set(["GG", "XG", "XGG", "EG", "EGG", "G1", "G2", "G3", "G4", "G5", "46", "48", "50", "52", "54", "56", "58", "60", "62"]);

/**
 * Alerta de Quebra de Bloco (Block Break): avisa quando uma mesma grade cruza
 * da faixa regular (PP–G ou 34–44) para a faixa plus size (GG/XG/G1+ ou 46+).
 * Acima do 44/G o crescimento humano é alométrico (cintura e abdômen crescem
 * muito mais que ombro e cava), exigindo quebra de bloco ou revisão de cava/gancho.
 */
export function blockBreakWarning(sizes: readonly string[]): string | null {
  const normalized = sizes.map((s) => s.trim().toUpperCase()).filter(Boolean);
  const regulars = normalized.filter((s) => REGULAR_SIZES.has(s));
  const plus = normalized.filter((s) => PLUS_SIZES.has(s));
  if (regulars.length === 0 || plus.length === 0) return null;
  // Só dispara quando há pelo menos 2 tamanhos regulares e o salto chega a 46+/GG+.
  const hasDeepPlus = plus.some((s) => s !== "GG" && s !== "46") || (regulars.length >= 3 && plus.length >= 1);
  if (!hasDeepPlus) return null;
  return `Quebra de bloco recomendada: a grade cruza do regular (${regulars[0]}–${regulars[regulars.length - 1]}) para o plus size (${plus.join(", ")}). Acima do 44/G o corpo cresce de forma alométrica; revise ângulos de cava, ombro e gancho traseiro ou separe em dois blocos.`;
}

/** Onde a grade passa do regular para o plus (índice do primeiro tamanho plus), ou null. */
export function blockBreakIndex(sizes: readonly string[]): number | null {
  if (!blockBreakWarning(sizes)) return null;
  const k = sizes.findIndex((s) => PLUS_SIZES.has(s.trim().toUpperCase()));
  return k >= 1 && k < sizes.length ? k : null;
}

export type BlockSplit = {
  regular: PatternDocument;
  plus: PatternDocument;
  regularSizes: string[];
  plusSizes: string[];
};

/**
 * "Separar em dois blocos" (Fase 12.10, decisão 1a): o mesmo molde com só a
 * faixa regular e com só a faixa plus. O regular fica com o base de antes se
 * ele for regular (senão o do meio da faixa); o plus, com o do meio da faixa
 * plus. Trocar o base nunca muda um tamanho, então cada tamanho sai igual ao
 * que era; daqui em diante cada bloco tem a sua gradação.
 */
export function splitBlocks(doc: PatternDocument): BlockSplit | { error: string } {
  const k = blockBreakIndex(doc.sizes);
  if (k === null) return { error: "A grade não cruza do regular para o plus size: não há o que separar." };
  const regularSizes = doc.sizes.slice(0, k);
  const plusSizes = doc.sizes.slice(k);
  const middle = (s: string[]) => s[Math.floor((s.length - 1) / 2)]!;
  const regularBase = regularSizes.includes(doc.baseSize) ? doc.baseSize : middle(regularSizes);
  const regular = setSizes(setBaseSize(doc, regularBase), regularSizes);
  const plus = setSizes(setBaseSize(doc, middle(plusSizes)), plusSizes);
  if (regular.sizes.join() !== regularSizes.join() || plus.sizes.join() !== plusSizes.join()) {
    return { error: "Não foi possível separar a grade." };
  }
  return { regular, plus, regularSizes, plusSizes };
}

/** "36–44" ou "P–G": a faixa de uma grade, para os rótulos do bloco. */
export function sizeRange(sizes: readonly string[]): string {
  if (sizes.length === 0) return "";
  return sizes.length === 1 ? sizes[0]! : `${sizes[0]}–${sizes[sizes.length - 1]}`;
}

// ---------------------------------------------------------------------------
// Copiar a gradação (Fase 12.13)
// ---------------------------------------------------------------------------

/** `same` copia ΔX e ΔY como estão; `mirrorX` troca o sinal do ΔX (o outro lado da dobra). */
export type GradingCopyMode = "same" | "mirrorX";
export type PointRef = { pieceId: string; pointId: string };

/**
 * Copia a gradação de um ponto para outros, tamanho por tamanho (a irregular
 * vai inteira). Só a gradação muda: o desenho do tamanho base fica igual.
 * O próprio ponto de origem e destinos que não existem são ignorados.
 */
export function copyPointGrading(doc: PatternDocument, from: PointRef, to: readonly PointRef[], mode: GradingCopyMode = "same"): PatternDocument {
  const source = doc.pieces.find((p) => p.id === from.pieceId);
  if (!source || !(from.pointId in source.points)) return doc;
  const k = mode === "mirrorX" ? -1 : 1;
  const bySize = Object.fromEntries(
    Object.entries(source.grading?.[from.pointId] ?? {}).map(([size, d]) => [size, { x: d.x * k + 0, y: d.y }]),
  );
  const targets = to.filter(
    (t) => !(t.pieceId === from.pieceId && t.pointId === from.pointId) && doc.pieces.some((p) => p.id === t.pieceId && t.pointId in p.points),
  );
  if (targets.length === 0) return doc;
  return mapPieces(doc, (p) => {
    const mine = targets.filter((t) => t.pieceId === p.id);
    if (mine.length === 0) return p;
    const grading = { ...(p.grading ?? {}) };
    for (const t of mine) grading[t.pointId] = { ...bySize };
    return withGrading(p, grading);
  });
}

/** O que a cópia lê do molde de origem: a grade e, por parte, os pontos e a gradação (sem o resto do documento). */
export type GradingSource = Pick<PatternDocument, "sizes" | "baseSize"> & {
  pieces: Pick<Piece, "id" | "name" | "points" | "grading">[];
};

export function gradingSource(doc: PatternDocument): GradingSource {
  return {
    sizes: doc.sizes,
    baseSize: doc.baseSize,
    pieces: doc.pieces.map(({ id, name, points, grading }) => ({ id, name, points, ...(grading ? { grading } : {}) })),
  };
}

/** Uma parte do molde na prévia: de qual parte da origem vem e o que acontece com cada ponto. */
export type GradingCopyPiece = {
  pieceId: string;
  /** Parte da origem; null = nenhuma casou (a parte fica como está). */
  sourceId: string | null;
  /** Pontos com o mesmo nome nos dois moldes: recebem a gradação. */
  matched: string[];
  /** Desses, os que mudam de fato. */
  changed: string[];
  /** Pontos só deste molde: ficam com a gradação que têm. */
  unmatched: string[];
  /** Pontos só da origem: não vão para lugar nenhum. */
  missing: string[];
};

export type GradingCopyPlan = {
  doc: PatternDocument;
  pieces: GradingCopyPiece[];
  /** Partes da origem que não foram para nenhuma parte. */
  unusedSources: string[];
  /** Tamanhos que a origem não tem e que seguem o passo regular dela. */
  extrapolated: string[];
  /** Tamanhos que a origem não tem e que ficam como estavam em algum ponto (gradação irregular). */
  kept: string[];
};

const plainName = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Id automático do editor ("parte1"): igual em dois moldes não quer dizer a mesma parte. */
const isGenericId = (id: string) => /^parte\d*$/.test(id);

/** A parte da origem com o mesmo nome (ou, sem ela, o mesmo id); na dúvida, nenhuma. */
function matchSourcePiece(piece: Piece, source: GradingSource): string | null {
  const named = source.pieces.filter((s) => plainName(s.name) === plainName(piece.name));
  if (named.length === 1) return named[0]!.id;
  if (named.length > 1) return named.find((s) => s.id === piece.id)?.id ?? null;
  return isGenericId(piece.id) ? null : (source.pieces.find((s) => s.id === piece.id)?.id ?? null);
}

/**
 * A gradação de um ponto da origem contada a partir do base do destino, nos
 * tamanhos do destino. Tamanho que a origem não tem: o passo dos tamanhos em
 * comum, se for regular; senão `null` (fica como estava).
 */
function gradingOnto(g: Record<string, Point>, source: GradingSource, sizes: string[], baseSize: string): Record<string, Point | null> {
  const at = (size: string) => (size === source.baseSize ? ZERO : (g[size] ?? ZERO));
  const origin = at(baseSize);
  const base = sizes.indexOf(baseSize);
  const shared = sizes.flatMap((size, i) =>
    size !== baseSize && source.sizes.includes(size) ? [{ size, n: i - base, d: { x: round(at(size).x - origin.x), y: round(at(size).y - origin.y) } }] : [],
  );
  // O passo sai do tamanho em comum mais longe do base (menos erro de arredondamento).
  const far = shared.reduce<(typeof shared)[number] | null>((m, s) => (!m || Math.abs(s.n) > Math.abs(m.n) ? s : m), null);
  const step = far ? { x: far.d.x / far.n, y: far.d.y / far.n } : null;
  const regular = step !== null && shared.every(({ n, d }) => Math.abs(d.x - step.x * n) <= 0.1 && Math.abs(d.y - step.y * n) <= 0.1);
  const out: Record<string, Point | null> = {};
  sizes.forEach((size, i) => {
    if (size === baseSize) return;
    const hit = shared.find((s) => s.size === size);
    out[size] = hit ? hit.d : regular ? { x: round(step.x * (i - base)), y: round(step.y * (i - base)) } : null;
  });
  return out;
}

/**
 * Copia a gradação de outro molde, pela parte e pelo nome do ponto (os nomes
 * A, B, C se repetem em cada parte, então o ponto só casa dentro da parte que
 * casou). `pairs` troca a parte da origem de uma parte do molde (null = não
 * copiar). Só a gradação muda: o desenho do base, a grade e o resto ficam.
 * Devolve o documento pronto junto com a prévia do que casou.
 */
export function copyGradingFrom(
  doc: PatternDocument,
  source: GradingSource,
  pairs: Readonly<Record<string, string | null>> = {},
): GradingCopyPlan | { error: string } {
  if (!source.sizes.includes(doc.baseSize)) {
    return {
      error: `O outro molde não tem o tamanho ${doc.baseSize}, que é o base deste (a grade dele é ${source.sizes.join(", ")}). Deixe os dois com a mesma grade antes de copiar.`,
    };
  }
  const others = doc.sizes.filter((s) => s !== doc.baseSize);
  if (!others.some((s) => source.sizes.includes(s))) {
    return { error: `Os dois moldes só têm em comum o tamanho ${doc.baseSize}: não há gradação para copiar.` };
  }

  const absent = others.filter((s) => !source.sizes.includes(s));
  const kept = new Set<string>();
  const extrapolated = new Set<string>();
  const pieces: GradingCopyPiece[] = [];
  const next = mapPieces(doc, (p) => {
    const chosen = p.id in pairs ? pairs[p.id]! : matchSourcePiece(p, source);
    const from = source.pieces.find((s) => s.id === chosen);
    const ids = Object.keys(p.points);
    if (!from) {
      pieces.push({ pieceId: p.id, sourceId: null, matched: [], changed: [], unmatched: ids, missing: [] });
      return p;
    }
    const matched = ids.filter((id) => id in from.points);
    const changed: string[] = [];
    const grading = { ...(p.grading ?? {}) };
    for (const id of matched) {
      const before = p.grading?.[id] ?? {};
      const mapped = gradingOnto(from.grading?.[id] ?? {}, source, doc.sizes, doc.baseSize);
      const after: Record<string, Point> = {};
      for (const [size, d] of Object.entries(mapped)) {
        after[size] = d ?? before[size] ?? ZERO;
        if (absent.includes(size)) (d ? extrapolated : kept).add(size);
      }
      if (others.some((s) => after[s]!.x !== (before[s]?.x ?? 0) || after[s]!.y !== (before[s]?.y ?? 0))) changed.push(id);
      grading[id] = after;
    }
    pieces.push({
      pieceId: p.id,
      sourceId: from.id,
      matched,
      changed,
      unmatched: ids.filter((id) => !(id in from.points)),
      missing: Object.keys(from.points).filter((id) => !(id in p.points)),
    });
    return changed.length ? withGrading(p, grading) : p;
  });
  const used = new Set(pieces.map((p) => p.sourceId));
  return {
    doc: pieces.some((p) => p.changed.length > 0) ? next : doc,
    pieces,
    unusedSources: source.pieces.filter((s) => !used.has(s.id)).map((s) => s.id),
    extrapolated: absent.filter((s) => extrapolated.has(s)),
    kept: absent.filter((s) => kept.has(s)),
  };
}
