/**
 * As bordas da roupa no desenho da Prova (etapa 3 da qualidade 3D): contas puras, sem three, que o
 * palco (`components/prova/stage.ts`) usa. A simulação não muda e nada daqui volta para ela.
 *
 * - **Emenda** (`seamStrength`, `weld`): cada parte é uma malha separada, afastada do corpo pela normal
 *   dela; sem casar os dois lados, a costura abre uma fresta e a luz quebra nela.
 * - **Borda** (`buildRim`, `updateRim`): as bordas livres (barra, gola, punho) ganham a espessura do
 *   tecido, redonda, dobrando para dentro.
 */

/** Vão até onde a emenda é desenhada fechada, em mm, e a partir de onde ela fica aberta como está. */
export const WELD_FULL_MM = 4;
export const WELD_NONE_MM = 14;

export type SeamLinks = { links: ArrayLike<number>; linkWeight: ArrayLike<number> };

/**
 * Quanto fechar cada vínculo (0 a 1), pelo vão de verdade na simulação: a costura que ainda está
 * fechando, ou que não fechou, continua aberta na tela.
 */
export function seamStrength(positions: ArrayLike<number>, { links, linkWeight }: SeamLinks, out: Float32Array): Float32Array {
  for (let k = 0; k < out.length; k++) {
    const a = links[k * 3]! * 3;
    const b0 = links[k * 3 + 1]! * 3;
    const b1 = links[k * 3 + 2]! * 3;
    const w1 = linkWeight[k]!;
    let d2 = 0;
    for (let c = 0; c < 3; c++) {
      const d = positions[a + c]! - (positions[b0 + c]! * (1 - w1) + positions[b1 + c]! * w1);
      d2 += d * d;
    }
    const t = Math.min(1, Math.max(0, (Math.sqrt(d2) - WELD_FULL_MM) / (WELD_NONE_MM - WELD_FULL_MM)));
    out[k] = 1 - t * t * (3 - 2 * t);
  }
  return out;
}

/** Área de trabalho do `weld` (por vértice), para não criar memória a cada quadro. */
export type WeldScratch = { sum: Float32Array; count: Float32Array };
export const weldScratch = (vertexCount: number): WeldScratch => ({ sum: new Float32Array(vertexCount * 3), count: new Float32Array(vertexCount) });

/** Duas passadas: nos cantos se juntam três ou quatro partes. */
const WELD_PASSES = 2;

/**
 * Leva cada vértice costurado ao meio do caminho até o ponto do outro lado (`values`: x, y, z por
 * vértice, posições ou normais). `normals`: os vetores voltam a ter tamanho 1, e o par que aponta para
 * lados opostos (tecido dobrado sobre a costura) fica como está.
 */
export function weld(values: Float32Array, { links, linkWeight }: SeamLinks, strength: ArrayLike<number>, scratch: WeldScratch, normals = false) {
  const { sum, count } = scratch;
  for (let pass = 0; pass < WELD_PASSES; pass++) {
    sum.fill(0);
    count.fill(0);
    for (let k = 0; k < strength.length; k++) {
      const s = strength[k]!;
      if (s <= 0) continue;
      const i = links[k * 3]!;
      const a = i * 3;
      const b0 = links[k * 3 + 1]! * 3;
      const b1 = links[k * 3 + 2]! * 3;
      const w1 = linkWeight[k]!;
      const x = values[b0]! * (1 - w1) + values[b1]! * w1;
      const y = values[b0 + 1]! * (1 - w1) + values[b1 + 1]! * w1;
      const z = values[b0 + 2]! * (1 - w1) + values[b1 + 2]! * w1;
      if (normals && x * values[a]! + y * values[a + 1]! + z * values[a + 2]! < 0) continue;
      sum[a] = sum[a]! + x * s;
      sum[a + 1] = sum[a + 1]! + y * s;
      sum[a + 2] = sum[a + 2]! + z * s;
      count[i] = count[i]! + s;
    }
    for (let i = 0; i < count.length; i++) {
      const w = count[i]!;
      if (w === 0) continue;
      const a = i * 3;
      const x = (values[a]! + sum[a]!) / (1 + w);
      const y = (values[a + 1]! + sum[a + 1]!) / (1 + w);
      const z = (values[a + 2]! + sum[a + 2]!) / (1 + w);
      const len = normals ? Math.hypot(x, y, z) || 1 : 1;
      values[a] = x / len;
      values[a + 1] = y / len;
      values[a + 2] = z / len;
    }
  }
}

/** Camadas de tecido numa borda dobrada (a barra) e numa borda crua. */
const HEM_LAYERS = 3;
/**
 * Espessura desenhada, em mm: do que ainda se vê de perto até menos que o afastamento da roupa
 * (4 mm, `GARMENT_LIFT`): mais que isso, a borda entraria no corpo.
 */
