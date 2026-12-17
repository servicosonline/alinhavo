import { interiorSide, segmentPolyline } from "./finishes";
import type { PatternDocument, Piece } from "./pattern";
import { distance, type Point } from "./polygon";

/**
 * Piques (Notches) e Pences (Darts) em segmentos do contorno (Frente 4).
 * - Pique (`Notch`): traço perpendicular à borda (simples ou duplo) na fração `t`
 *   do comprimento do segmento, apontando para dentro da parte. Exportado no
 *   DXF-AAMA na camada 4 e no PDF 1:1.
 * - Pence (`Dart`): cunha em V na fração `t` do comprimento do segmento, com boca
 *   `width` (mm) ao longo do segmento e profundidade `depth` (mm) perpendicular
 *   para dentro da parte. Exportada no DXF-AAMA na camada 8 (linha interna) e no PDF 1:1.
 */

/** Comprimento do traço do pique para dentro da parte, em mm. */
export const NOTCH_LENGTH_MM = 5;
/** Distância entre os dois traços de um pique duplo (costas/manga), em mm. */
export const NOTCH_PAIR_GAP_MM = 3;

export type Notch = {
  id: string;
  segment: number;
  /** Posição ao longo do comprimento do segmento (0.02 a 0.98). */
  t: number;
  /** 1 = pique simples (padrão); 2 = pique duplo (ex.: costas da cava). */
  count?: 1 | 2;
  /** Rótulo opcional (ex.: "joelho", "quadril"). */
  label?: string;
  /**
   * O pique correspondente do outro lado da costura (schema 8). Os dois são
   * gravados e cada um aponta para o outro; a modelista pode mover qualquer
   * um, e o editor avisa quando se desencontram. Um vínculo cujo pique sumiu
   * não invalida o molde (vira aviso), para apagar um pique nunca travar o salvar.
   */
  pairOf?: NotchRef;
};

/** Referência a um pique de uma parte do molde. */
export type NotchRef = { piece: string; notch: string };

export type Dart = {
  id: string;
  segment: number;
  /** Posição do centro da boca ao longo do comprimento do segmento (0.05 a 0.95). */
  t: number;
  /** Abertura (boca) da pence na borda, em mm (2 a 120 mm). */
  width: number;
  /** Profundidade da pence para dentro da parte, em mm (5 a 500 mm). */
  depth: number;
};

export type NotchMark = {
  id: string;
  segment: number;
  t: number;
  count: 1 | 2;
  label?: string;
  /** Traços [ponto na borda, ponta interna] em mm. */
  ticks: [Point, Point][];
};

export type DartShape = {
  id: string;
  segment: number;
  t: number;
  width: number;
  depth: number;
  /** Primeira borda da boca na linha de costura. */
  left: Point;
  /** Centro da boca na linha de costura. */
  center: Point;
  /** Segunda borda da boca na linha de costura. */
  right: Point;
  /** Vértice interno (ponta da pence). */
  apex: Point;
};

const roundT = (v: number) => Math.round(v * 1000) / 1000;
const roundMm = (v: number) => Math.round(v * 10) / 10;

function withPiece(doc: PatternDocument, pieceId: string, fn: (p: Piece) => Piece | null): PatternDocument {
  let changed = false;
  const pieces = doc.pieces.map((p) => {
    if (p.id !== pieceId) return p;
    const next = fn(p);
    if (!next || next === p) return p;
    changed = true;
    return next;
  });
  return changed ? { ...doc, pieces } : doc;
}

function setNotches(p: Piece, list: Notch[]): Piece {
  const next = { ...p };
  if (list.length > 0) next.notches = list;
  else delete next.notches;
  return next;
}

function setDarts(p: Piece, list: Dart[]): Piece {
  const next = { ...p };
  if (list.length > 0) next.darts = list;
  else delete next.darts;
  return next;
}

