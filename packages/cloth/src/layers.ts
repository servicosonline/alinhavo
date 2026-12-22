/**
 * Camadas do look: roupas vestidas uma sobre a outra (camada 0 = a de dentro).
 * Colisão de uma via só: um vértice de uma camada não entra na superfície das
 * camadas de baixo, que valem como obstáculo em movimento; a de baixo não é
 * empurrada pela de cima (o mesmo princípio de "camada" dos programas de
 * prova 3D). Sem colisão de uma roupa com ela mesma.
 *
 * "Fora" de um triângulo é o lado longe do corpo: o direito do tecido, que
 * acompanha o triângulo pela ordem dos vértices (`outwardSigns`).
 */

/** Distância mínima entre camadas, em mm, além da metade das espessuras: sem ela, no desenho, a de baixo apareceria através da de cima. */
export const LAYER_GAP = 3;
/** Até onde, em mm, um vértice procura a camada de baixo a cada quadro. Cobre o que ele anda num quadro. */
export const LAYER_RANGE = 25;
/** Profundidade máxima, em mm, que ainda conta como "atravessou e volta": mais fundo que isso não é contato. */
export const LAYER_MAX_DEPTH = 15;

/** Quanto, em mm, o vértice de baixo pode estar de lado para o triângulo de cima e ainda contar como por baixo dele. */
const PIERCE_SLACK = 1;

/** Quanto, em mm, o triângulo de cima sai por subpasso: aos poucos, porque entre a coxa e o banco pode não haver lugar para as duas roupas. */
const PIERCE_STEP = 0.2;

const CELL = 40;

/**
 * Ponto do triângulo (a, b, c) mais perto de p (Ericson, "Real-Time Collision
 * Detection", 5.1.5). Escreve o ponto em `out` e devolve a distância ao quadrado.
 */
export function closestOnTriangle(
  px: number,
  py: number,
  pz: number,
  x: ArrayLike<number>,
  a: number,
  b: number,
  c: number,
  out: Float64Array,
): number {
  const ax = x[a * 3]!,
    ay = x[a * 3 + 1]!,
    az = x[a * 3 + 2]!;
  const abx = x[b * 3]! - ax,
    aby = x[b * 3 + 1]! - ay,
    abz = x[b * 3 + 2]! - az;
  const acx = x[c * 3]! - ax,
    acy = x[c * 3 + 1]! - ay,
    acz = x[c * 3 + 2]! - az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  let qx: number, qy: number, qz: number;
  if (d1 <= 0 && d2 <= 0) {
    qx = ax;
    qy = ay;
    qz = az;
  } else {
    const bpx = px - x[b * 3]!,
      bpy = py - x[b * 3 + 1]!,
      bpz = pz - x[b * 3 + 2]!;
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = px - x[c * 3]!,
      cpy = py - x[c * 3 + 1]!,
      cpz = pz - x[c * 3 + 2]!;
    const d5 = abx * cpx + aby * cpy + abz * cpz;
    const d6 = acx * cpx + acy * cpy + acz * cpz;
    const vc = d1 * d4 - d3 * d2;
    const vb = d5 * d2 - d1 * d6;
    const va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) {
      qx = ax + abx;
      qy = ay + aby;
      qz = az + abz;
    } else if (d6 >= 0 && d5 <= d6) {
      qx = ax + acx;
      qy = ay + acy;
      qz = az + acz;
    } else if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const v = d1 / (d1 - d3);
      qx = ax + abx * v;
      qy = ay + aby * v;
      qz = az + abz * v;
    } else if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      const w = d2 / (d2 - d6);
      qx = ax + acx * w;
      qy = ay + acy * w;
      qz = az + acz * w;
    } else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      const bx = ax + abx,
        by = ay + aby,
        bz = az + abz;
      qx = bx + (acx - abx) * w;
      qy = by + (acy - aby) * w;
      qz = bz + (acz - abz) * w;
    } else {
      const denom = 1 / (va + vb + vc);
      const v = vb * denom;
      const w = vc * denom;
      qx = ax + abx * v + acx * w;
      qy = ay + aby * v + acy * w;
      qz = az + abz * v + acz * w;
    }
  }
  out[0] = qx;
  out[1] = qy;
  out[2] = qz;
  return (px - qx) ** 2 + (py - qy) ** 2 + (pz - qz) ** 2;
}

