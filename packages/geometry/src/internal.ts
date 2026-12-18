import type { Piece } from "./pattern";
import type { Point } from "./polygon";

/**
 * Linhas internas e furos de uma parte (schema 8, Fase 12).
 *
 * Os dois ficam presos a pontos da parte, como a etiqueta e a estampa: a
 * posição é o ponto (`anchor`) mais um deslocamento (`offset`, em mm). Assim
 * seguem a gradação do ponto, andam com `movePoint` e `translatePiece` sem
 * conta nenhuma, e saem junto quando o ponto é apagado.
 *
 * - Linha interna (`InternalLine`): posição de bolso, vinco, recorte a
 *   cortar, linha de paralela. Reta ou cúbica; as alças (`c1`, `c2`) são
 *   deslocamentos a partir da ponta de onde saem (c1 da `from`, c2 da `to`),
 *   então também seguem a gradação, como as alças do contorno.
 * - Furo (`Hole`): marca de broca (ponta de pence, posição de bolso), com o
 *   diâmetro em mm.
 *
 * No DXF-AAMA (etapa 12.5) as linhas vão na camada 8 e os furos na 13.
 */

/** Um ponto preso a um ponto da parte: posição = points[anchor] + offset. */
export type AnchoredPoint = { anchor: string; offset: Point };

export type InternalLine = {
  id: string;
  from: AnchoredPoint;
  to: AnchoredPoint;
  /** Alças da curva (as duas ou nenhuma): deslocamento a partir de `from` (c1) e de `to` (c2). */
  c1?: Point;
  c2?: Point;
  /** Rótulo opcional (ex.: "bolso", "vinco"). */
  label?: string;
};

export type Hole = AnchoredPoint & {
  id: string;
  /** Diâmetro do furo em mm. */
  diameter: number;
};

/** Até onde o deslocamento pode ir a partir do ponto, em mm (a maior peça cabe nisso). */
export const INTERNAL_OFFSET_MAX = 3000;
export const HOLE_DIAMETER_MIN = 1;
export const HOLE_DIAMETER_MAX = 50;
export const INTERNAL_LABEL_MAX = 24;

const finitePoint = (p: unknown): p is Point =>
  !!p &&
  typeof p === "object" &&
  Number.isFinite((p as Point).x) &&
  Number.isFinite((p as Point).y) &&
  Math.abs((p as Point).x) <= INTERNAL_OFFSET_MAX &&
  Math.abs((p as Point).y) <= INTERNAL_OFFSET_MAX;

function anchoredOk(piece: Piece, a: unknown): string | null {
  if (!a || typeof a !== "object") return "formato inválido";
  const { anchor, offset } = a as AnchoredPoint;
  if (typeof anchor !== "string" || !(anchor in piece.points)) return "preso a um ponto que não existe";
  if (!finitePoint(offset)) return "deslocamento inválido";
  return null;
}

/** Problemas das linhas internas e dos furos da parte, em português. */
export function validateInternals(piece: Piece): string[] {
  const nome = piece.name || piece.id;
  const erros: string[] = [];

  if (piece.lines !== undefined) {
    if (!Array.isArray(piece.lines)) {
      erros.push(`${nome}: a lista de linhas internas é inválida.`);
    } else {
      const ids = new Set<string>();
      piece.lines.forEach((l, i) => {
        const qual = `${nome}: linha interna ${i + 1}`;
        if (!l || typeof l !== "object" || typeof l.id !== "string" || !l.id) {
          erros.push(`${qual} tem formato inválido.`);
          return;
        }
        if (ids.has(l.id)) erros.push(`${qual}: id repetido (${l.id}).`);
        ids.add(l.id);
        for (const [ponta, a] of [["início", l.from], ["fim", l.to]] as const) {
          const e = anchoredOk(piece, a);
          if (e) erros.push(`${qual}: ${ponta} ${e}.`);
        }
        if ((l.c1 === undefined) !== (l.c2 === undefined)) {
          erros.push(`${qual}: a curva precisa das duas alças.`);
        } else if (l.c1 !== undefined && (!finitePoint(l.c1) || !finitePoint(l.c2))) {
          erros.push(`${qual}: alça inválida.`);
        }
        if (l.label !== undefined && (typeof l.label !== "string" || l.label.length > INTERNAL_LABEL_MAX)) {
          erros.push(`${qual}: rótulo inválido.`);
        }
      });
    }
  }

  if (piece.holes !== undefined) {
    if (!Array.isArray(piece.holes)) {
      erros.push(`${nome}: a lista de furos é inválida.`);
    } else {
      const ids = new Set<string>();
      piece.holes.forEach((h, i) => {
        const qual = `${nome}: furo ${i + 1}`;
        if (!h || typeof h !== "object" || typeof h.id !== "string" || !h.id) {
          erros.push(`${qual} tem formato inválido.`);
          return;
        }
        if (ids.has(h.id)) erros.push(`${qual}: id repetido (${h.id}).`);
        ids.add(h.id);
        const e = anchoredOk(piece, h);
        if (e) erros.push(`${qual}: ${e}.`);
        if (!Number.isFinite(h.diameter) || h.diameter < HOLE_DIAMETER_MIN || h.diameter > HOLE_DIAMETER_MAX) {
          erros.push(`${qual}: diâmetro fora de ${HOLE_DIAMETER_MIN} a ${HOLE_DIAMETER_MAX} mm.`);
        }
      });
    }
  }
  return erros;
}