/** Valida piques e pences da parte; devolve mensagens em português. */
export function validateNotchesAndDarts(piece: Piece): string[] {
  const nome = piece.name || piece.id;
  const erros: string[] = [];
  if (piece.notches !== undefined) {
    if (!Array.isArray(piece.notches)) {
      erros.push(`${nome}: a lista de piques é inválida.`);
    } else {
      const ids = new Set<string>();
      piece.notches.forEach((n, i) => {
        const qual = `${nome}: pique ${i + 1}`;
        if (!n || typeof n !== "object" || typeof n.id !== "string" || !n.id) {
          erros.push(`${qual} tem formato inválido.`);
          return;
        }
        if (ids.has(n.id)) erros.push(`${qual}: id repetido (${n.id}).`);
        ids.add(n.id);
        if (!Number.isInteger(n.segment) || n.segment < 0 || n.segment >= piece.outline.length) {
          erros.push(`${qual}: o segmento não existe.`);
        } else if (piece.fold === n.segment) {
          erros.push(`${qual}: a dobra não leva pique.`);
        }
        if (!Number.isFinite(n.t) || n.t < 0.02 || n.t > 0.98) {
          erros.push(`${qual}: posição do pique fora de 2% a 98% do segmento.`);
        }
        if (n.count !== undefined && n.count !== 1 && n.count !== 2) {
          erros.push(`${qual}: o pique deve ser simples (1) ou duplo (2).`);
        }
        if (n.label !== undefined && (typeof n.label !== "string" || n.label.length > 24)) {
          erros.push(`${qual}: rótulo de pique inválido.`);
        }
        if (n.pairOf !== undefined) {
          const r = n.pairOf;
          if (!r || typeof r !== "object" || typeof r.piece !== "string" || !r.piece || typeof r.notch !== "string" || !r.notch) {
            erros.push(`${qual}: vínculo com o outro lado da costura inválido.`);
          } else if (r.piece === piece.id && r.notch === n.id) {
            erros.push(`${qual}: o pique não pode ser o par dele mesmo.`);
          }
        }
      });
    }
  }
  if (piece.darts !== undefined) {
    if (!Array.isArray(piece.darts)) {
      erros.push(`${nome}: a lista de pences é inválida.`);
    } else {
      const ids = new Set<string>();
      piece.darts.forEach((d, i) => {
        const qual = `${nome}: pence ${i + 1}`;
        if (!d || typeof d !== "object" || typeof d.id !== "string" || !d.id) {
          erros.push(`${qual} tem formato inválido.`);
          return;
        }
        if (ids.has(d.id)) erros.push(`${qual}: id repetido (${d.id}).`);
        ids.add(d.id);
        if (!Number.isInteger(d.segment) || d.segment < 0 || d.segment >= piece.outline.length) {
          erros.push(`${qual}: o segmento não existe.`);
        } else if (piece.fold === d.segment) {
          erros.push(`${qual}: a dobra não leva pence.`);
        }
        if (!Number.isFinite(d.t) || d.t < 0.05 || d.t > 0.95) {
          erros.push(`${qual}: posição da pence fora de 5% a 95% do segmento.`);
        }
        if (!Number.isFinite(d.width) || d.width < 2 || d.width > 120) {
          erros.push(`${qual}: boca da pence deve ficar entre 2 e 120 mm.`);
        }
        if (!Number.isFinite(d.depth) || d.depth < 5 || d.depth > 500) {
          erros.push(`${qual}: profundidade da pence deve ficar entre 5 e 500 mm.`);
        }
      });
    }
  }
  return erros;
}

export type NewNotch = Omit<Notch, "id">;
export type NewDart = Omit<Dart, "id">;

