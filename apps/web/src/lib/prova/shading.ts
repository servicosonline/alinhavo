/**
 * Sombreado da roupa na Prova (Onda 1 da pesquisa do tecido realista): as
 * contas puras, sem three, que o palco (`components/prova/stage.ts`) usa.
 *
 * - **Partes** da malha (componentes ligados pelos triângulos): cada parte do
 *   molde é uma malha separada na simulação.
 * - **Lado de fora**: a malha vem do molde plano, então cada parte tem os
 *   triângulos num sentido só, mas não se sabe qual. `orientOutward` vira as
 *   partes cuja maioria aponta para o eixo do corpo: com as normais para fora,
 *   a roupa pode receber sombra desenhando na sombra só o lado de dentro
 *   (`shadowSide` de trás), sem se sombrear inteira.
 * - **Mesclado por parte**: um deslocamento de UV por parte (`heatherOffsets`),
 *   porque cada parte é cortada de um lugar do rolo.
 * - **Oclusão das dobras** (`foldOcclusion`): vértice num vale (os vizinhos
 *   ficam do lado de fora da superfície) escurece. Por vértice, barata, conta
 *   a cada quadro da simulação.
 */

/** Rótulo da parte de cada vértice (0, 1, 2…, na ordem do primeiro vértice); vértice sem triângulo ganha o seu. */
export function pieceComponents(indices: ArrayLike<number>, vertexCount: number): Int32Array {
  const parent = Int32Array.from({ length: vertexCount }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  for (let k = 0; k < indices.length; k += 3) {
    const a = find(indices[k]!);
    for (let c = 1; c < 3; c++) {
      const b = find(indices[k + c]!);
      if (a !== b) parent[b] = a;
    }
  }
  const label = new Int32Array(vertexCount).fill(-1);
  const byRoot = new Map<number, number>();
  for (let i = 0; i < vertexCount; i++) {
    const r = find(i);
    let l = byRoot.get(r);
    if (l === undefined) {
      l = byRoot.size;
      byRoot.set(r, l);
    }
    label[i] = l;
  }
  return label;
}

/**
 * Triângulos com o lado de fora para longe do eixo do corpo (X = Z = 0, nas
 * coordenadas da malha), decidido por parte: a soma das normais (pela área)
 * contra a direção radial. Devolve índices novos (o original não muda).
 */
export function orientOutward(positions: ArrayLike<number>, indices: ArrayLike<number>, components: Int32Array): Uint32Array {
  const out = Uint32Array.from(indices);
  const count = components.reduce((m, l) => Math.max(m, l + 1), 0);
  const vote = new Float64Array(count);
  for (let k = 0; k < out.length; k += 3) {
    const a = out[k]! * 3;
    const b = out[k + 1]! * 3;
    const c = out[k + 2]! * 3;
    const ux = positions[b]! - positions[a]!;
    const uy = positions[b + 1]! - positions[a + 1]!;
    const uz = positions[b + 2]! - positions[a + 2]!;
    const vx = positions[c]! - positions[a]!;
    const vy = positions[c + 1]! - positions[a + 1]!;
    const vz = positions[c + 2]! - positions[a + 2]!;
    const nx = uy * vz - uz * vy;
    const nz = ux * vy - uy * vx;
    const cx = (positions[a]! + positions[b]! + positions[c]!) / 3;
    const cz = (positions[a + 2]! + positions[b + 2]! + positions[c + 2]!) / 3;
    const r = Math.hypot(cx, cz) || 1;
    vote[components[out[k]!]!] += (nx * cx + nz * cz) / r;
  }
  for (let k = 0; k < out.length; k += 3) {
    if (vote[components[out[k]!]!]! >= 0) continue;
    const t = out[k + 1]!;
    out[k + 1] = out[k + 2]!;
    out[k + 2] = t;
  }
  return out;
}

/** Número de 0 a 1 que só depende do inteiro (o mesmo em toda máquina). */
function hash(n: number, seed: number): number {
  let h = Math.imul(n + 1, 374761393) ^ Math.imul(seed, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Segundo UV da roupa (o do mesclado), em mm: o UV do molde mais um
 * deslocamento por parte, de 0 a `spanMm` em cada direção. As partes deixam
 * de mostrar o mesmo desenho do mesclado no mesmo lugar.
 */
export function heatherOffsets(uv: ArrayLike<number>, components: Int32Array, spanMm: number): Float32Array {
  const out = new Float32Array(uv.length);
  for (let i = 0; i < components.length; i++) {
    const l = components[i]!;
    out[i * 2] = uv[i * 2]! + hash(l, 11) * spanMm;
    out[i * 2 + 1] = uv[i * 2 + 1]! + hash(l, 23) * spanMm;
  }
  return out;
}

/** Vizinhos de cada vértice pelas arestas dos triângulos, em lista compacta (CSR). */
export type Adjacency = { start: Uint32Array; list: Uint32Array };

export function vertexAdjacency(indices: ArrayLike<number>, vertexCount: number): Adjacency {
  const sets: Set<number>[] = Array.from({ length: vertexCount }, () => new Set());
  for (let k = 0; k < indices.length; k += 3) {
    for (let c = 0; c < 3; c++) {
      const a = indices[k + c]!;
      const b = indices[k + ((c + 1) % 3)]!;
      sets[a]!.add(b);
      sets[b]!.add(a);
    }
  }
  const start = new Uint32Array(vertexCount + 1);
  for (let i = 0; i < vertexCount; i++) start[i + 1] = start[i]! + sets[i]!.size;
  const list = new Uint32Array(start[vertexCount]!);
  for (let i = 0; i < vertexCount; i++) list.set([...sets[i]!], start[i]!);
  return { start, list };
}

/** Quanto o vale mais fundo escurece (0 a 1). Valor de olho, como o resto da aparência. */
export const FOLD_OCCLUSION_STRENGTH = 0.45;
/**
 * Fundura do vale (afastamento dos vizinhos para fora ÷ o comprimento médio
 * das arestas) que já escurece o máximo.
 */
export const FOLD_OCCLUSION_FULL = 0.3;

/**
 * Oclusão das dobras por vértice (1 = aberto, 1 − STRENGTH = fundo do vale):
 * a média dos vizinhos ficar do lado de fora da normal quer dizer vale. Uma
 * passada de média com os vizinhos tira o salpicado. `normals` precisa
 * apontar para fora (`orientOutward`). Escreve em `out` e o devolve.
 */
export function foldOcclusion(
  positions: ArrayLike<number>,
  normals: ArrayLike<number>,
  adjacency: Adjacency,
  out: Float32Array,
  scratch: Float32Array = new Float32Array(out.length),
): Float32Array {
  const { start, list } = adjacency;
  const n = out.length;
  for (let i = 0; i < n; i++) {
    const s = start[i]!;
    const e = start[i + 1]!;
    if (e === s) {
      scratch[i] = 1;
      continue;
    }
    const px = positions[i * 3]!;
    const py = positions[i * 3 + 1]!;
    const pz = positions[i * 3 + 2]!;
    let mx = 0;
    let my = 0;
    let mz = 0;
    let len = 0;
    for (let k = s; k < e; k++) {
      const j = list[k]! * 3;
      const dx = positions[j]! - px;
      const dy = positions[j + 1]! - py;
      const dz = positions[j + 2]! - pz;
      mx += dx;
      my += dy;
      mz += dz;
      len += Math.hypot(dx, dy, dz);
    }
    const count = e - s;
    const depth = (mx * normals[i * 3]! + my * normals[i * 3 + 1]! + mz * normals[i * 3 + 2]!) / count;
    const t = Math.min(1, Math.max(0, depth / ((len / count) * FOLD_OCCLUSION_FULL || 1)));
    scratch[i] = 1 - FOLD_OCCLUSION_STRENGTH * t * t * (3 - 2 * t);
  }
  for (let i = 0; i < n; i++) {
    const s = start[i]!;
    const e = start[i + 1]!;
    let sum = scratch[i]!;
    for (let k = s; k < e; k++) sum += scratch[list[k]!]!;
    out[i] = sum / (e - s + 1);
  }
  return out;
}