/** Normal unitária do triângulo pela ordem dos vértices (regra da mão direita); zero se degenerado. */
function triangleNormal(x: ArrayLike<number>, a: number, b: number, c: number, out: Float64Array) {
  const abx = x[b * 3]! - x[a * 3]!,
    aby = x[b * 3 + 1]! - x[a * 3 + 1]!,
    abz = x[b * 3 + 2]! - x[a * 3 + 2]!;
  const acx = x[c * 3]! - x[a * 3]!,
    acy = x[c * 3 + 1]! - x[a * 3 + 1]!,
    acz = x[c * 3 + 2]! - x[a * 3 + 2]!;
  const nx = aby * acz - abz * acy;
  const ny = abz * acx - abx * acz;
  const nz = abx * acy - aby * acx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-12) {
    out[0] = out[1] = out[2] = 0;
    return;
  }
  out[0] = nx / len;
  out[1] = ny / len;
  out[2] = nz / len;
}

/**
 * Lado de fora de cada triângulo de uma parte (+1: a normal pela ordem dos
 * vértices aponta para longe do corpo; −1: para dentro). A parte é sempre
 * vista pelo direito do tecido (u para a direita, v para baixo, em
 * `placeGarment` e em `DEFAULT_PLACEMENT`), então quem decide é o sentido do
 * triângulo no molde, e a parte inteira tem um lado só. Medir pela pele mais
 * perto, triângulo a triângulo, errava onde a roupa fica solta: na coxa de trás
 * e entre as pernas o ponto mais perto do corpo está de lado, o sinal saía
 * trocado e a colisão segurava a saia dentro da calça.
 */
export function outwardSigns(mesh: { positions: ArrayLike<number>; triangles: ArrayLike<number> }): Int8Array {
  const { positions: p, triangles } = mesh;
  const signs = new Int8Array(triangles.length / 3);
  for (let t = 0; t < signs.length; t++) {
    const a = triangles[t * 3]! * 2,
      b = triangles[t * 3 + 1]! * 2,
      c = triangles[t * 3 + 2]! * 2;
    const area = (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!);
    signs[t] = area > 0 ? -1 : 1;
  }
  return signs;
}

export type LayerSolverInput = {
  /** Posições de todos os vértices (x, y, z), atualizadas pela simulação. */
  x: Float64Array;
  /** Três índices por triângulo. */
  triangles: ArrayLike<number>;
  /** Camada de cada vértice. */
  vertexLayer: Int32Array;
  /** Espessura de cada vértice, em mm. */
  thickness: Float64Array;
  /** Lado de fora de cada triângulo (`outwardSigns`). */
  signs: Int8Array;
};

/**
 * Contato entre camadas. `refresh` (uma vez por quadro) acha, para cada vértice
 * de cima, os triângulos das camadas de baixo a até LAYER_RANGE mm, e, para cada
 * vértice de baixo, os das camadas de cima; `solve` (a cada subpasso) empurra a
 * roupa de cima para fora: o vértice que entrou na de baixo e o triângulo que
 * um vértice de baixo furou pelo meio (a malha tem pontos a cada 30 mm, e a
 * calça saía entre eles). `onPush` avisa cada vértice empurrado (a simulação
 * esquece a folga dele ao corpo).
 */
