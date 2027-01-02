import type { Seam } from "@alinhavo/geometry";
import { createAirSolver, type Air } from "./air";
import { MAX_OVERESTIMATE, TRUSTED_CLEARANCE_MM, newContact, queryContact, type Collider, type Vec3 } from "./collider";
import { bendingRigidity, stretchCompliance, type Fabric } from "./fabrics";
import { FIRM_STRETCH, firmBendFactor, firmEdgeKey, firmStretchLimits, type FirmEdge } from "./firm-edges";
import { hypot3 } from "./hypot";
import { createLayerSolver, outwardSigns } from "./layers";
import type { PieceMesh } from "./mesh";
import { createSolver, type ConstraintPasses, type SolverId } from "./solver";
import { seamLinks, type SeamOpening } from "./seam-links";

/**
 * Simulação do tecido por XPBD (Macklin, Müller e Chentanez, 2016), no
 * esquema de "passos pequenos": vários subpassos por quadro, uma iteração de
 * restrições em cada. Implementação de referência em TypeScript, sem
 * dependências e sem DOM, para rodar num Web Worker. Unidades: mm, g e s.
 */

/**
 * Onde a parte começa no espaço: o ponto (u, v) do molde, em mm, vai para
 * origin + u·xAxis + v·yAxis. O padrão deixa a parte de pé no plano z = 0,
 * com o alto do molde para cima (o Y do molde cresce para baixo).
 */
export type Placement = { origin: Vec3; xAxis: Vec3; yAxis: Vec3 };

export const DEFAULT_PLACEMENT: Placement = {
  origin: { x: 0, y: 0, z: 0 },
  xAxis: { x: 1, y: 0, z: 0 },
  yAxis: { x: 0, y: -1, z: 0 },
};

/**
 * Uma parte na simulação. `initial` (x, y, z por vértice, em mm) dá a posição
 * 3D inicial pronta, por exemplo enrolada no corpo (`placeGarment`); sem ela,
 * vale `placement` (a parte plana). O repouso do tecido é sempre o do molde.
 * `fabric`: o tecido desta parte (padrão: o das opções), para um look com
 * roupas de tecidos diferentes. `layer`: a camada no look (0, padrão, é a de
 * dentro); uma parte não entra nas partes de camada menor (ver `layers.ts`).
 */
export type SimPiece = { mesh: PieceMesh; placement?: Placement; initial?: Float64Array; fabric?: Fabric; layer?: number };

export type SimulationOptions = {
  /** Tecido das partes que não dizem o seu. */
  fabric: Fabric;
  seams?: Seam[];
  /**
   * Trechos de segmento que ficam sem costurar (zíper aberto): os pontos da
   * costura dentro do trecho, de qualquer um dos dois lados, não são puxados.
   * Fração do segmento no sentido da peça, como em `garmentAtSize(...).openings`.
   */
  openings?: SeamOpening[];
  /** Bordas acabadas mais firmes (ver `firm-edges.ts`). Sem elas, simula igual número a número. */
  firmEdges?: readonly FirmEdge[];
  colliders?: Collider[];
  /** mm/s². Padrão: 9810 para baixo (−y). */
  gravity?: Vec3;
  /** Subpassos por chamada de step. Padrão: 20. */
  substeps?: number;
  /** Amortecimento da velocidade, por segundo. Padrão: 1. */
  damping?: number;
  /**
   * Passadas pelas restrições em cada subpasso. Padrão: 1. Roupas inteiras
   * (muitas restrições encadeadas) convergem melhor com 2 ou 3.
   */
  iterations?: number;
  /** Velocidade com que as costuras se fecham, em mm/s. Padrão: 300. */
  seamClosingSpeed?: number;
  /**
   * Fase de costura, em s (padrão 0 = sem): a gravidade só entra quando as
   * costuras fecham (vão abaixo de 1 mm) ou quando esse tempo acaba. Sem ela,
   * uma roupa presa nos ombros (top de alças) cai antes de a alça se fechar.
   */
  sewingTime?: number;
  /**
   * Resolvedor das restrições em cada subpasso (`solver.ts`). Padrão: `xpbd`,
   * a referência. Os outros são experimentos do benchmark (`docs/13-medida-do-solver.md`).
   */
  solver?: SolverId;
  /** Só para o benchmark: o raio espectral do `xpbd-chebyshev` (padrão `CHEBYSHEV_RHO`). */
  solverRho?: number;
};

export type Simulation = {
  /** x, y, z de cada vértice, em mm. Atualizado a cada step. */
  readonly positions: Float64Array;
  readonly vertexCount: number;
  /** Três índices (globais) por triângulo, na ordem de triangleStretch. */
  readonly triangles: Uint32Array;
  /** Índice do primeiro vértice de cada parte (pelo id da parte). */
  readonly pieceOffset: ReadonlyMap<string, number>;
  /** Tempo simulado, em s. */
  readonly time: number;
  /**
   * Avança `dt` segundos (padrão: um quadro de 1/60 s). `onSubstep` é chamado
   * antes de cada subpasso, com o tempo simulado: é onde o corpo em movimento
   * troca o colisor (`setColliders`).
   * `air`: o ar nesse passo (`air.ts`), perguntado a cada subpasso. Vale só para
   * esta chamada, sem ficar guardado; sem ele, a conta é a de sempre, número a número.
   */
  step(dt?: number, onSubstep?: (time: number) => void, air?: Air): void;
  /**
   * Troca os obstáculos (o corpo em movimento). `movedMm`: quanto, no máximo,
   * a superfície deles andou desde a troca anterior. A folga guardada de cada
   * vértice cai esse tanto, para a pergunta ao corpo não ser pulada onde ele chegou perto.
   */
  setColliders(next: readonly Collider[], movedMm: number): void;
  /** Prende um vértice onde ele está (massa infinita). */
  pin(vertex: number): void;
  /** Esticamento de cada triângulo: maior (comprimento / repouso − 1) entre suas arestas. */
  triangleStretch(): Float64Array;
  /** Maior distância, em mm, entre dois pontos que uma costura deveria unir. */
  seamGap(): number;
  /** Se a gravidade já entrou (fase de costura terminada). */
  readonly sewn: boolean;
};

