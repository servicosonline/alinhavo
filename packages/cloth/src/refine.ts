import type { Collider } from "./collider";
import type { PieceMesh } from "./mesh";
import type { SeamLink } from "./seam-links";
import { safeClearance } from "./simulation";

/**
 * Malha de desenho da Prova: cada triângulo da simulação vira quatro, com um ponto novo no meio de cada
 * aresta. **Só o desenho**: a simulação, a pressão, a folga e o consumo continuam na malha dela.
 *
 * A Prévia simula com pontos a cada 30 mm e só os pontos colidem com o corpo: entre dois deles o triângulo
 * é plano, a canela sai facetada e a pele do calcanhar atravessa o tecido. O ponto do meio segue a curva
 * que as normais das pontas pedem (o "PN triangle" de Vlachos et al., 2001) e sai de dentro do corpo.
 */
export type RefinedMesh = {
  /** A malha refinada: a borda continua nos primeiros vértices, em ordem, então serve onde serve a da simulação. */
  mesh: PieceMesh;
  /** De onde vem cada vértice: dois da malha da simulação (iguais quando o vértice já existia). */
  parents: Uint32Array;
};

/** Vértices da malha refinada: os de antes e um por aresta. */
export const refinedVertexCount = (mesh: PieceMesh): number => mesh.positions.length / 2 + mesh.edges.length / 2;

export function refineMesh(mesh: PieceMesh): RefinedMesh {
  const n = mesh.positions.length / 2;
  const nb = mesh.boundaryCount;
  const parents: number[] = [];
  const mids = new Map<number, number>();
  const key = (a: number, b: number) => Math.min(a, b) * n + Math.max(a, b);
  // A borda em ordem, com o ponto do meio entre dois vizinhos; depois o miolo; depois as outras arestas.
  for (let i = 0; i < nb; i++) {
    const j = (i + 1) % nb;
    parents.push(i, i, i, j);
    mids.set(key(i, j), i * 2 + 1);
  }
  for (let i = nb; i < n; i++) parents.push(i, i);
  const moved = (i: number) => (i < nb ? i * 2 : i + nb);
  const mid = (a: number, b: number) => {
    const k = key(a, b);
    let m = mids.get(k);
    if (m === undefined) {
      m = parents.length / 2;
      mids.set(k, m);
      parents.push(a, b);
    }
    return m;
  };
  const T = mesh.triangles;
  const triangles = new Uint32Array(T.length * 4);
  const restArea = new Float64Array(mesh.restArea.length * 4);
  const edges = new Set<number>();
  for (let t = 0; t < T.length; t += 3) {
    const [a, b, c] = [T[t]!, T[t + 1]!, T[t + 2]!];
    const [ab, bc, ca] = [mid(a, b), mid(b, c), mid(c, a)];
    triangles.set([moved(a), ab, ca, ab, moved(b), bc, ca, bc, moved(c), ab, bc, ca], t * 4);
    restArea.fill(mesh.restArea[t / 3]! / 4, (t / 3) * 4, (t / 3) * 4 + 4);
  }
  const count = parents.length / 2;
  for (let t = 0; t < triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = triangles[t + k]!;
      const b = triangles[t + ((k + 1) % 3)]!;
      edges.add(Math.min(a, b) * count + Math.max(a, b));
    }
  }
  const pairs = new Uint32Array(edges.size * 2);
  let e = 0;
  for (const k of edges) {
    pairs[e++] = Math.floor(k / count);
    pairs[e++] = k % count;
  }
  const halfway = (values: Float64Array) => {
    const out = new Float64Array(count * 2);
    for (let i = 0; i < count; i++) {
      const p = parents[i * 2]! * 2;
      const q = parents[i * 2 + 1]! * 2;
      out[i * 2] = (values[p]! + values[q]!) / 2;
      out[i * 2 + 1] = (values[p + 1]! + values[q + 1]!) / 2;
    }
    return out;
  };
  const boundarySegment = new Int32Array(nb * 2);
  const boundaryT = new Float64Array(nb * 2);
  for (let i = 0; i < nb; i++) {
    const j = (i + 1) % nb;
    const segment = mesh.boundarySegment[i]!;
    const t0 = mesh.boundaryT[i]!;
    // O último ponto do segmento vai até o começo do próximo: ali o fim deste é 1.
    const t1 = mesh.boundarySegment[j] === segment && mesh.boundaryT[j]! > t0 ? mesh.boundaryT[j]! : 1;
    boundarySegment.fill(segment, i * 2, i * 2 + 2);
    boundaryT[i * 2] = t0;
    boundaryT[i * 2 + 1] = (t0 + t1) / 2;
  }
  return {
    mesh: {
      pieceId: mesh.pieceId,
      positions: halfway(mesh.positions),
      triangles,
      boundaryCount: nb * 2,
      boundarySegment,
      boundaryT,
      restArea,
      grainCoords: halfway(mesh.grainCoords),
      grain: mesh.grain,
      edges: pairs,
    },
    parents: Uint32Array.from(parents),
  };
}

