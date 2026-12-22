import type { Seam } from "@alinhavo/geometry";
import type { PieceMesh } from "./mesh";

/** Trecho de um segmento que fica sem costurar. */
export type SeamOpening = { piece: string; segment: number; from: number; to: number };

/** Um vértice da borda costurado a um ponto do outro lado: (1 − w1)·b0 + w1·b1. Índices da simulação. */
export type SeamLink = { a: number; b0: number; b1: number; w1: number };

/**
 * Os pontos que cada costura junta, dos dois lados (cada vértice de um lado com o ponto de mesma
 * fração do outro). Os trechos abertos (zíper) ficam de fora. É a lista que a simulação puxa e a que
 * o desenho usa para fechar a emenda (`garmentTrim`).
 */
export function seamLinks(
  meshes: ReadonlyMap<string, PieceMesh>,
  offsets: ReadonlyMap<string, number>,
  seams: readonly Seam[],
  openings?: readonly SeamOpening[],
): SeamLink[] {
  const out: SeamLink[] = [];
  for (const seam of seams) {
    const sideA = seamSide(meshes, offsets, seam.a.piece, seam.a.segment);
    const sideB = seamSide(meshes, offsets, seam.b.piece, seam.b.segment);
    if (!sideA || !sideB) continue;
    const openA = openingsOf(openings, seam.a.piece, seam.a.segment);
    const openB = openingsOf(openings, seam.b.piece, seam.b.segment);
    const link = (from: SeamSide, to: SeamSide, flip: boolean, openFrom: SeamOpening[], openTo: SeamOpening[]) => {
      for (let k = 0; k < from.vertices.length; k++) {
        const t = flip ? 1 - from.t[k]! : from.t[k]!;
        if (isOpen(openFrom, from.t[k]!) || isOpen(openTo, t)) continue;
        const { i0, i1, w1 } = pointAt(to, t);
        out.push({ a: from.vertices[k]!, b0: i0, b1: i1, w1 });
      }
    };
    const flip = seam.direction === "opposite";
    link(sideA, sideB, flip, openA, openB);
    link(sideB, sideA, flip, openB, openA);
  }
  return out;
}

type SeamSide = { vertices: number[]; t: number[] };

/**
 * Vértices (índice global) de um segmento do contorno, do início ao fim,
 * incluindo o vértice final (que é o início do segmento seguinte), com a
 * posição relativa de cada um (0 a 1).
 */
function seamSide(
  meshes: ReadonlyMap<string, PieceMesh>,
  offsets: ReadonlyMap<string, number>,
  pieceId: string,
  segment: number,
): SeamSide | null {
  const mesh = meshes.get(pieceId);
  if (!mesh) throw new Error(`A costura usa a parte ${pieceId}, que não está na simulação.`);
  const off = offsets.get(pieceId)!;
  const nb = mesh.boundaryCount;
  const local: number[] = [];
  for (let i = 0; i < nb; i++) if (mesh.boundarySegment[i] === segment) local.push(i);
  if (local.length === 0) return null;
  const end = (local.at(-1)! + 1) % nb;
  return {
    vertices: [...local, end].map((i) => off + i),
    t: [...local.map((i) => mesh.boundaryT[i]!), 1],
  };
}

export function openingsOf(all: readonly SeamOpening[] | undefined, piece: string, segment: number): SeamOpening[] {
  return (all ?? []).filter((o) => o.piece === piece && o.segment === segment);
}

const OPEN_EPS = 1e-6;

/**
 * O ponto na fração t está num trecho aberto. As pontas do trecho continuam
 * costuradas, menos a que cai na ponta do segmento (zíper que vai até a borda
 * deixa a borda solta).
 */
export function isOpen(openings: SeamOpening[], t: number): boolean {
  return openings.some(
    (o) => (o.from <= OPEN_EPS ? t >= -OPEN_EPS : t > o.from + OPEN_EPS) && (o.to >= 1 - OPEN_EPS ? t <= 1 + OPEN_EPS : t < o.to - OPEN_EPS),
  );
}

/** Ponto do lado na posição t: dois vértices vizinhos e o peso do segundo. */
function pointAt(side: SeamSide, t: number): { i0: number; i1: number; w1: number } {
  const ts = side.t;
  let k = 0;
  while (k < ts.length - 2 && ts[k + 1]! < t) k++;
  const span = ts[k + 1]! - ts[k]!;
  const w1 = span > 0 ? Math.min(1, Math.max(0, (t - ts[k]!) / span)) : 0;
  return { i0: side.vertices[k]!, i1: side.vertices[k + 1]!, w1 };
}