const MIN_DT = 1e-6;

/** Monta a simulação de um conjunto de partes (já em malha) costuradas entre si. */
/**
 * Folga (mm além da espessura `gap`) que a distância informada `distance`
 * garante, pelo contrato do Collider: só até TRUSTED_CLEARANCE_MM e com a
 * distância real pelo menos a informada ÷ MAX_OVERESTIMATE. Zero ou menos =
 * perguntar de novo no próximo subpasso.
 */
export function safeClearance(distance: number, gap: number): number {
  return Math.min(distance, gap + TRUSTED_CLEARANCE_MM) / MAX_OVERESTIMATE - gap;
}

export function createSimulation(pieces: SimPiece[], options: SimulationOptions): Simulation {
  const { fabric } = options;
  const gravity = options.gravity ?? { x: 0, y: -9810, z: 0 };
  const substeps = Math.max(1, Math.round(options.substeps ?? 20));
  const damping = Math.max(0, options.damping ?? 1);
  const closing = Math.max(0, options.seamClosingSpeed ?? 300);
  const iterations = Math.max(1, Math.round(options.iterations ?? 1));
  let colliders: readonly Collider[] = options.colliders ?? [];

  // --- Vértices e massa -----------------------------------------------------
  const pieceOffset = new Map<string, number>();
  let n = 0;
  for (const { mesh } of pieces) {
    if (pieceOffset.has(mesh.pieceId)) throw new Error(`A parte ${mesh.pieceId} entrou duas vezes na simulação.`);
    pieceOffset.set(mesh.pieceId, n);
    n += mesh.positions.length / 2;
  }
  const x = new Float64Array(n * 3);
  const prev = new Float64Array(n * 3);
  const v = new Float64Array(n * 3);
  const mass = new Float64Array(n);
  const invMass = new Float64Array(n);
  // Tecido por vértice e por restrição: cada parte pode ter o seu.
  const thickness = new Float64Array(n);
  const friction = new Float64Array(n);
  const vertexLayer = new Int32Array(n);
  const stretchMaxList: number[] = []; // (1 + maxStretch) por aresta

  const triangles: number[] = [];
  const stretchEdgesList: number[] = []; // pares (i, j)
  const stretchRestList: number[] = [];
  const stretchAlphaList: number[] = [];
  // Flexão de curvatura: 4 vértices e 4 pesos por aresta interna, e a
  // complacência de cada uma.
  const curveIdxList: number[] = [];
  const curveKList: number[] = [];
  const curveAlphaList: number[] = [];

  const restLength: number[] = []; // por lado de triângulo, no molde (2D)
  for (const { mesh, placement = DEFAULT_PLACEMENT, initial, fabric: own, layer = 0 } of pieces) {
    const off = pieceOffset.get(mesh.pieceId)!;
    const count = mesh.positions.length / 2;
    const pf = own ?? fabric;
    const densityPerMm2 = pf.density * 1e-6; // g/m² → g/mm²
    if (!Number.isInteger(layer) || layer < 0) throw new Error(`Camada inválida na parte ${mesh.pieceId}: ${layer}.`);
    thickness.fill(pf.thickness, off, off + count);
    friction.fill(pf.friction, off, off + count);
    vertexLayer.fill(layer, off, off + count);
    if (initial) {
      if (initial.length !== count * 3) throw new Error(`Posições iniciais da parte ${mesh.pieceId} não batem com a malha.`);
      x.set(initial, off * 3);
    } else {
      const { origin, xAxis, yAxis } = placement;
      for (let i = 0; i < count; i++) {
        const u = mesh.positions[i * 2]!;
        const w = mesh.positions[i * 2 + 1]!;
        const g = (off + i) * 3;
        x[g] = origin.x + u * xAxis.x + w * yAxis.x;
        x[g + 1] = origin.y + u * xAxis.y + w * yAxis.y;
        x[g + 2] = origin.z + u * xAxis.z + w * yAxis.z;
      }
    }
    for (let k = 0; k < mesh.triangles.length; k += 3) {
      for (let c = 0; c < 3; c++) {
        const a = mesh.triangles[k + c]!;
        const b = mesh.triangles[k + ((c + 1) % 3)]!;
        restLength.push(Math.hypot(mesh.positions[a * 2]! - mesh.positions[b * 2]!, mesh.positions[a * 2 + 1]! - mesh.positions[b * 2 + 1]!));
      }
    }
    for (let k = 0; k < mesh.triangles.length; k += 3) {
      const share = (mesh.restArea[k / 3]! * densityPerMm2) / 3;
      for (let c = 0; c < 3; c++) {
        const i = off + mesh.triangles[k + c]!;
        mass[i] = mass[i]! + share;
        triangles.push(i);
      }
    }
    const firmLimit = firmStretchLimits(mesh, options.firmEdges ?? []);
    for (let k = 0; k < mesh.edges.length; k += 2) {
      const a = mesh.edges[k]!;
      const b = mesh.edges[k + 1]!;
      stretchEdgesList.push(off + a, off + b);
      stretchRestList.push(Math.hypot(mesh.positions[a * 2]! - mesh.positions[b * 2]!, mesh.positions[a * 2 + 1]! - mesh.positions[b * 2 + 1]!));
      const firm = firmLimit.get(firmEdgeKey(a, b));
      stretchMaxList.push(1 + Math.min(Math.max(0, pf.maxStretch), firm ?? Infinity));
      const compliance = stretchCompliance(
        pf,
        mesh.grainCoords[b * 2]! - mesh.grainCoords[a * 2]!,
        mesh.grainCoords[b * 2 + 1]! - mesh.grainCoords[a * 2 + 1]!,
      );
      stretchAlphaList.push(firm === undefined ? compliance : Math.min(FIRM_STRETCH, compliance));
    }
    // Energia ½·(B ÷ (A1 + A2))·|Σ Kᵢxᵢ|² (ver collectCurvatureStencils);
    // tecido sem rigidez (comprimento 0) fica sem flexão.
    const rigidity = bendingRigidity(pf);
    const areas: number[] = [];
    const before = curveIdxList.length;
    collectCurvatureStencils(mesh, off, curveIdxList, curveKList, areas);
    const firmBend = firmBendFactor(mesh, options.firmEdges ?? []);
    if (rigidity > 0) {
      areas.forEach((a, m) => {
        const o = before + m * 4;
        const bend = firmBend ? firmBend(curveIdxList[o]! - off, curveIdxList[o + 1]! - off, curveIdxList[o + 2]! - off, curveIdxList[o + 3]! - off) : 1;
        curveAlphaList.push(a / (rigidity * bend));
      });
    } else {
      curveIdxList.length = before;
      curveKList.length = before;
    }
  }
  // O laço da simulação lê estas listas milhões de vezes: em listas de números corridos.
  const stretchEdges = Uint32Array.from(stretchEdgesList); // pares (i, j)
  const stretchRest = Float64Array.from(stretchRestList);
  const stretchMax = Float64Array.from(stretchMaxList);
  const stretchAlpha = Float64Array.from(stretchAlphaList);
  const curveIdx = Uint32Array.from(curveIdxList);
  const curveK = Float64Array.from(curveKList);
  const curveAlpha = Float64Array.from(curveAlphaList);
  for (let i = 0; i < n; i++) invMass[i] = mass[i]! > 0 ? 1 / mass[i]! : 0;
  prev.set(x);

  // --- Costuras -------------------------------------------------------------
  // Cada ponto de um lado é puxado até o ponto correspondente do outro (pela
  // posição relativa no segmento), interpolado entre dois vértices.
  const seamA: number[] = [];
  const seamB0: number[] = [];
  const seamB1: number[] = [];
  const seamW1: number[] = [];
  const seamStart: number[] = [];
  const meshById = new Map(pieces.map((p) => [p.mesh.pieceId, p.mesh]));
  for (const { a, b0, b1, w1 } of seamLinks(meshById, pieceOffset, options.seams ?? [], options.openings)) {
    seamA.push(a);
    seamB0.push(b0);
    seamB1.push(b1);
    seamW1.push(w1);
    seamStart.push(distanceToBlend(x, a, b0, b1, w1));
  }

  // --- Ar ------------------------------------------------------------------
  const outward = Int8Array.from(pieces.flatMap(({ mesh }) => Array.from(outwardSigns(mesh))));
  /** Montado no primeiro passo com ar: em pé ele não existe. */
  let blow: ReturnType<typeof createAirSolver> | null = null;
  const airSolver = () => {
    const density = pieces.flatMap(({ mesh, fabric: own }) => Array.from(mesh.restArea, () => (own ?? fabric).density * 1e-6));
    const triangleMass = pieces.flatMap(({ mesh }) => Array.from(mesh.restArea)).map((area, t) => area * density[t]!);
    return createAirSolver({ triangles: Uint32Array.from(triangles), triangleMass: Float64Array.from(triangleMass), triangleDensity: Float64Array.from(density), signs: outward });
  };

  // --- Camadas -------------------------------------------------------------
  const layers = createLayerSolver({
    x,
    triangles,
    vertexLayer,
    thickness,
    signs: outward,
  });

  let time = 0;
  const sewingTime = Math.max(0, options.sewingTime ?? 0);
  let sewn = sewingTime === 0;
  /** Costuras fechadas (vão ≤ 1 mm): só daí em diante o atrito segura (estático). */
  let closed = seamA.length === 0;

  // --- Restrições -----------------------------------------------------------
  function solveDistance(i: number, j: number, rest: number, alphaTilde: number) {
    const wi = invMass[i]!;
    const wj = invMass[j]!;
    const w = wi + wj;
    if (w === 0) return;
    const dx = x[i * 3]! - x[j * 3]!;
    const dy = x[i * 3 + 1]! - x[j * 3 + 1]!;
    const dz = x[i * 3 + 2]! - x[j * 3 + 2]!;
    const len = hypot3(dx, dy, dz);
    if (len < 1e-12) return;
    const lambda = -(len - rest) / (w + alphaTilde);
    const s = lambda / len;
    x[i * 3] = x[i * 3]! + dx * s * wi;
    x[i * 3 + 1] = x[i * 3 + 1]! + dy * s * wi;
    x[i * 3 + 2] = x[i * 3 + 2]! + dz * s * wi;
    x[j * 3] = x[j * 3]! - dx * s * wj;
    x[j * 3 + 1] = x[j * 3 + 1]! - dy * s * wj;
    x[j * 3 + 2] = x[j * 3 + 2]! - dz * s * wj;
  }

  /**
   * Flexão de curvatura: C = |Σ Kᵢ·xᵢ| (zero com o tecido plano, o repouso),
   * gradiente Kᵢ·n em cada um dos 4 vértices, n = Σ Kᵢxᵢ ÷ C.
   */
  function solveCurvature(k: number, alphaTilde: number) {
    const o = k * 4;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let w = 0;
    for (let m = 0; m < 4; m++) {
      const i = curveIdx[o + m]!;
      const km = curveK[o + m]!;
      sx += km * x[i * 3]!;
      sy += km * x[i * 3 + 1]!;
      sz += km * x[i * 3 + 2]!;
      w += invMass[i]! * km * km;
    }
    const c = hypot3(sx, sy, sz);
    if (c < 1e-12 || w === 0) return;
    const s = -c / (w + alphaTilde) / c;
    for (let m = 0; m < 4; m++) {
      const i = curveIdx[o + m]!;
      const f = invMass[i]! * curveK[o + m]! * s;
      x[i * 3] = x[i * 3]! + sx * f;
      x[i * 3 + 1] = x[i * 3 + 1]! + sy * f;
      x[i * 3 + 2] = x[i * 3 + 2]! + sz * f;
    }
  }

  /**
   * `solveDistance` em todas as arestas e `solveCurvature` em todas as dobras,
   * na ordem delas: as mesmas contas num laço só, com o que não muda entre os
   * subpassos já pronto (é aqui que a simulação passa quase todo o tempo).
   */
  const edgeCount = stretchRest.length;
  const curveCount = curveAlpha.length;
  /** Peso de cada aresta (soma das massas inversas), e os de cada dobra; refeitos quando um vértice é preso. */
  const edgeW = new Float64Array(edgeCount);
  const curveW = new Float64Array(curveCount);
  const curvePull = new Float64Array(curveCount * 4); // massa inversa × K
  /** Complacência ÷ h², guardada enquanto o subpasso tem o mesmo tamanho. */
  const stretchTilde = new Float64Array(edgeCount);
  const curveTilde = new Float64Array(curveCount);
  let weighed = false;
  let tildeH2 = NaN;

  function prepare(h2: number) {
    if (!weighed) {
      weighed = true;
      for (let k = 0; k < edgeCount; k++) edgeW[k] = invMass[stretchEdges[k * 2]!]! + invMass[stretchEdges[k * 2 + 1]!]!;
      for (let k = 0; k < curveCount; k++) {
        let w = 0;
        for (let m = k * 4; m < k * 4 + 4; m++) {
          const wi = invMass[curveIdx[m]!]!;
          w += wi * curveK[m]! * curveK[m]!;
          curvePull[m] = wi * curveK[m]!;
        }
        curveW[k] = w;
      }
    }
    if (h2 === tildeH2) return;
    tildeH2 = h2;
    for (let k = 0; k < edgeCount; k++) stretchTilde[k] = stretchAlpha[k]! / h2;
    for (let k = 0; k < curveCount; k++) curveTilde[k] = curveAlpha[k]! / h2;
  }

  function stretchAll(h2: number) {
    prepare(h2);
    for (let k = 0; k < edgeCount; k++) {
      const w = edgeW[k]!;
      if (w === 0) continue;
      const vi = stretchEdges[k * 2]!;
      const vj = stretchEdges[k * 2 + 1]!;
      const i = vi * 3;
      const j = vj * 3;
      const xi = x[i]!;
      const yi = x[i + 1]!;
      const zi = x[i + 2]!;
      const xj = x[j]!;
      const yj = x[j + 1]!;
      const zj = x[j + 2]!;
      const dx = xi - xj;
      const dy = yi - yj;
      const dz = zi - zj;
      const len = hypot3(dx, dy, dz);
      if (len < 1e-12) continue;
      const s = -(len - stretchRest[k]!) / (w + stretchTilde[k]!) / len;
      const sx = dx * s;
      const sy = dy * s;
      const sz = dz * s;
      const wi = invMass[vi]!;
      const wj = invMass[vj]!;
      x[i] = xi + sx * wi;
      x[i + 1] = yi + sy * wi;
      x[i + 2] = zi + sz * wi;
      x[j] = xj - sx * wj;
      x[j + 1] = yj - sy * wj;
      x[j + 2] = zj - sz * wj;
    }
  }

  function curveAll(h2: number) {
    prepare(h2);
    for (let k = 0; k < curveCount; k++) {
      const w = curveW[k]!;
      if (w === 0) continue;
      const o = k * 4;
      const a = curveIdx[o]! * 3;
      const b = curveIdx[o + 1]! * 3;
      const c = curveIdx[o + 2]! * 3;
      const d = curveIdx[o + 3]! * 3;
      const ka = curveK[o]!;
      const kb = curveK[o + 1]!;
      const kc = curveK[o + 2]!;
      const kd = curveK[o + 3]!;
      const sx = ka * x[a]! + kb * x[b]! + kc * x[c]! + kd * x[d]!;
      const sy = ka * x[a + 1]! + kb * x[b + 1]! + kc * x[c + 1]! + kd * x[d + 1]!;
      const sz = ka * x[a + 2]! + kb * x[b + 2]! + kc * x[c + 2]! + kd * x[d + 2]!;
      const bend = hypot3(sx, sy, sz);
      if (bend < 1e-12) continue;
      const s = -bend / (w + curveTilde[k]!) / bend;
      const fa = curvePull[o]! * s;
      const fb = curvePull[o + 1]! * s;
      const fc = curvePull[o + 2]! * s;
      const fd = curvePull[o + 3]! * s;
      x[a] = x[a]! + sx * fa;
      x[a + 1] = x[a + 1]! + sy * fa;
      x[a + 2] = x[a + 2]! + sz * fa;
      x[b] = x[b]! + sx * fb;
      x[b + 1] = x[b + 1]! + sy * fb;
      x[b + 2] = x[b + 2]! + sz * fb;
      x[c] = x[c]! + sx * fc;
      x[c + 1] = x[c + 1]! + sy * fc;
      x[c + 2] = x[c + 2]! + sz * fc;
      x[d] = x[d]! + sx * fd;
      x[d + 1] = x[d + 1]! + sy * fd;
      x[d + 2] = x[d + 2]! + sz * fd;
    }
  }

  // XPBD com o multiplicador acumulado no subpasso (Macklin, Müller e Chentanez, 2016, eq. 18):
  // Δλ = (−C − α̃λ) ÷ (w + α̃). Com ele a complacência vale com qualquer número de iterações;
  // as de cima recomeçam λ em zero a cada iteração (cada iteração a mais endurece o tecido).
  const stretchLambda = new Float64Array(stretchRest.length);
  const curveLambda = new Float64Array(curveAlpha.length);

  function solveDistanceXpbd(k: number, alphaTilde: number) {
    const i = stretchEdges[k * 2]!;
    const j = stretchEdges[k * 2 + 1]!;
    const wi = invMass[i]!;
    const wj = invMass[j]!;
    const w = wi + wj;
    if (w === 0) return;
    const dx = x[i * 3]! - x[j * 3]!;
    const dy = x[i * 3 + 1]! - x[j * 3 + 1]!;
    const dz = x[i * 3 + 2]! - x[j * 3 + 2]!;
    const len = hypot3(dx, dy, dz);
    if (len < 1e-12) return;
    const dLambda = (-(len - stretchRest[k]!) - alphaTilde * stretchLambda[k]!) / (w + alphaTilde);
    stretchLambda[k] = stretchLambda[k]! + dLambda;
    const s = dLambda / len;
    x[i * 3] = x[i * 3]! + dx * s * wi;
    x[i * 3 + 1] = x[i * 3 + 1]! + dy * s * wi;
    x[i * 3 + 2] = x[i * 3 + 2]! + dz * s * wi;
    x[j * 3] = x[j * 3]! - dx * s * wj;
    x[j * 3 + 1] = x[j * 3 + 1]! - dy * s * wj;
    x[j * 3 + 2] = x[j * 3 + 2]! - dz * s * wj;
  }

  function solveCurvatureXpbd(k: number, alphaTilde: number) {
    const o = k * 4;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let w = 0;
    for (let m = 0; m < 4; m++) {
      const i = curveIdx[o + m]!;
      const km = curveK[o + m]!;
      sx += km * x[i * 3]!;
      sy += km * x[i * 3 + 1]!;
      sz += km * x[i * 3 + 2]!;
      w += invMass[i]! * km * km;
    }
    const c = hypot3(sx, sy, sz);
    if (c < 1e-12 || w === 0) return;
    const dLambda = (-c - alphaTilde * curveLambda[k]!) / (w + alphaTilde);
    curveLambda[k] = curveLambda[k]! + dLambda;
    const s = dLambda / c;
    for (let m = 0; m < 4; m++) {
      const i = curveIdx[o + m]!;
      const f = invMass[i]! * curveK[o + m]! * s;
      x[i * 3] = x[i * 3]! + sx * f;
      x[i * 3 + 1] = x[i * 3 + 1]! + sy * f;
      x[i * 3 + 2] = x[i * 3 + 2]! + sz * f;
    }
  }

  /** Aproxima o vértice a do ponto (1 − w1)·b0 + w1·b1 até a distância `rest`. */
  function solveSeam(a: number, b0: number, b1: number, w1: number, rest: number, alphaTilde: number) {
    const w0 = 1 - w1;
    const wa = invMass[a]!;
    const wb0 = invMass[b0]!;
    const wb1 = invMass[b1]!;
    const w = wa + w0 * w0 * wb0 + w1 * w1 * wb1;
    if (w === 0) return;
    const dx = x[a * 3]! - (w0 * x[b0 * 3]! + w1 * x[b1 * 3]!);
    const dy = x[a * 3 + 1]! - (w0 * x[b0 * 3 + 1]! + w1 * x[b1 * 3 + 1]!);
    const dz = x[a * 3 + 2]! - (w0 * x[b0 * 3 + 2]! + w1 * x[b1 * 3 + 2]!);
    const len = hypot3(dx, dy, dz);
    if (len <= rest || len < 1e-12) return; // costura só puxa, nunca empurra
    const lambda = -(len - rest) / (w + alphaTilde);
    const s = lambda / len;
    for (let c = 0; c < 3; c++) {
      const d = c === 0 ? dx : c === 1 ? dy : dz;
      x[a * 3 + c] = x[a * 3 + c]! + d * s * wa;
      x[b0 * 3 + c] = x[b0 * 3 + c]! - d * s * w0 * wb0;
      x[b1 * 3 + c] = x[b1 * 3 + c]! - d * s * w1 * wb1;
    }
  }

  /**
   * Folga conhecida de cada vértice até o obstáculo mais próximo (mm além da
   * espessura): a real é pelo menos esta, então enquanto o vértice não anda
   * isso não é preciso perguntar de novo. Vem da distância informada com o
   * teto e o desconto do contrato do Collider (`safeClearance`): longe da
   * pele a distância do manequim sai inflada, e confiar nela deixava um
   * vértice chegar ao ombro sem ser empurrado.
   */
  const clearance = new Float64Array(n).fill(-1);
  /**
   * Onde o vértice estava quando a folga foi medida: ela vale enquanto o
   * vértice não se afastar dali mais que ela (desigualdade triangular). Medir
   * o afastamento desde ali, e não o andado no subpasso, deixa uma segunda
   * passada de colisão no mesmo subpasso perguntar só a quem mexeu de novo.
   */
  const seenAt = Float64Array.from(x);
  /** Rodadas por subpasso: um empurrão para fora de uma parte pode cair dentro de outra (axila, gancho). */
  const COLLISION_PASSES = 3;

  const contact = newContact();
  const surface: Vec3 = { x: 0, y: 0, z: 0 };

  const forgetClearance = (i: number) => {
    clearance[i] = -1;
  };

  function collide() {
    if (colliders.length === 0) return;
    for (let i = 0; i < n; i++) {
      if (invMass[i] === 0) continue;
      const gap = thickness[i]!;
      const room = clearance[i]!;
      if (room > 0) {
        // Andou menos que a folga? Pelos quadrados, e a raiz só quando a diferença é pequena demais para eles.
        const dx = x[i * 3]! - seenAt[i * 3]!;
        const dy = x[i * 3 + 1]! - seenAt[i * 3 + 1]!;
        const dz = x[i * 3 + 2]! - seenAt[i * 3 + 2]!;
        const sq = dx * dx + dy * dy + dz * dz;
        const room2 = room * room;
        if (sq < room2 * (1 - 1e-9)) continue;
        if (!(sq > room2 * (1 + 1e-9)) && room - hypot3(dx, dy, dz) > 0) continue;
      }
      // Daqui para cima a folga guardada é a mesma (safeClearance): a distância não precisa sair exata.
      const near = gap + TRUSTED_CLEARANCE_MM;
      let nearest = Infinity;
      for (let pass = 0; pass < COLLISION_PASSES; pass++) {
        nearest = Infinity;
        let pushed = false;
        for (const collider of colliders) {
          queryContact(collider, x[i * 3]!, x[i * 3 + 1]!, x[i * 3 + 2]!, near, gap, contact);
          const { distance, nx, ny, nz } = contact;
          nearest = Math.min(nearest, distance);
          if (distance >= gap) continue;
          pushed = true;
          nearest = Math.min(nearest, gap);
          const push = gap - distance;
          x[i * 3] = x[i * 3]! + nx * push;
          x[i * 3 + 1] = x[i * 3 + 1]! + ny * push;
          x[i * 3 + 2] = x[i * 3 + 2]! + nz * push;
          if (pass > 0) continue; // atrito uma vez por subpasso
          // Atrito de Coulomb, posicional: o deslize sobre a superfície neste
          // subpasso para inteiro se for menor que μ × o empurrão (atrito
          // estático); maior, perde μ × o empurrão. Sem o estático, a roupa só
          // freava e nunca parava: o cós da calça descia o quadril devagar,
          // abrindo a cada subpasso, sempre que o chão não segurava as pernas.
          // Até as costuras fecharem as partes precisam escorregar até se
          // encontrar: ali o atrito só freia (tira a fração μ do deslize), como antes.
          // Deslize em relação à superfície: num obstáculo que anda, desconta o quanto ela andou.
          const skin = collider.surfaceStep?.(x[i * 3]!, x[i * 3 + 1]!, x[i * 3 + 2]!, surface);
          const mx = x[i * 3]! - prev[i * 3]! - (skin?.x ?? 0);
          const my = x[i * 3 + 1]! - prev[i * 3 + 1]! - (skin?.y ?? 0);
          const mz = x[i * 3 + 2]! - prev[i * 3 + 2]! - (skin?.z ?? 0);
          const along = mx * nx + my * ny + mz * nz;
          const tx = mx - along * nx;
          const ty = my - along * ny;
          const tz = mz - along * nz;
          const slip = hypot3(tx, ty, tz);
          const hold = friction[i]! * push;
          const k = !closed ? friction[i]! : slip <= hold ? 1 : hold / slip;
          x[i * 3] = x[i * 3]! - tx * k;
          x[i * 3 + 1] = x[i * 3 + 1]! - ty * k;
          x[i * 3 + 2] = x[i * 3 + 2]! - tz * k;
        }
        if (!pushed) break;
      }
      // Depois de mexer no vértice, a folga vale a partir da posição atual.
      clearance[i] = safeClearance(nearest, gap);
      seenAt[i * 3] = x[i * 3]!;
      seenAt[i * 3 + 1] = x[i * 3 + 1]!;
      seenAt[i * 3 + 2] = x[i * 3 + 2]!;
    }
  }

  /**
   * Limite de esticamento (strain limiting) da aresta k: ela não passa de
   * (1 + maxStretch) × repouso. Só encurta, nunca empurra.
   */
  function limitStrain(k: number) {
    const i = stretchEdges[k * 2]!;
    const j = stretchEdges[k * 2 + 1]!;
    const limit = stretchRest[k]! * stretchMax[k]!;
    // Quase toda aresta está abaixo do limite: pelos quadrados, com sobra para o arredondamento.
    const dx = x[i * 3]! - x[j * 3]!;
    const dy = x[i * 3 + 1]! - x[j * 3 + 1]!;
    const dz = x[i * 3 + 2]! - x[j * 3 + 2]!;
    if (dx * dx + dy * dy + dz * dz < limit * limit * (1 - 1e-9)) return;
    if (distanceBetween(x, i, j) > limit) solveDistance(i, j, limit, 0);
  }

  function solveSeams(seamAlpha: number) {
    for (let k = 0; k < seamA.length; k++) {
      const rest = Math.max(0, seamStart[k]! - closing * time);
      solveSeam(seamA[k]!, seamB0[k]!, seamB1[k]!, seamW1[k]!, rest, seamAlpha);
    }
  }

  // O resolvedor passa pelas restrições; a ordem de referência está em solver.ts.
  let seamAlpha = 0;
  const passes: ConstraintPasses = {
    x,
    stretchCount: stretchRest.length,
    curveCount: curveAlpha.length,
    stretch: (k, h2) => solveDistance(stretchEdges[k * 2]!, stretchEdges[k * 2 + 1]!, stretchRest[k]!, stretchAlpha[k]! / h2),
    curve: (k, h2) => solveCurvature(k, curveAlpha[k]! / h2),
    stretchXpbd: (k, h2) => solveDistanceXpbd(k, stretchAlpha[k]! / h2),
    curveXpbd: (k, h2) => solveCurvatureXpbd(k, curveAlpha[k]! / h2),
    resetMultipliers: () => {
      stretchLambda.fill(0);
      curveLambda.fill(0);
    },
    limit: limitStrain,
    stretchAll,
    curveAll,
    limitAll: () => {
      for (let k = 0; k < edgeCount; k++) limitStrain(k);
    },
    seams: () => solveSeams(seamAlpha),
  };
  const solver = createSolver(options.solver ?? "xpbd", { stretchEdges, x, rho: options.solverRho });

  function substep(h: number, air?: Air) {
    const h2 = h * h;
    const gh = sewn ? h : 0; // sem gravidade durante a fase de costura
    if (air) (blow ??= airSolver())(x, v, invMass, air(time), h);
    for (let i = 0; i < n; i++) {
      if (invMass[i] === 0) continue;
      const g = i * 3;
      v[g] = v[g]! + gravity.x * gh;
      v[g + 1] = v[g + 1]! + gravity.y * gh;
      v[g + 2] = v[g + 2]! + gravity.z * gh;
      prev[g] = x[g]!;
      prev[g + 1] = x[g + 1]!;
      prev[g + 2] = x[g + 2]!;
      x[g] = x[g]! + v[g]! * h;
      x[g + 1] = x[g + 1]! + v[g + 1]! * h;
      x[g + 2] = x[g + 2]! + v[g + 2]! * h;
    }
    seamAlpha = 1e-7 / h2;
    solver.project(passes, h2, iterations);
    collide();
    // A camada de cima por fim: o corpo já está resolvido para a de baixo.
    // Vértice empurrado pergunta de novo ao corpo no próximo subpasso.
    if (layers.hasLayers) {
      layers.solve(invMass, prev, friction, forgetClearance);
      // O empurrão mexe num lado da costura sem o outro: fecha de novo.
      solveSeams(seamAlpha);
    }
    const keep = Math.max(0, 1 - damping * h);
    for (let i = 0; i < n; i++) {
      if (invMass[i] === 0) continue;
      for (let c = 0; c < 3; c++) {
        const g = i * 3 + c;
        v[g] = ((x[g]! - prev[g]!) / h) * keep;
      }
    }
    time += h;
  }

  function gapNow() {
    let worst = 0;
    for (let k = 0; k < seamA.length; k++) {
      worst = Math.max(worst, distanceToBlend(x, seamA[k]!, seamB0[k]!, seamB1[k]!, seamW1[k]!));
    }
    return worst;
  }

  return {
    positions: x,
    vertexCount: n,
    triangles: Uint32Array.from(triangles),
    pieceOffset,
    get time() {
      return time;
    },
    step(dt = 1 / 60, onSubstep, air) {
      if (!(dt > MIN_DT)) return;
      if (!sewn && (time >= sewingTime || gapNow() <= 1)) sewn = true;
      if (!closed && gapNow() <= 1) closed = true;
      const h = dt / substeps;
      if (layers.hasLayers) layers.refresh();
      for (let s = 0; s < substeps; s++) {
        onSubstep?.(time);
        substep(h, air);
      }
    },
    setColliders(next, movedMm) {
      colliders = [...next];
      const moved = Number.isFinite(movedMm) ? Math.max(0, movedMm) : Infinity;
      if (moved === 0) return;
      for (let i = 0; i < n; i++) clearance[i] = clearance[i]! - moved;
    },
    get sewn() {
      return sewn;
    },
    pin(vertex) {
      if (vertex < 0 || vertex >= n) throw new Error(`Vértice ${vertex} não existe.`);
      invMass[vertex] = 0;
      weighed = false;
      v[vertex * 3] = 0;
      v[vertex * 3 + 1] = 0;
      v[vertex * 3 + 2] = 0;
    },
    triangleStretch() {
      const out = new Float64Array(triangles.length / 3);
      for (let k = 0; k < triangles.length; k += 3) {
        let worst = -Infinity;
        for (let c = 0; c < 3; c++) {
          const len = distanceBetween(x, triangles[k + c]!, triangles[k + ((c + 1) % 3)]!);
          worst = Math.max(worst, len / restLength[k + c]! - 1);
        }
        out[k / 3] = worst;
      }
      return out;
    },
    seamGap: gapNow,
  };
}