/** Quanto o ponto do meio pode sair da reta, pelo comprimento da aresta (0,15 = um arco de ~65°). */
const MAX_BULGE = 0.15;
/** Cosseno entre as normais das pontas abaixo do qual a aresta atravessa uma dobra viva: o ponto fica na reta. */
const SHARP_FOLD = 0.3;

/** A roupa inteira no desenho: as malhas refinadas, onde cada parte começa e as contas por quadro. */
export type RefinedGarment = {
  meshes: PieceMesh[];
  pieceOffset: ReadonlyMap<string, number>;
  vertexCount: number;
  /** Três índices por triângulo, na ordem dos da simulação (quatro para cada um). */
  triangles: Uint32Array;
  /**
   * As posições do desenho para as da simulação. Os vértices da simulação não saem do lugar. `body`: o corpo
   * de onde os pontos novos saem, a `thickness` mm (por vértice da simulação) da pele.
   */
  positions(sim: ArrayLike<number>, body?: Collider, thickness?: ArrayLike<number>): Float32Array;
  /** Um valor por vértice da simulação (os mapas), levado aos do desenho pela média das pontas. */
  values(sim: ArrayLike<number>): Float32Array;
};

/** `offsets` e `links` são os da simulação (`Simulation.pieceOffset`, `seamLinks`): a normal é a mesma dos dois lados da costura. */
export function refineGarment(meshes: readonly PieceMesh[], offsets: ReadonlyMap<string, number>, links: readonly SeamLink[] = []): RefinedGarment {
  const refined = meshes.map(refineMesh);
  const pieceOffset = new Map<string, number>();
  const parents: number[] = [];
  const triangles: number[] = [];
  const simTriangles: number[] = [];
  let simCount = 0;
  refined.forEach(({ mesh, parents: own }, k) => {
    const from = offsets.get(mesh.pieceId);
    if (from === undefined) throw new Error(`A parte ${mesh.pieceId} não está na simulação.`);
    const start = parents.length / 2;
    pieceOffset.set(mesh.pieceId, start);
    for (const p of own) parents.push(from + p);
    for (const t of mesh.triangles) triangles.push(start + t);
    for (const t of meshes[k]!.triangles) simTriangles.push(from + t);
    simCount = Math.max(simCount, from + meshes[k]!.positions.length / 2);
  });
  const count = parents.length / 2;
  const normals = new Float64Array(simCount * 3);
  const sewn = new Float64Array(simCount * 3);
  // Folga já medida de cada ponto novo e onde (como na simulação): roupa parada não pergunta de novo ao corpo.
  const clearance = new Float64Array(count).fill(-1);
  const seenAt = new Float64Array(count * 3);
  let seenBody: Collider | undefined;

  function updateNormals(x: ArrayLike<number>) {
    normals.fill(0);
    for (let t = 0; t < simTriangles.length; t += 3) {
      const a = simTriangles[t]! * 3;
      const b = simTriangles[t + 1]! * 3;
      const c = simTriangles[t + 2]! * 3;
      const ux = x[b]! - x[a]!;
      const uy = x[b + 1]! - x[a + 1]!;
      const uz = x[b + 2]! - x[a + 2]!;
      const vx = x[c]! - x[a]!;
      const vy = x[c + 1]! - x[a + 1]!;
      const vz = x[c + 2]! - x[a + 2]!;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      for (const v of [a, b, c]) {
        normals[v] = normals[v]! + nx;
        normals[v + 1] = normals[v + 1]! + ny;
        normals[v + 2] = normals[v + 2]! + nz;
      }
    }
    unitAll(normals);
    if (links.length === 0) return;
    // Na costura cada parte só vê o seu lado da curva: soma a normal do outro (uma parte pode estar virada).
    sewn.set(normals);
    for (const { a, b0, b1, w1 } of links) {
      const nx = normals[b0 * 3]! * (1 - w1) + normals[b1 * 3]! * w1;
      const ny = normals[b0 * 3 + 1]! * (1 - w1) + normals[b1 * 3 + 1]! * w1;
      const nz = normals[b0 * 3 + 2]! * (1 - w1) + normals[b1 * 3 + 2]! * w1;
      const s = nx * normals[a * 3]! + ny * normals[a * 3 + 1]! + nz * normals[a * 3 + 2]! < 0 ? -1 : 1;
      sewn[a * 3] = sewn[a * 3]! + nx * s;
      sewn[a * 3 + 1] = sewn[a * 3 + 1]! + ny * s;
      sewn[a * 3 + 2] = sewn[a * 3 + 2]! + nz * s;
    }
    normals.set(sewn);
    unitAll(normals);
  }

  return {
    meshes: refined.map((r) => r.mesh),
    pieceOffset,
    vertexCount: count,
    triangles: Uint32Array.from(triangles),
    positions(x, body, thickness) {
      updateNormals(x);
      if (body !== seenBody) {
        clearance.fill(-1);
        seenBody = body;
      }
      const out = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const p = parents[i * 2]!;
        const q = parents[i * 2 + 1]!;
        const a = p * 3;
        const b = q * 3;
        if (p === q) {
          out[i * 3] = x[a]!;
          out[i * 3 + 1] = x[a + 1]!;
          out[i * 3 + 2] = x[a + 2]!;
          continue;
        }
        const dx = x[b]! - x[a]!;
        const dy = x[b + 1]! - x[a + 1]!;
        const dz = x[b + 2]! - x[a + 2]!;
        let px = (x[a]! + x[b]!) / 2;
        let py = (x[a + 1]! + x[b + 1]!) / 2;
        let pz = (x[a + 2]! + x[b + 2]!) / 2;
        const cos = normals[a]! * normals[b]! + normals[a + 1]! * normals[b + 1]! + normals[a + 2]! * normals[b + 2]!;
        if (cos > SHARP_FOLD) {
          // Meio da cúbica de Bézier cujos controles caem no plano tangente de cada ponta.
          const wa = (dx * normals[a]! + dy * normals[a + 1]! + dz * normals[a + 2]!) / 8;
          const wb = -(dx * normals[b]! + dy * normals[b + 1]! + dz * normals[b + 2]!) / 8;
          const ox = -(wa * normals[a]! + wb * normals[b]!);
          const oy = -(wa * normals[a + 1]! + wb * normals[b + 1]!);
          const oz = -(wa * normals[a + 2]! + wb * normals[b + 2]!);
          const size = Math.hypot(ox, oy, oz);
          const most = MAX_BULGE * Math.hypot(dx, dy, dz);
          const k = size > most ? most / size : 1;
          px += ox * k;
          py += oy * k;
          pz += oz * k;
        }
        if (body && clearance[i]! <= Math.hypot(px - seenAt[i * 3]!, py - seenAt[i * 3 + 1]!, pz - seenAt[i * 3 + 2]!)) {
          const gap = thickness ? (thickness[p]! + thickness[q]!) / 2 : 0;
          const { distance, normal } = body.query(px, py, pz);
          clearance[i] = safeClearance(distance, gap);
          seenAt[i * 3] = px;
          seenAt[i * 3 + 1] = py;
          seenAt[i * 3 + 2] = pz;
          if (distance < gap) {
            px += normal.x * (gap - distance);
            py += normal.y * (gap - distance);
            pz += normal.z * (gap - distance);
          }
        }
        out[i * 3] = px;
        out[i * 3 + 1] = py;
        out[i * 3 + 2] = pz;
      }
      return out;
    },
    values(sim) {
      const out = new Float32Array(count);
      for (let i = 0; i < count; i++) out[i] = (sim[parents[i * 2]!]! + sim[parents[i * 2 + 1]!]!) / 2;
      return out;
    },
  };
}

function unitAll(v: Float64Array) {
  for (let i = 0; i < v.length; i += 3) {
    const len = Math.hypot(v[i]!, v[i + 1]!, v[i + 2]!) || 1;
    v[i] = v[i]! / len;
    v[i + 1] = v[i + 1]! / len;
    v[i + 2] = v[i + 2]! / len;
  }
}