export const RIM_MIN_MM = 0.8;
export const RIM_MAX_MM = 3.4;

/**
 * Meia espessura da margem de costura sob a emenda, em mm: os vértices dos dois lados não caem no mesmo
 * lugar, e a fresta de décimos de mm entre eles mostraria o avesso.
 */
export const BACKING_MM = 0.8;

export function rimThickness(fabricMm: number, allowanceMm: number): number {
  return Math.min(RIM_MAX_MM, Math.max(RIM_MIN_MM, fabricMm * (allowanceMm > 0 ? HEM_LAYERS : 1)));
}

/** Pontos em volta da borda: a meia-volta (5) e a volta para baixo do tecido (1). */
export const RIM_ROWS = 6;
/** Quanto a borda entra por baixo do tecido, em mm: por dentro ela parece dobrada, não um fio solto. */
const RIM_TUCK_MM = 8;

export type Rim = {
  /** Vértice da roupa de cada ponto da borda. */
  vertex: Uint32Array;
  /** Vizinhos na borda (índice em `vertex`), ou -1 na ponta. */
  prev: Int32Array;
  next: Int32Array;
  /** 1: andando na borda com o lado de fora para quem olha, a roupa fica à esquerda; -1: à direita. */
  side: Int8Array;
  /** Meia espessura, em mm. */
  radius: Float32Array;
  /** Triângulos da tira, com o lado de fora virado para fora; o vértice `r` do ponto `i` é `i * RIM_ROWS + r`. */
  indices: Uint32Array;
  /** Roupa (grupo de material) de cada trecho, na ordem de `indices` (`RIM_ROWS - 1` × 2 triângulos por trecho). */
  segmentGroup: Int32Array;
};

/**
 * Monta a tira das bordas livres. `free`: pares seguidos de vértices; `triangles`: os da roupa, já
 * virados para fora; `groupOf`: a roupa do look de cada vértice; `thickness`: espessura de cada trecho.
 */
export function buildRim(free: ArrayLike<number>, thickness: ArrayLike<number>, triangles: ArrayLike<number>, groupOf: (vertex: number) => number): Rim {
  const slots = new Map<number, number>();
  const vertex: number[] = [];
  const slot = (v: number) => {
    let s = slots.get(v);
    if (s === undefined) {
      s = vertex.length;
      slots.set(v, s);
      vertex.push(v);
    }
    return s;
  };
  // Trechos por roupa: cada uma tem o material do seu tecido.
  const pairs = Array.from({ length: free.length / 2 }, (_, i) => ({ a: free[i * 2]!, b: free[i * 2 + 1]!, t: thickness[i]!, group: groupOf(free[i * 2]!) }));
  pairs.sort((p, q) => p.group - q.group);
  for (const p of pairs) {
    slot(p.a);
    slot(p.b);
  }
  // Só as arestas da borda importam para achar o lado da roupa.
  const directed = new Set<string>();
  for (let k = 0; k < triangles.length; k += 3) {
    for (let c = 0; c < 3; c++) {
      const a = triangles[k + c]!;
      const b = triangles[k + ((c + 1) % 3)]!;
      if (slots.has(a) && slots.has(b)) directed.add(`${a},${b}`);
    }
  }
  const n = vertex.length;
  const prev = new Int32Array(n).fill(-1);
  const next = new Int32Array(n).fill(-1);
  const side = new Int8Array(n).fill(1);
  const radius = new Float32Array(n);
  const indices: number[] = [];
  const segmentGroup = new Int32Array(pairs.length);
  pairs.forEach(({ a, b, t, group }, i) => {
    const s = slots.get(a)!;
    const e = slots.get(b)!;
    const left = directed.has(`${a},${b}`);
    next[s] = e;
    prev[e] = s;
    side[s] = side[e] = left ? 1 : -1;
    radius[s] = Math.max(radius[s]!, t / 2);
    radius[e] = Math.max(radius[e]!, t / 2);
    segmentGroup[i] = group;
    for (let r = 0; r + 1 < RIM_ROWS; r++) {
      const s0 = s * RIM_ROWS + r;
      const e0 = e * RIM_ROWS + r;
      if (left) indices.push(e0, s0, s0 + 1, e0, s0 + 1, e0 + 1);
      else indices.push(s0, e0, s0 + 1, e0, e0 + 1, s0 + 1);
    }
  });
  return { vertex: Uint32Array.from(vertex), prev, next, side, radius, indices: Uint32Array.from(indices), segmentGroup };
}

/** Posições e normais da tira para a roupa como está desenhada (posições já afastadas e normais para fora). `flat`: a
 * margem sob a emenda, que toma a luz do tecido em volta (só aparece pela fresta) e não entra por
 * baixo da própria parte: na cava o tecido dobra logo ao lado, e ela o furaria. */