// ---------------------------------------------------------------------------

function distanceBetween(x: Float64Array, i: number, j: number): number {
  return hypot3(x[i * 3]! - x[j * 3]!, x[i * 3 + 1]! - x[j * 3 + 1]!, x[i * 3 + 2]! - x[j * 3 + 2]!);
}

function distanceToBlend(x: Float64Array, a: number, b0: number, b1: number, w1: number): number {
  const w0 = 1 - w1;
  return hypot3(
    x[a * 3]! - (w0 * x[b0 * 3]! + w1 * x[b1 * 3]!),
    x[a * 3 + 1]! - (w0 * x[b0 * 3 + 1]! + w1 * x[b1 * 3 + 1]!),
    x[a * 3 + 2]! - (w0 * x[b0 * 3 + 2]! + w1 * x[b1 * 3 + 2]!),
  );
}

const cot = (ax: number, ay: number, bx: number, by: number): number => {
  const cross = Math.abs(ax * by - ay * bx);
  return cross < 1e-12 ? 0 : (ax * bx + ay * by) / cross;
};

/**
 * Flexão de curvatura (energia quadrática de Bergou, Wardetzky, Harmon, Zorin
 * e Grinspun, 2006): para cada aresta interna (i, j), com os vértices opostos
 * k e l, pesos pelas cotangentes no molde (o repouso, plano):
 * K = [cot αⱼ₁ + cot αⱼ₂, cot αᵢ₁ + cot αᵢ₂, −(cot αᵢ₁ + cot αⱼ₁), −(cot αᵢ₂ + cot αⱼ₂)].
 * Σ Kᵢxᵢ é zero no plano e mede a curvatura fora dele. Com a energia
 * ½·B ÷ (A1 + A2)·|Σ Kᵢxᵢ|², a soma num cilindro de raio R dá B/2 ÷ R² por
 * área (conferido no teste), igual à placa contínua, em qualquer malha.
 * Grava em `idx`/`k` 4 por aresta e em `areas` A1 + A2 (mm²).
 */
