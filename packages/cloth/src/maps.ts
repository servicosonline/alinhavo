import type { LegSample } from "./body/types";
import type { Collider } from "./collider";

/**
 * Mapas da Prova: pressão (quanto o tecido está esticado) e folga (quanto
 * sobra até o corpo), por vértice, para colorir a roupa.
 */

/**
 * Esticamento por vértice: média do esticamento dos triângulos em volta
 * (fração: 0,05 = 5%). Negativo é tecido folgado (mais curto que no molde).
 */
export function vertexStretch(triangles: Uint32Array, triangleStretch: Float64Array, vertexCount: number): Float64Array {
  const sum = new Float64Array(vertexCount);
  const count = new Uint32Array(vertexCount);
  for (let k = 0; k < triangleStretch.length; k++) {
    const s = triangleStretch[k]!;
    for (let c = 0; c < 3; c++) {
      const v = triangles[k * 3 + c]!;
      sum[v] = sum[v]! + s;
      count[v] = count[v]! + 1;
    }
  }
  for (let v = 0; v < vertexCount; v++) sum[v] = count[v]! > 0 ? sum[v]! / count[v]! : 0;
  return sum;
}

/**
 * Folga por vértice, em mm: distância até o obstáculo mais próximo menos a
 * espessura do tecido (encostado = 0). Passe só o corpo, sem o chão.
 */
export function vertexClearance(positions: Float64Array, colliders: readonly Collider[], thickness: number): Float64Array {
  const n = positions.length / 3;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let d = Infinity;
    for (const c of colliders) d = Math.min(d, c.query(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!).distance);
    out[i] = Math.max(0, d - thickness);
  }
  return out;
}

export type MapSummary = {
  /** Maior esticamento de um triângulo (fração). Costuma ser um pico local junto às costuras. */
  maxStretch: number;
  /**
   * Esticamento abaixo do qual está 98% da área da roupa (fração). É o
   * número para mostrar: não é dominado por poucos triângulos de costura.
   */
  highStretch: number;
  /** Parte da área da roupa (0 a 1) com esticamento acima de `nearLimit` × limite do tecido. */
  areaNearLimit: number;
  /** Menor e maior folga entre os vértices, em mm. */
  minClearance: number;
  maxClearance: number;
  /** Parte da área da roupa (0 a 1) amontoada no pé, que não entra na pressão. */
  onFoot: number;
};

/** Até onde acima do tornozelo o tecido conta como pousado no pé, em mm (o peito do pé). */
const FOOT_TOP = 40;
/** Boca, em voltas do tornozelo, abaixo da qual a barra veste a perna em vez de pousar no pé (a volta do calcanhar ao peito do pé). */
const FOOT_PASSES = 1.5;

/**
 * Os triângulos pousados no pé (1) e os que vestem o corpo (0). A barra
 * comprida se amontoa no peito do pé, e ali o tecido dobrado sobre o colisor
 * estica em triângulos soltos: é comprimento sobrando, não aperto. No resumo,
 * esses 2 ou 3% da área decidiam o número da calça inteira, e ele mudava com
 * milímetros da altura do corpo (Fase 13.12). O mapa continua mostrando a cor.
 * A boca justa (skinny, punho) não passa do pé: ali é aperto, e ela fica na conta.
 */
export function onFootTriangles(
  positions: ArrayLike<number>,
  triangles: Uint32Array,
  restArea: ArrayLike<number>,
  count: number,
  legs: { left: readonly LegSample[]; right: readonly LegSample[] },
): Uint8Array {
  const out = new Uint8Array(count);
  const zones = [legs.left.at(-1), legs.right.at(-1)].flatMap((a) => (a ? [{ a, list: [] as number[], area: 0, low: Infinity }] : []));
  if (zones.length === 0) return out;
  for (let k = 0; k < count; k++) {
    let x = 0;
    let y = 0;
    let z = 0;
    let low = Infinity;
    for (let c = 0; c < 3; c++) {
      const v = triangles[k * 3 + c]! * 3;
      x += positions[v]! / 3;
      y += positions[v + 1]! / 3;
      z += positions[v + 2]! / 3;
      low = Math.min(low, positions[v + 1]!);
    }
    const zone = zones.reduce((p, q) => (Math.hypot(x - q.a.x, z - q.a.z) < Math.hypot(x - p.a.x, z - p.a.z) ? q : p));
    if (y >= zone.a.y + FOOT_TOP) continue;
    zone.list.push(k);
    zone.area += restArea[k] ?? 0;
    zone.low = Math.min(zone.low, low);
  }
  for (const { a, list, area, low } of zones) {
    // Volta média do tecido ali, no molde: área ÷ altura que ele ocupa (amontoado, só aumenta).
    const girth = area / Math.max(1, a.y + FOOT_TOP - low);
    if (girth > FOOT_PASSES * 2 * Math.PI * a.r) for (const k of list) out[k] = 1;
  }
  return out;
}

/** Parte da área (a mais esticada) que fica acima de highStretch. */
const HIGH_AREA = 0.02;

/**
 * Resumo dos mapas para a leitura em texto. `restArea` é a área de cada
 * triângulo no molde; os marcados em `onFoot` (`onFootTriangles`) ficam fora da pressão.
 */
export function summarizeMaps(
  triangleStretch: Float64Array,
  restArea: Float64Array,
  clearance: Float64Array,
  fabricLimit: number,
  nearLimit = 0.8,
  onFoot?: Uint8Array,
): MapSummary {
  let maxStretch = 0;
  let total = 0;
  let tight = 0;
  let resting = 0;
  for (let k = 0; k < triangleStretch.length; k++) {
    if (onFoot?.[k]) {
      resting += restArea[k] ?? 0;
      continue;
    }
    const s = triangleStretch[k]!;
    const a = restArea[k] ?? 0;
    maxStretch = Math.max(maxStretch, s);
    total += a;
    if (s > fabricLimit * nearLimit) tight += a;
  }
  // Percentil por área: ordena do mais esticado e anda até cobrir 2% da área.
  const order = Array.from(triangleStretch.keys()).filter((k) => !onFoot?.[k]).sort((a, b) => triangleStretch[b]! - triangleStretch[a]!);
  let covered = 0;
  let highStretch = 0;
  for (const k of order) {
    covered += restArea[k] ?? 0;
    highStretch = triangleStretch[k]!;
    if (covered >= total * HIGH_AREA) break;
  }
  let minClearance = Infinity;
  let maxClearance = 0;
  for (const c of clearance) {
    minClearance = Math.min(minClearance, c);
    maxClearance = Math.max(maxClearance, c);
  }
  return {
    maxStretch,
    highStretch: Math.max(0, highStretch),
    areaNearLimit: total > 0 ? tight / total : 0,
    minClearance: Number.isFinite(minClearance) ? minClearance : 0,
    maxClearance,
    onFoot: total + resting > 0 ? resting / (total + resting) : 0,
  };
}