export function createLayerSolver({ x, triangles, vertexLayer, thickness, signs }: LayerSolverInput) {
  const triCount = triangles.length / 3;
  const triLayer = new Int32Array(triCount);
  const triThick = new Float64Array(triCount);
  let maxLayer = 0;
  for (let t = 0; t < triCount; t++) {
    const a = triangles[t * 3]!,
      b = triangles[t * 3 + 1]!,
      c = triangles[t * 3 + 2]!;
    triLayer[t] = Math.min(vertexLayer[a]!, vertexLayer[b]!, vertexLayer[c]!);
    triThick[t] = (thickness[a]! + thickness[b]! + thickness[c]!) / 3;
  }
  for (const l of vertexLayer) maxLayer = Math.max(maxLayer, l);
  /** Vértices de alguma camada acima da 0, com os triângulos de baixo perto de cada um. */
  const outer = nearList((l) => l > 0);
  /** Vértices de alguma camada abaixo da maior, com os triângulos de cima perto de cada um. */
  const inner = nearList((l) => l < maxLayer);
  const q = new Float64Array(3);
  const near = new Float64Array(3);
  const nrm = new Float64Array(3);
  const bary = new Float64Array(3);

  const key = (ix: number, iy: number, iz: number) => ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)) | 0;

  /** Lista de vértices e os triângulos candidatos de cada um (início e fim em `candidates`). */
  function nearList(which: (layer: number) => boolean) {
    const vertices: number[] = [];
    for (let i = 0; i < vertexLayer.length; i++) if (which(vertexLayer[i]!)) vertices.push(i);
    return { vertices, start: new Int32Array(vertices.length + 1), candidates: new Int32Array(1024) };
  }

  /** Refaz os candidatos de uma lista: triângulos `usable`, em camada que `pairs` com a do vértice. */
  function findNear(list: ReturnType<typeof nearList>, usable: (triLayer: number) => boolean, pairs: (triLayer: number, layer: number) => boolean) {
    const { vertices, start } = list;
    const grid = new Map<number, number[]>();
    for (let t = 0; t < triCount; t++) {
      if (!usable(triLayer[t]!)) continue;
      const a = triangles[t * 3]!,
        b = triangles[t * 3 + 1]!,
        c = triangles[t * 3 + 2]!;
      const lo = [0, 1, 2].map((k) => Math.floor((Math.min(x[a * 3 + k]!, x[b * 3 + k]!, x[c * 3 + k]!) - LAYER_RANGE) / CELL));
      const hi = [0, 1, 2].map((k) => Math.floor((Math.max(x[a * 3 + k]!, x[b * 3 + k]!, x[c * 3 + k]!) + LAYER_RANGE) / CELL));
      for (let ix = lo[0]!; ix <= hi[0]!; ix++)
        for (let iy = lo[1]!; iy <= hi[1]!; iy++)
          for (let iz = lo[2]!; iz <= hi[2]!; iz++) {
            const k = key(ix, iy, iz);
            const cell = grid.get(k);
            if (cell) cell.push(t);
            else grid.set(k, [t]);
          }
    }
    let count = 0;
    const range2 = LAYER_RANGE * LAYER_RANGE;
    for (let o = 0; o < vertices.length; o++) {
      start[o] = count;
      const i = vertices[o]!;
      const px = x[i * 3]!,
        py = x[i * 3 + 1]!,
        pz = x[i * 3 + 2]!;
      const cell = grid.get(key(Math.floor(px / CELL), Math.floor(py / CELL), Math.floor(pz / CELL)));
      if (!cell) continue;
      const layer = vertexLayer[i]!;
      for (const t of cell) {
        if (!pairs(triLayer[t]!, layer)) continue;
        const d2 = closestOnTriangle(px, py, pz, x, triangles[t * 3]!, triangles[t * 3 + 1]!, triangles[t * 3 + 2]!, q);
        if (d2 > range2) continue;
        if (count === list.candidates.length) {
          const bigger = new Int32Array(count * 2);
          bigger.set(list.candidates);
          list.candidates = bigger;
        }
        list.candidates[count++] = t;
      }
    }
    start[vertices.length] = count;
  }

  function refresh() {
    if (maxLayer === 0) return;
    findNear(outer, (l) => l < maxLayer, (l, layer) => l < layer);
    findNear(inner, (l) => l > 0, (l, layer) => l > layer);
  }

  /** O candidato mais perto do vértice `o` da lista (−1: nenhum); o ponto dele fica em `near`. */
  function nearest(list: ReturnType<typeof nearList>, o: number): number {
    const i = list.vertices[o]!;
    let bestD2 = Infinity;
    let best = -1;
    for (let k = list.start[o]!; k < list.start[o + 1]!; k++) {
      const t = list.candidates[k]!;
      const d2 = closestOnTriangle(x[i * 3]!, x[i * 3 + 1]!, x[i * 3 + 2]!, x, triangles[t * 3]!, triangles[t * 3 + 1]!, triangles[t * 3 + 2]!, q);
      if (d2 >= bestD2) continue;
      bestD2 = d2;
      best = t;
      near.set(q);
    }
    return best;
  }

  /**
   * Empurra para fora os vértices de cima que entraram (ou chegaram perto
   * demais) na camada de baixo. `invMass` 0 não se mexe. Devolve o maior
   * empurrão, em mm (0 sem contato).
   */
  function solve(invMass: Float64Array, prev: Float64Array, friction: Float64Array, onPush: (i: number, push: number) => void): number {
    let worst = 0;
    for (let o = 0; o < outer.vertices.length; o++) {
      const i = outer.vertices[o]!;
      if (invMass[i] === 0) continue;
      const px = x[i * 3]!,
        py = x[i * 3 + 1]!,
        pz = x[i * 3 + 2]!;
      const bestT = nearest(outer, o);
      if (bestT < 0) continue;
      triangleNormal(x, triangles[bestT * 3]!, triangles[bestT * 3 + 1]!, triangles[bestT * 3 + 2]!, nrm);
      const s = signs[bestT]!;
      const nx = nrm[0]! * s,
        ny = nrm[1]! * s,
        nz = nrm[2]! * s;
      if (nx === 0 && ny === 0 && nz === 0) continue;
      const side = (px - near[0]!) * nx + (py - near[1]!) * ny + (pz - near[2]!) * nz;
      const gap = LAYER_GAP + (thickness[i]! + triThick[bestT]!) / 2;
      if (side >= gap || side < -LAYER_MAX_DEPTH) continue;
      const push = gap - side;
      x[i * 3] = px + nx * push;
      x[i * 3 + 1] = py + ny * push;
      x[i * 3 + 2] = pz + nz * push;
      // Atrito com a camada de baixo, como com o corpo: tira parte do deslizamento.
      const mx = x[i * 3]! - prev[i * 3]!;
      const my = x[i * 3 + 1]! - prev[i * 3 + 1]!;
      const mz = x[i * 3 + 2]! - prev[i * 3 + 2]!;
      const out = mx * nx + my * ny + mz * nz;
      const f = friction[i]!;
      x[i * 3] = x[i * 3]! - (mx - out * nx) * f;
      x[i * 3 + 1] = x[i * 3 + 1]! - (my - out * ny) * f;
      x[i * 3 + 2] = x[i * 3 + 2]! - (mz - out * nz) * f;
      const [a, b, c] = [triangles[bestT * 3]!, triangles[bestT * 3 + 1]!, triangles[bestT * 3 + 2]!];
      weights(near, a, b, c, bary);
      calm(prev, i, nx, ny, nz, bary[0]! * along(prev, a, nx, ny, nz) + bary[1]! * along(prev, b, nx, ny, nz) + bary[2]! * along(prev, c, nx, ny, nz));
      onPush(i, push);
      worst = Math.max(worst, push);
    }
    return Math.max(worst, liftPierced(invMass, prev, onPush));
  }

  /** O triângulo de cima que um vértice de baixo furou (ou quase) sai de cima dele; o de baixo não se mexe. */
  function liftPierced(invMass: Float64Array, prev: Float64Array, onPush: (i: number, push: number) => void): number {
    let worst = 0;
    for (let o = 0; o < inner.vertices.length; o++) {
      const i = inner.vertices[o]!;
      const t = nearest(inner, o);
      if (t < 0) continue;
      const a = triangles[t * 3]!,
        b = triangles[t * 3 + 1]!,
        c = triangles[t * 3 + 2]!;
      triangleNormal(x, a, b, c, nrm);
      const s = signs[t]!;
      const nx = nrm[0]! * s,
        ny = nrm[1]! * s,
        nz = nrm[2]! * s;
      const dx = near[0]! - x[i * 3]!,
        dy = near[1]! - x[i * 3 + 1]!,
        dz = near[2]! - x[i * 3 + 2]!;
      const side = dx * nx + dy * ny + dz * nz;
      const gap = LAYER_GAP + (thickness[i]! + triThick[t]!) / 2;
      if (side >= gap || side < -LAYER_MAX_DEPTH) continue;
      // Só o que está de frente para o triângulo: além da borda livre (abaixo da barra) não há o que levantar.
      if (Math.hypot(dx - side * nx, dy - side * ny, dz - side * nz) > PIERCE_SLACK) continue;
      weights(near, a, b, c, bary);
      const wa = invMass[a] === 0 ? 0 : bary[0]!,
        wb = invMass[b] === 0 ? 0 : bary[1]!,
        wc = invMass[c] === 0 ? 0 : bary[2]!;
      const sum = wa * wa + wb * wb + wc * wc;
      if (sum < 1e-9) continue;
      const push = Math.min(gap - side, PIERCE_STEP) / sum;
      const below = along(prev, i, nx, ny, nz);
      lift(a, wa * push);
      lift(b, wb * push);
      lift(c, wc * push);
      worst = Math.max(worst, gap - side);

      function lift(v: number, d: number) {
        if (d === 0) return;
        x[v * 3] = x[v * 3]! + nx * d;
        x[v * 3 + 1] = x[v * 3 + 1]! + ny * d;
        x[v * 3 + 2] = x[v * 3 + 2]! + nz * d;
        calm(prev, v, nx, ny, nz, below);
        onPush(v, d);
      }
    }
    return worst;
  }

  /** Quanto o vértice andou neste subpasso na direção (nx, ny, nz). */
  function along(prev: Float64Array, v: number, nx: number, ny: number, nz: number): number {
    return (x[v * 3]! - prev[v * 3]!) * nx + (x[v * 3 + 1]! - prev[v * 3 + 1]!) * ny + (x[v * 3 + 2]! - prev[v * 3 + 2]!) * nz;
  }

  /**
   * Contato sem quique: o vértice empurrado sai com a velocidade da roupa de baixo (`below`, mm no subpasso),
   * nunca mais. A velocidade vem de x − prev, e milímetros num subpasso viram metros por segundo: a saia tremia
   * na pose sentada.
   */
  function calm(prev: Float64Array, v: number, nx: number, ny: number, nz: number, below: number) {
    const extra = along(prev, v, nx, ny, nz) - Math.max(0, below);
    if (extra <= 0) return;
    prev[v * 3] = prev[v * 3]! + nx * extra;
    prev[v * 3 + 1] = prev[v * 3 + 1]! + ny * extra;
    prev[v * 3 + 2] = prev[v * 3 + 2]! + nz * extra;
  }

  /** Pesos de um ponto do triângulo (a, b, c) nas três pontas. */
  function weights(p: Float64Array, a: number, b: number, c: number, out: Float64Array) {
    const at = (v: number, k: number) => x[v * 3 + k]! - x[a * 3 + k]!;
    let bb = 0,
      bc = 0,
      cc = 0,
      pb = 0,
      pc = 0;
    for (let k = 0; k < 3; k++) {
      const u = at(b, k),
        w = at(c, k),
        d = p[k]! - x[a * 3 + k]!;
      bb += u * u;
      bc += u * w;
      cc += w * w;
      pb += d * u;
      pc += d * w;
    }
    const det = bb * cc - bc * bc || 1;
    out[1] = (cc * pb - bc * pc) / det;
    out[2] = (bb * pc - bc * pb) / det;
    out[0] = 1 - out[1] - out[2];
  }

  return { refresh, solve, hasLayers: maxLayer > 0 };
}