function nextTag(existing: Iterable<string>, prefix: string): string {
  const used = new Set(existing);
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

/** Adiciona um pique num segmento da parte. Recusa se não validar. */
export function addNotch(
  doc: PatternDocument,
  pieceId: string,
  notch: NewNotch,
): { doc: PatternDocument; notchId: string | null } {
  let created: string | null = null;
  const next = withPiece(doc, pieceId, (p) => {
    const id = nextTag((p.notches ?? []).map((x) => x.id), "N");
    const item: Notch = {
      id,
      segment: notch.segment,
      t: roundT(notch.t),
      ...(notch.count === 2 ? { count: 2 as const } : {}),
      ...(notch.label?.trim() ? { label: notch.label.trim().slice(0, 24) } : {}),
    };
    const candidate = setNotches(p, [...(p.notches ?? []), item]);
    if (validateNotchesAndDarts(candidate).length > 0) return null;
    created = id;
    return candidate;
  });
  return { doc: next, notchId: created };
}

/** Atualiza um pique existente. */
export function updateNotch(
  doc: PatternDocument,
  pieceId: string,
  notchId: string,
  patch: Partial<NewNotch>,
): PatternDocument {
  return withPiece(doc, pieceId, (p) => {
    const list = p.notches ?? [];
    const i = list.findIndex((n) => n.id === notchId);
    if (i < 0) return null;
    const cur = list[i]!;
    const merged: Notch = {
      id: cur.id,
      segment: patch.segment ?? cur.segment,
      t: roundT(patch.t ?? cur.t),
      ...((patch.count ?? cur.count) === 2 ? { count: 2 as const } : {}),
      ...(patch.label !== undefined
        ? patch.label.trim()
          ? { label: patch.label.trim().slice(0, 24) }
          : {}
        : cur.label
          ? { label: cur.label }
          : {}),
    };
    const candidate = setNotches(
      p,
      list.map((n, k) => (k === i ? merged : n)),
    );
    return validateNotchesAndDarts(candidate).length > 0 ? null : candidate;
  });
}

/** Remove um pique da parte. */
export function removeNotch(doc: PatternDocument, pieceId: string, notchId: string): PatternDocument {
  return withPiece(doc, pieceId, (p) => {
    const list = p.notches ?? [];
    const kept = list.filter((n) => n.id !== notchId);
    return kept.length === list.length ? null : setNotches(p, kept);
  });
}

/**
 * Atalho de modelagem jeans/calça: adiciona piques de equilíbrio antitorção
 * distribuídos ao longo do segmento (ex.: quadril 20%, gancho/coxa 38%, joelho 58%,
 * panturrilha 76%, barra 90% — os 5 piques clássicos de controle de torção).
 */
export function addJeansBalanceNotches(
  doc: PatternDocument,
  pieceId: string,
  segment: number,
): PatternDocument {
  const presets: { t: number; label: string }[] = [
    { t: 0.2, label: "quadril" },
    { t: 0.38, label: "coxa" },
    { t: 0.58, label: "joelho" },
    { t: 0.76, label: "panturrilha" },
    { t: 0.9, label: "tornozelo" },
  ];
  let current = doc;
  for (const preset of presets) {
    const piece = current.pieces.find((p) => p.id === pieceId);
    const already = piece?.notches?.some(
      (n) => n.segment === segment && Math.abs(n.t - preset.t) < 0.03,
    );
    if (already) continue;
    current = addNotch(current, pieceId, { segment, t: preset.t, label: preset.label }).doc;
  }
  return current;
}

/** Adiciona uma pence num segmento da parte. Recusa se não validar. */
export function addDart(
  doc: PatternDocument,
  pieceId: string,
  dart: NewDart,
): { doc: PatternDocument; dartId: string | null } {
  let created: string | null = null;
  const next = withPiece(doc, pieceId, (p) => {
    const id = nextTag((p.darts ?? []).map((x) => x.id), "D");
    const item: Dart = {
      id,
      segment: dart.segment,
      t: roundT(dart.t),
      width: roundMm(dart.width),
      depth: roundMm(dart.depth),
    };
    const candidate = setDarts(p, [...(p.darts ?? []), item]);
    if (validateNotchesAndDarts(candidate).length > 0) return null;
    created = id;
    return candidate;
  });
  return { doc: next, dartId: created };
}

/** Atualiza uma pence existente. */
export function updateDart(
  doc: PatternDocument,
  pieceId: string,
  dartId: string,
  patch: Partial<NewDart>,
): PatternDocument {
  return withPiece(doc, pieceId, (p) => {
    const list = p.darts ?? [];
    const i = list.findIndex((d) => d.id === dartId);
    if (i < 0) return null;
    const cur = list[i]!;
    const merged: Dart = {
      id: cur.id,
      segment: patch.segment ?? cur.segment,
      t: roundT(patch.t ?? cur.t),
      width: roundMm(patch.width ?? cur.width),
      depth: roundMm(patch.depth ?? cur.depth),
    };
    const candidate = setDarts(
      p,
      list.map((d, k) => (k === i ? merged : d)),
    );
    return validateNotchesAndDarts(candidate).length > 0 ? null : candidate;
  });
}

/** Remove uma pence da parte. */
export function removeDart(doc: PatternDocument, pieceId: string, dartId: string): PatternDocument {
  return withPiece(doc, pieceId, (p) => {
    const list = p.darts ?? [];
    const kept = list.filter((d) => d.id !== dartId);
    return kept.length === list.length ? null : setDarts(p, kept);
  });
}

/**
 * Renumera piques e pences após dividir ou remover ponto de segmento.
 * Se o segmento foi dividido/desfeito (`map(seg) === null`), remove os itens daquele segmento.
 */
export function remapNotchesAndDarts(p: Piece, map: (segment: number) => number | null): Piece {
  let out = p;
  if (p.notches) {
    let changed = false;
    const list: Notch[] = [];
    for (const n of p.notches) {
      const to = map(n.segment);
      if (to === n.segment) list.push(n);
      else {
        changed = true;
        if (to !== null) list.push({ ...n, segment: to });
      }
    }
    if (changed) out = setNotches(out, list);
  }
  if (p.darts) {
    let changed = false;
    const list: Dart[] = [];
    for (const d of p.darts) {
      const to = map(d.segment);
      if (to === d.segment) list.push(d);
      else {
        changed = true;
        if (to !== null) list.push({ ...d, segment: to });
      }
    }
    if (changed) out = setDarts(out, list);
  }
  return out;
}

/**
 * Ponto, tangente unitária e normal unitária para dentro da parte na fração `t`
 * (0 a 1 pelo comprimento) do segmento `index`.
 */
export function pointAndFrameOnSegment(
  piece: Piece,
  index: number,
  t: number,
  inward: 1 | -1 = interiorSide(piece),
): { point: Point; tangent: Point; inwardNormal: Point; totalLength: number } | null {
  const poly = segmentPolyline(piece, index);
  if (poly.length < 2) return null;
  const lens = [0];
  for (let i = 1; i < poly.length; i++) lens.push(lens[i - 1]! + distance(poly[i - 1]!, poly[i]!));
  const total = lens.at(-1)!;
  if (total < 1e-6) return null;
  const d = Math.max(0, Math.min(1, t)) * total;
  let i = 1;
  while (i < poly.length - 1 && lens[i]! < d) i++;
  const a = poly[i - 1]!;
  const b = poly[i]!;
  const span = lens[i]! - lens[i - 1]!;
  const localT = span > 0 ? (d - lens[i - 1]!) / span : 0;
  const point = { x: a.x + (b.x - a.x) * localT, y: a.y + (b.y - a.y) * localT };
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const segLen = Math.hypot(dx, dy) || 1;
  const tangent = { x: dx / segLen, y: dy / segLen };
  const inwardNormal = { x: (-tangent.y) * inward, y: tangent.x * inward };
  return { point, tangent, inwardNormal, totalLength: total };
}

/** Calcula os traços geométricos de todos os piques da parte (já graduada se desejar). */
export function notchMarks(piece: Piece): NotchMark[] {
  if (!piece.notches?.length) return [];
  const side = interiorSide(piece);
  const out: NotchMark[] = [];
  for (const n of piece.notches) {
    const frame = pointAndFrameOnSegment(piece, n.segment, n.t, side);
    if (!frame || frame.totalLength < 2) continue;
    const count: 1 | 2 = n.count === 2 ? 2 : 1;
    const ticks: [Point, Point][] = [];
    if (count === 1) {
      const tip = {
        x: frame.point.x + frame.inwardNormal.x * NOTCH_LENGTH_MM,
        y: frame.point.y + frame.inwardNormal.y * NOTCH_LENGTH_MM,
      };
      ticks.push([frame.point, tip]);
    } else {
      const dt = Math.min(0.08, (NOTCH_PAIR_GAP_MM / 2) / frame.totalLength);
      for (const s of [-dt, dt]) {
        const f2 = pointAndFrameOnSegment(piece, n.segment, Math.max(0.01, Math.min(0.99, n.t + s)), side);
        if (!f2) continue;
        const tip = {
          x: f2.point.x + f2.inwardNormal.x * NOTCH_LENGTH_MM,
          y: f2.point.y + f2.inwardNormal.y * NOTCH_LENGTH_MM,
        };
        ticks.push([f2.point, tip]);
      }
    }
    out.push({ id: n.id, segment: n.segment, t: n.t, count, ...(n.label ? { label: n.label } : {}), ticks });
  }
  return out;
}

/** Calcula o triângulo/cunha em V de cada pence da parte (já graduada se desejar). */
export function dartShapes(piece: Piece): DartShape[] {
  if (!piece.darts?.length) return [];
  const side = interiorSide(piece);
  const out: DartShape[] = [];
  for (const d of piece.darts) {
    const frame = pointAndFrameOnSegment(piece, d.segment, d.t, side);
    if (!frame || frame.totalLength < 4) continue;
    // Até meia boca = meio segmento: a pence transferida ocupa o segmento inteiro (boca = segmento).
    const halfDt = Math.min(0.5, (d.width / 2) / frame.totalLength);
    const leftFrame = pointAndFrameOnSegment(piece, d.segment, Math.max(0, d.t - halfDt), side);
    const rightFrame = pointAndFrameOnSegment(piece, d.segment, Math.min(1, d.t + halfDt), side);
    if (!leftFrame || !rightFrame) continue;
    const apex: Point = {
      x: frame.point.x + frame.inwardNormal.x * d.depth,
      y: frame.point.y + frame.inwardNormal.y * d.depth,
    };
    out.push({
      id: d.id,
      segment: d.segment,
      t: d.t,
      width: d.width,
      depth: d.depth,
      left: leftFrame.point,
      center: frame.point,
      right: rightFrame.point,
      apex,
    });
  }
  return out;
}
