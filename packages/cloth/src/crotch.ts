import type { Body } from "./body/types";
import { convexHull, hullPerimeter } from "./body/makehuman";
import type { PieceMesh } from "./mesh";

/**
 * Gancho na leitura de folga (Fase 12.14), em mm, com a roupa assentada em pé:
 * - comprimento: a costura do gancho no molde (frente + costas) contra a volta
 *   do corpo pelo entrepernas, entre os mesmos dois pontos (onde o alto da
 *   costura assentou na frente e atrás). Calça de cós baixo, pala na dobra ou
 *   cós à parte comparam o mesmo trecho dos dois lados;
 * - altura: quanto o gancho da roupa ficou abaixo do gancho do corpo.
 * A volta do corpo é a da fita, no meio do corpo: o fecho convexo do corte,
 * sem o trecho reto entre os dois pontos de cima.
 *
 * Só em pé: o tronco dos dois corpos é rígido, então ao sentar o caminho das
 * costas não cresce como numa pessoa, e o gancho da roupa fica preso na
 * frente, entre as coxas. Um número sentado enganaria.
 */
export type CrotchReading = {
  garment: number;
  body: number;
  ease: number;
  /** Quanto o gancho da roupa ficou abaixo do gancho do corpo (negativo: acima). */
  drop: number;
};

export type CrotchSeam = {
  /** Comprimento da costura no molde, frente + costas (um lado do corpo). */
  length: number;
  /** Pontas de cada trecho da costura: a de cima e a de baixo (índices da simulação). */
  tops: number[];
  bottoms: number[];
};

/**
 * A costura do gancho na malha, pelas bordas que `isCrotch` aponta (a peça da
 * Prova e o segmento dela). null sem gancho (saia, top). O gancho é a costura
 * de uma parte com o próprio par, então cada trecho aparece dos dois lados.
 */
export function crotchSeam(meshes: readonly PieceMesh[], offsets: ReadonlyMap<string, number>, isCrotch: (pieceId: string, segment: number) => boolean): CrotchSeam | null {
  const tops: number[] = [];
  const bottoms: number[] = [];
  let length = 0;
  for (const mesh of meshes) {
    const off = offsets.get(mesh.pieceId);
    const nb = mesh.boundaryCount;
    if (off === undefined) continue;
    const mine = Array.from({ length: nb }, (_, b) => isCrotch(mesh.pieceId, mesh.boundarySegment[b]!));
    // Uma borda toda de gancho não existe num molde válido; sem começo, não há trecho.
    for (let b = 0; b < nb; b++) {
      if (!mine[b] || mine[(b + nb - 1) % nb]) continue;
      let end = b;
      while (mine[end % nb] && end - b < nb) {
        const i = end % nb;
        const j = (end + 1) % nb;
        length += Math.hypot(mesh.positions[i * 2]! - mesh.positions[j * 2]!, mesh.positions[i * 2 + 1]! - mesh.positions[j * 2 + 1]!);
        end++;
      }
      // No molde o Y cresce para baixo: a ponta de cima é a de menor Y.
      const [p, q] = [b, end % nb];
      const down = mesh.positions[p * 2 + 1]! <= mesh.positions[q * 2 + 1]!;
      tops.push(off + (down ? p : q));
      bottoms.push(off + (down ? q : p));
    }
  }
  return tops.length > 0 ? { length: length / 2, tops, bottoms } : null;
}

/** Corte do corpo no meio (z, y por ponta de segmento), do gancho para cima. Guarde: só depende do corpo. */
export type CrotchSection = Float64Array;

export function crotchSection(body: Body): CrotchSection {
  // Meio milímetro ao lado do plano de simetria, para não cair em cima dos vértices do meio.
  const X = 0.5;
  // Abaixo do gancho o corte no meio pegaria as coxas.
  const low = body.landmarks.crotch.y - 15;
  const high = body.landmarks.bust.y;
  const { positions: pos, indices: tri } = body.mesh;
  const out: number[] = [];
  for (let t = 0; t < tri.length; t += 3) {
    const hits: number[] = [];
    for (let e = 0; e < 3; e++) {
      const i = tri[t + e]!;
      const j = tri[t + ((e + 1) % 3)]!;
      const di = pos[i * 3]! - X;
      const dj = pos[j * 3]! - X;
      if (di > 0 === dj > 0 || di === dj) continue;
      const s = di / (di - dj);
      hits.push(pos[i * 3 + 2]! + (pos[j * 3 + 2]! - pos[i * 3 + 2]!) * s, pos[i * 3 + 1]! + (pos[j * 3 + 1]! - pos[i * 3 + 1]!) * s);
    }
    if (hits.length === 4 && Math.min(hits[1]!, hits[3]!) >= low && Math.max(hits[1]!, hits[3]!) <= high) out.push(...hits);
  }
  return Float64Array.from(out);
}

/** Volta do corpo pelo entrepernas, do ponto da frente ao das costas (z, y), em mm. 0 se o corte não alcança. */
export function crotchPath(section: CrotchSection, front: { z: number; y: number }, back: { z: number; y: number }): number {
  const dz = front.z - back.z;
  if (dz <= 0) return 0;
  const slope = (front.y - back.y) / dz;
  const above = (z: number, y: number) => y - (back.y + (z - back.z) * slope);
  const pts: number[] = [];
  let first: [number, number] | null = null;
  let last: [number, number] | null = null;
  for (let k = 0; k < section.length; k += 4) {
    const [z1, y1, z2, y2] = [section[k]!, section[k + 1]!, section[k + 2]!, section[k + 3]!];
    const a = above(z1, y1);
    const b = above(z2, y2);
    if (a <= 0) pts.push(z1, y1);
    if (b <= 0) pts.push(z2, y2);
    if (a > 0 === b > 0 || a === b) continue;
    const s = a / (a - b);
    const p: [number, number] = [z1 + (z2 - z1) * s, y1 + (y2 - y1) * s];
    pts.push(...p);
    if (!first || p[0] < first[0]) first = p;
    if (!last || p[0] > last[0]) last = p;
  }
  if (!first || !last || pts.length < 6) return 0;
  return hullPerimeter(convexHull(pts)) - Math.hypot(first[0] - last[0], first[1] - last[1]);
}

/** A leitura do gancho com a roupa como está. null se o alto da costura não está na frente e atrás do corpo. */
export function crotchReading(seam: CrotchSeam, section: CrotchSection, body: Body, positions: ArrayLike<number>): CrotchReading | null {
  const at = (i: number) => ({ z: positions[i * 3 + 2]!, y: positions[i * 3 + 1]! });
  const middle = body.landmarks.hip.centerZ;
  let front: { z: number; y: number } | null = null;
  let back: { z: number; y: number } | null = null;
  for (const i of seam.tops) {
    const p = at(i);
    if (p.z > middle) {
      if (!front || p.y > front.y) front = p;
    } else if (!back || p.y > back.y) back = p;
  }
  if (!front || !back) return null;
  const path = crotchPath(section, front, back);
  if (path <= 0) return null;
  const low = Math.min(...seam.bottoms.map((i) => at(i).y));
  return { garment: seam.length, body: path, ease: seam.length - path, drop: body.landmarks.crotch.y - low };
}