/** Tira as linhas internas e os furos presos ao ponto (o ponto vai ser apagado). */
export function dropInternalsAt(p: Piece, pointId: string): Piece {
  const hitsLine = (l: InternalLine) => l.from.anchor === pointId || l.to.anchor === pointId;
  const lineHit = p.lines?.some(hitsLine) ?? false;
  const holeHit = p.holes?.some((h) => h.anchor === pointId) ?? false;
  if (!lineHit && !holeHit) return p;
  const next: Piece = { ...p };
  if (lineHit) {
    const lines = p.lines!.filter((l) => !hitsLine(l));
    if (lines.length) next.lines = lines;
    else delete next.lines;
  }
  if (holeHit) {
    const holes = p.holes!.filter((h) => h.anchor !== pointId);
    if (holes.length) next.holes = holes;
    else delete next.holes;
  }
  return next;
}

/**
 * Aplica uma transformação linear (sem translação) aos deslocamentos e às
 * alças. Para uma transformação afim T(p) = L(p) + t aplicada aos pontos da
 * parte, a posição presa vai para T(ponto) + L(offset) = T(ponto + offset):
 * as linhas e os furos acompanham exatamente (encolhimento, espelho).
 */
export function transformInternals(p: Piece, linear: (v: Point) => Point): Piece {
  if (!p.lines && !p.holes) return p;
  const next: Piece = { ...p };
  const at = (a: AnchoredPoint): AnchoredPoint => ({ anchor: a.anchor, offset: linear(a.offset) });
  if (p.lines) {
    next.lines = p.lines.map((l) => {
      const out: InternalLine = { ...l, from: at(l.from), to: at(l.to) };
      if (l.c1 && l.c2) {
        out.c1 = linear(l.c1);
        out.c2 = linear(l.c2);
      }
      return out;
    });
  }
  if (p.holes) next.holes = p.holes.map((h) => ({ ...h, offset: linear(h.offset) }));
  return next;
}

/** Onde fica um ponto preso, na parte como está (já graduada, se for o caso). */
export function anchoredPosition(piece: Piece, a: AnchoredPoint): Point | null {
  const base = piece.points[a.anchor];
  return base ? { x: base.x + a.offset.x, y: base.y + a.offset.y } : null;
}

export type InternalLineShape = { id: string; label?: string; from: Point; to: Point; c1?: Point; c2?: Point };

/** As linhas internas em mm, na parte como está (passe a parte já no tamanho, por `pieceAtSize`). */
export function internalLineShapes(piece: Piece): InternalLineShape[] {
  const out: InternalLineShape[] = [];
  for (const l of piece.lines ?? []) {
    const from = anchoredPosition(piece, l.from);
    const to = anchoredPosition(piece, l.to);
    if (!from || !to) continue;
    const shape: InternalLineShape = { id: l.id, from, to };
    if (l.label) shape.label = l.label;
    if (l.c1 && l.c2) {
      shape.c1 = { x: from.x + l.c1.x, y: from.y + l.c1.y };
      shape.c2 = { x: to.x + l.c2.x, y: to.y + l.c2.y };
    }
    out.push(shape);
  }
  return out;
}

export type HoleShape = { id: string; center: Point; diameter: number };

/** Os furos em mm, na parte como está. */
export function holeShapes(piece: Piece): HoleShape[] {
  const out: HoleShape[] = [];
  for (const h of piece.holes ?? []) {
    const center = anchoredPosition(piece, h);
    if (center) out.push({ id: h.id, center, diameter: h.diameter });
  }
  return out;
}