export function collectCurvatureStencils(mesh: PieceMesh, off: number, idx: number[], k: number[], areas: number[]) {
  const p = mesh.positions;
  const t = mesh.triangles;
  const opposite = new Map<number, number>(); // aresta → triângulo
  for (let tri = 0; tri < t.length; tri += 3) {
    for (let c = 0; c < 3; c++) {
      const a = t[tri + c]!;
      const b = t[tri + ((c + 1) % 3)]!;
      const key = a < b ? a * 0x100000 + b : b * 0x100000 + a;
      const other = opposite.get(key);
      if (other === undefined) {
        opposite.set(key, tri);
        continue;
      }
      const i = a;
      const j = b;
      const o1 = t[tri + ((c + 2) % 3)]!;
      const o2 = t[other]! + t[other + 1]! + t[other + 2]! - i - j;
      const X = (v: number) => p[v * 2]!;
      const Y = (v: number) => p[v * 2 + 1]!;
      // Ângulos em i e em j de cada triângulo.
      const ci1 = cot(X(j) - X(i), Y(j) - Y(i), X(o1) - X(i), Y(o1) - Y(i));
      const cj1 = cot(X(i) - X(j), Y(i) - Y(j), X(o1) - X(j), Y(o1) - Y(j));
      const ci2 = cot(X(j) - X(i), Y(j) - Y(i), X(o2) - X(i), Y(o2) - Y(i));
      const cj2 = cot(X(i) - X(j), Y(i) - Y(j), X(o2) - X(j), Y(o2) - Y(j));
      const area = mesh.restArea[tri / 3]! + mesh.restArea[other / 3]!;
      if (!(area > 1e-9)) continue;
      idx.push(off + i, off + j, off + o1, off + o2);
      k.push(cj1 + cj2, ci1 + ci2, -(ci1 + cj1), -(ci2 + cj2));
      areas.push(area);
    }
  }
}