export function updateRim(rim: Rim, positions: ArrayLike<number>, normals: ArrayLike<number>, outPos: Float32Array, outNormal: Float32Array, flat = false) {
  const { vertex, prev, next, side, radius } = rim;
  for (let i = 0; i < vertex.length; i++) {
    const v = vertex[i]! * 3;
    const p = vertex[prev[i]! < 0 ? i : prev[i]!]! * 3;
    const q = vertex[next[i]! < 0 ? i : next[i]!]! * 3;
    const tx = positions[q]! - positions[p]!;
    const ty = positions[q + 1]! - positions[p + 1]!;
    const tz = positions[q + 2]! - positions[p + 2]!;
    const nx = normals[v]!;
    const ny = normals[v + 1]!;
    const nz = normals[v + 2]!;
    // Para fora da peça, rente ao tecido.
    let ex = (ty * nz - tz * ny) * side[i]!;
    let ey = (tz * nx - tx * nz) * side[i]!;
    let ez = (tx * ny - ty * nx) * side[i]!;
    const len = Math.hypot(ex, ey, ez) || 1;
    ex /= len;
    ey /= len;
    ez /= len;
    const r0 = radius[i]!;
    for (let r = 0; r < RIM_ROWS; r++) {
      const tuck = r === RIM_ROWS - 1;
      const angle = tuck ? Math.PI : (Math.PI * r) / (RIM_ROWS - 2);
      const along = tuck ? (flat ? 0 : -RIM_TUCK_MM) : Math.sin(angle) * r0;
      const out = tuck ? -r0 : (Math.cos(angle) - 1) * r0;
      const o = (i * RIM_ROWS + r) * 3;
      outPos[o] = positions[v]! + ex * along + nx * out;
      outPos[o + 1] = positions[v + 1]! + ey * along + ny * out;
      outPos[o + 2] = positions[v + 2]! + ez * along + nz * out;
      if (flat) {
        outNormal[o] = nx;
        outNormal[o + 1] = ny;
        outNormal[o + 2] = nz;
        continue;
      }
      outNormal[o] = ex * Math.sin(angle) + nx * Math.cos(angle);
      outNormal[o + 1] = ey * Math.sin(angle) + ny * Math.cos(angle);
      outNormal[o + 2] = ez * Math.sin(angle) + nz * Math.cos(angle);
    }
  }
}

/**
 * Um atributo de 2 números por vértice levado para a tira. `travel`: em mm no tecido plano, seguindo o
 * tecido em volta da borda (a trama não estica); sem ele, o valor do vértice (o mapa de distâncias).
 */
export function rimUv(rim: Rim, uv: ArrayLike<number>, travel: boolean, flat: ArrayLike<number>, triangles: ArrayLike<number>): Float32Array {
  const { vertex, prev, next, side, radius } = rim;
  // No tecido plano a peça pode aparecer virada (os triângulos foram postos para fora do corpo).
  const turn = flatTurn(flat, triangles);
  const out = new Float32Array(vertex.length * RIM_ROWS * 2);
  for (let i = 0; i < vertex.length; i++) {
    const v = vertex[i]! * 2;
    const p = vertex[prev[i]! < 0 ? i : prev[i]!]! * 2;
    const q = vertex[next[i]! < 0 ? i : next[i]!]! * 2;
    const tx = flat[q]! - flat[p]!;
    const ty = flat[q + 1]! - flat[p + 1]!;
    const len = Math.hypot(tx, ty) || 1;
    const s = side[i]! * turn;
    for (let r = 0; r < RIM_ROWS; r++) {
      const arc = !travel ? 0 : r === RIM_ROWS - 1 ? Math.PI * radius[i]! + RIM_TUCK_MM : (Math.PI * r * radius[i]!) / (RIM_ROWS - 2);
      const o = (i * RIM_ROWS + r) * 2;
      out[o] = uv[v]! + (ty / len) * arc * s;
      out[o + 1] = uv[v + 1]! - (tx / len) * arc * s;
    }
  }
  return out;
}

/** 1 se os triângulos da roupa aparecem em sentido anti-horário no tecido plano (u para a direita, v para cima); senão -1. */
function flatTurn(flat: ArrayLike<number>, triangles: ArrayLike<number>): number {
  let area = 0;
  for (let k = 0; k < triangles.length; k += 3) {
    const a = triangles[k]! * 2;
    const b = triangles[k + 1]! * 2;
    const c = triangles[k + 2]! * 2;
    area += (flat[b]! - flat[a]!) * (flat[c + 1]! - flat[a + 1]!) - (flat[b + 1]! - flat[a + 1]!) * (flat[c]! - flat[a]!);
  }
  return area < 0 ? -1 : 1;
}
