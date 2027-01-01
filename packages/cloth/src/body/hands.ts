import type { Vec3 } from "../collider";
import { apply3, mul3, type Mat3 } from "./trunk";

/**
 * Mãos relaxadas, só no desenho. Em repouso a mão do MakeHuman é espalmada,
 * com os dedos abertos: ao lado do corpo parecia um boneco. Aqui os dedos se
 * fecham um pouco, mais no mínimo que no indicador, e se juntam. A mão inteira
 * segue o antebraço, então a forma é uma só em toda pose (feita uma vez por
 * corpo). O colisor e a simulação não veem os dedos.
 */

/** Falanges de cada dedo (do polegar ao mínimo) e quanto cada vértice da mão segue cada uma. */
export type FingerWeights = {
  /** Vértices com algum dedo. */
  vertices: Uint16Array;
  /** Por vértice, até três falanges (`dedo × 3 + falange`, de 0; 255 = nenhuma) e o peso de cada, do total dele. */
  bones: Uint8Array;
  weights: Float32Array;
};

export const FINGERS = 5;
export const PHALANGES = 3;
export const NO_FINGER = 255;

/** Quanto cada falange fecha (graus), do polegar ao mínimo: a mão solta ao lado do corpo. Valores de olho. */
const CURL: readonly (readonly [number, number, number])[] = [
  [4, 6, 8],
  [8, 13, 7],
  [11, 16, 9],
  [14, 19, 10],
  [17, 21, 11],
];
/** Quanto do ângulo entre cada dedo e o do meio some. */
const GATHER = 0.7;
/** O polegar vai para perto do indicador, em graus. */
const THUMB_IN = 16;

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

/** Giro de `deg` graus em volta de um eixo unitário. */
function around(axis: Vec3, deg: number): Mat3 {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  const { x, y, z } = axis;
  const k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}

/**
 * Relaxa as mãos em `positions` (o corpo em repouso), no lugar. `wrist`: o punho de cada lado; `palm`: o rumo para que a
 * palma olha em repouso (o MakeHuman, de braços abertos, as tem para baixo).
 */
export function relaxHands(positions: Float32Array, fingers: FingerWeights, wrists: readonly [Vec3, Vec3], palm: Vec3 = { x: 0, y: -1, z: 0 }): void {
  const { vertices, bones, weights } = fingers;
  ([1, -1] as const).forEach((side, k) => {
    const wrist = wrists[k]!;
    const mine: number[] = [];
    vertices.forEach((v, i) => {
      if (positions[v * 3]! * side > 0) mine.push(i);
    });
    const at = (i: number): Vec3 => ({ x: positions[vertices[i]! * 3]!, y: positions[vertices[i]! * 3 + 1]!, z: positions[vertices[i]! * 3 + 2]! });
    /** O meio dos pontos, cada um com o seu peso. */
    const middle = (weight: (i: number) => number): Vec3 | null => {
      const sum = { x: 0, y: 0, z: 0 };
      let total = 0;
      for (const i of mine) {
        const w = weight(i);
        if (w <= 0) continue;
        const p = at(i);
        sum.x += w * p.x;
        sum.y += w * p.y;
        sum.z += w * p.z;
        total += w;
      }
      return total > 0 ? { x: sum.x / total, y: sum.y / total, z: sum.z / total } : null;
    };
    const of = (i: number, bone: number) => {
      let w = 0;
      for (let j = 0; j < 3; j++) if (bones[i * 3 + j] === bone) w += weights[i * 3 + j]!;
      return w;
    };
    const hand = (i: number) => 1 - weights[i * 3]! - weights[i * 3 + 1]! - weights[i * 3 + 2]!;
    // As juntas: onde uma falange se mistura com a de antes (a primeira, com a palma). A ponta: o meio da última.
    const chains = Array.from({ length: FINGERS }, (_, f) => {
      const b = f * PHALANGES;
      return [middle((i) => of(i, b) * hand(i)), middle((i) => of(i, b) * of(i, b + 1)), middle((i) => of(i, b + 1) * of(i, b + 2)), middle((i) => of(i, b + 2))];
    });
    if (chains.some((c) => c.some((p) => !p))) return;
    const joints = chains as Vec3[][];
    const knuckles = sub(joints[1]![0]!, joints[4]![0]!); // do mínimo ao indicador
    const forward = unit(sub(joints[2]![0]!, wrist));
    // A normal da palma: do plano das juntas, do lado de `palm`.
    let inward = unit(cross(forward, knuckles));
    if (dot(inward, palm) < 0) inward = { x: -inward.x, y: -inward.y, z: -inward.z };
    const flat = (d: Vec3) => unit(sub(d, { x: inward.x * dot(d, inward), y: inward.y * dot(d, inward), z: inward.z * dot(d, inward) }));
    const middleRay = flat(sub(joints[2]![3]!, joints[2]![0]!));

    const moves: { r: Mat3; t: Vec3 }[] = [];
    joints.forEach((chain, f) => {
      const ray = sub(chain[3]!, chain[0]!);
      const apart = Math.atan2(dot(cross(flat(ray), middleRay), inward), dot(flat(ray), middleRay)) * (180 / Math.PI);
      const gather = f === 0 ? Math.sign(apart) * THUMB_IN : apart * GATHER;
      let r: Mat3 = around(inward, gather);
      let base = chain[0]!;
      let t = sub(base, apply3(r, base));
      for (let p = 0; p < PHALANGES; p++) {
        base = chain[p]!;
        const placed = add(apply3(r, base), t);
        // Fecha para a palma: em volta de rumo do dedo × palma.
        const axis = unit(cross(apply3(r, unit(ray)), inward));
        r = mul3(around(axis, CURL[f]![p]!), r);
        t = sub(placed, apply3(r, base));
        moves.push({ r, t });
      }
    });
    for (const i of mine) {
      const p = at(i);
      const out = { x: p.x, y: p.y, z: p.z };
      for (let j = 0; j < 3; j++) {
        const bone = bones[i * 3 + j]!;
        const w = weights[i * 3 + j]!;
        if (bone === NO_FINGER || w === 0) continue;
        const m = moves[bone]!;
        const q = add(apply3(m.r, p), m.t);
        out.x += w * (q.x - p.x);
        out.y += w * (q.y - p.y);
        out.z += w * (q.z - p.z);
      }
      positions[vertices[i]! * 3] = out.x;
      positions[vertices[i]! * 3 + 1] = out.y;
      positions[vertices[i]! * 3 + 2] = out.z;
    }
  });
}

