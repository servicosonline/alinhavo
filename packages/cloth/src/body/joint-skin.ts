import type { Vec3 } from "../collider";
import { apply3, type Mat3, type Transform } from "./trunk";

/**
 * A pele das dobras depois da pose, só no desenho. A pele linear (cada ponto
 * na média dos ossos vizinhos) encurta onde o membro dobra: o joelho e a
 * nádega murcham, e na axila, na virilha e atrás do joelho os dois lados da
 * dobra se atravessam. Aqui, em cada dobra:
 *
 * 1. o ponto gira em volta da junta em vez de cortar caminho (mistura por
 *    quatérnios duplos, Kavan e outros, 2007), então não perde volume;
 * 2. o lado de cima e o de baixo param no plano do meio da dobra: a carne
 *    encosta, não atravessa.
 *
 * Entra aos poucos, pelo quanto cada junta dobrou contra o corpo em pé: em pé
 * não muda nada, nem um número. A simulação e as medidas nunca a veem.
 */

/** Uma dobra: os dois ossos, a junta e o rumo do osso de baixo, no corpo em repouso. */
export type Fold = { from: number; to: number; pivot: Vec3; along: Vec3; reach: number; side?: 1 | -1 };

export type JointSkin = {
  folds: readonly Fold[];
  /** Pontos em que os ossos da dobra se misturam, e de qual dobra cada um é mais. */
  mixed: Uint32Array;
  owner: Uint8Array;
  /** Por dobra: os pontos perto dela, o lado do plano (em repouso) e a força (1 na junta, 0 longe). */
  near: readonly { vertices: Uint32Array; above: Uint8Array; force: Float32Array }[];
};

/** Menor mistura (produto dos pesos dos dois ossos) que conta como dobra. */
const LEAST_MIX = 0.002;
/** A força do plano cai de inteira a nada entre estas frações do alcance da dobra. */
const FULL_REACH = 0.6;
/** Largura (mm), para cada lado do meio do corpo, em que a força passa de uma virilha para a outra (as duas somam 1). */
const MIDDLE = 30;

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** `weight`: quanto o vértice é de um osso. */
export function jointSkin(rest: Float32Array, folds: readonly Fold[], weight: (vertex: number, bone: number) => number): JointSkin {
  const mixed: number[] = [];
  const owner: number[] = [];
  const near = folds.map(() => ({ vertices: [] as number[], above: [] as number[], force: [] as number[] }));
  for (let v = 0; v < rest.length / 3; v++) {
    let best = -1;
    let most = LEAST_MIX;
    folds.forEach((f, j) => {
      const [a, b] = [weight(v, f.from), weight(v, f.to)];
      if (a * b > most) [best, most] = [j, a * b];
      if (a + b < 0.5) return;
      const d = { x: rest[v * 3]! - f.pivot.x, y: rest[v * 3 + 1]! - f.pivot.y, z: rest[v * 3 + 2]! - f.pivot.z };
      let force = 1 - smooth((Math.hypot(d.x, d.y, d.z) / f.reach - FULL_REACH) / (1 - FULL_REACH));
      if (f.side) force *= smooth((1 + (rest[v * 3]! * f.side) / MIDDLE) / 2);
      if (force <= 0) return;
      // Só quem está do lado do seu próprio osso: a pele da bacia entre as pernas fica abaixo da junta, e o plano a puxava em pontas.
      const above = d.x * f.along.x + d.y * f.along.y + d.z * f.along.z < 0;
      force *= smooth(((above ? a : b) / (a + b) - 0.5) * 2);
      if (force <= 0) return;
      near[j]!.vertices.push(v);
      near[j]!.above.push(above ? 1 : 0);
      near[j]!.force.push(force);
    });
    if (best < 0) continue;
    mixed.push(v);
    owner.push(best);
  }
  return {
    folds,
    mixed: Uint32Array.from(mixed),
    owner: Uint8Array.from(owner),
    near: near.map((n) => ({ vertices: Uint32Array.from(n.vertices), above: Uint8Array.from(n.above), force: Float32Array.from(n.force) })),
  };
}

/** Giro e deslocamento como quatérnio duplo: w, x, y, z do giro e os quatro da parte dual. */
export function dualQuaternion({ r, t }: Transform): Float64Array {
  const [a, b, c, d, e, f, g, h, i] = r;
  const trace = a + e + i;
  let q: [number, number, number, number];
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1);
    q = [s / 4, (h - f) / s, (c - g) / s, (d - b) / s];
  } else if (a > e && a > i) {
    const s = 2 * Math.sqrt(1 + a - e - i);
    q = [(h - f) / s, s / 4, (b + d) / s, (c + g) / s];
  } else if (e > i) {
    const s = 2 * Math.sqrt(1 + e - a - i);
    q = [(c - g) / s, (b + d) / s, s / 4, (f + h) / s];
  } else {
    const s = 2 * Math.sqrt(1 + i - a - e);
    q = [(d - b) / s, (c + g) / s, (f + h) / s, s / 4];
  }
  const [w, x, y, z] = q;
  return Float64Array.of(w, x, y, z, -(t.x * x + t.y * y + t.z * z) / 2, (t.x * w + t.y * z - t.z * y) / 2, (-t.x * z + t.y * w + t.z * x) / 2, (t.x * y - t.y * x + t.z * w) / 2);
}

/** Leva um ponto pela mistura `q` (soma dos quatérnios duplos com os pesos), já normalizada aqui. */
export function byDualQuaternion(q: Float64Array, p: Vec3): Vec3 {
  const n = 1 / Math.sqrt(q[0]! ** 2 + q[1]! ** 2 + q[2]! ** 2 + q[3]! ** 2);
  const [w, x, y, z, dw, dx, dy, dz] = [q[0]! * n, q[1]! * n, q[2]! * n, q[3]! * n, q[4]! * n, q[5]! * n, q[6]! * n, q[7]! * n];
  const cx = y * p.z - z * p.y + w * p.x;
  const cy = z * p.x - x * p.z + w * p.y;
  const cz = x * p.y - y * p.x + w * p.z;
  return {
    x: p.x + 2 * (y * cz - z * cy) + 2 * (w * dx - x * dw + y * dz - z * dy),
    y: p.y + 2 * (z * cx - x * cz) + 2 * (w * dy - y * dw + z * dx - x * dz),
    z: p.z + 2 * (x * cy - y * cx) + 2 * (w * dz - z * dw + x * dy - y * dx),
  };
}

/** Folga (mm) entre cada lado e o plano da dobra. */
const FOLD_GAP = 1;

/**
 * Corrige `positions` no lugar. `bent`: quanto cada dobra dobrou, de 0 (em pé: nada muda) a 1. `bones`: onde está cada
 * osso. `blend`: a soma dos quatérnios duplos de um vértice, em `out`. `shift`: quanto o corpo desceu.
 */
export function fixJoints(skin: JointSkin, rest: Float32Array, positions: Float32Array, bent: readonly number[], bones: (fold: Fold) => { from: Transform; to: Transform }, blend: (vertex: number, out: Float64Array) => void, shift: number): void {
  if (bent.every((b) => b === 0)) return;
  const q = new Float64Array(8);
  skin.mixed.forEach((v, i) => {
    const amount = bent[skin.owner[i]!]!;
    if (amount === 0) return;
    blend(v, q);
    const p = byDualQuaternion(q, { x: rest[v * 3]!, y: rest[v * 3 + 1]!, z: rest[v * 3 + 2]! });
    positions[v * 3] = positions[v * 3]! + amount * (p.x - positions[v * 3]!);
    positions[v * 3 + 1] = positions[v * 3 + 1]! + amount * (p.y - shift - positions[v * 3 + 1]!);
    positions[v * 3 + 2] = positions[v * 3 + 2]! + amount * (p.z - positions[v * 3 + 2]!);
  });
  skin.folds.forEach((f, j) => {
    if (bent[j] === 0) return;
    const { from, to } = bones(f);
    const at = apply3(to.r, f.pivot);
    const pivot = { x: at.x + to.t.x, y: at.y + to.t.y - shift, z: at.z + to.t.z };
    // O plano do meio: a mesma distância do rumo do osso de cima (para longe da junta) e do de baixo.
    const up = apply3(from.r, f.along);
    const down = apply3(to.r, f.along);
    const n = { x: down.x + up.x, y: down.y + up.y, z: down.z + up.z };
    const length = Math.hypot(n.x, n.y, n.z);
    if (length < 0.2) return; // dobrado sobre si mesmo: o plano não tem lado
    n.x /= length;
    n.y /= length;
    n.z /= length;
    const { vertices, above, force } = skin.near[j]!;
    vertices.forEach((v, i) => {
      const o = v * 3;
      const s = (positions[o]! - pivot.x) * n.x + (positions[o + 1]! - pivot.y) * n.y + (positions[o + 2]! - pivot.z) * n.z;
      const over = above[i] ? s + FOLD_GAP : FOLD_GAP - s;
      if (over <= 0) return;
      const back = (above[i] ? -over : over) * force[i]! * bent[j]!;
      positions[o] = positions[o]! + n.x * back;
      positions[o + 1] = positions[o + 1]! + n.y * back;
      positions[o + 2] = positions[o + 2]! + n.z * back;
    });
  });
}

/**
 * Quem a correção deixou mais para fora do corpo que a pele linear volta até onde ela estava: o tecido se apoia no
 * colisor, e a pele que cresce além dele aparece por cima da roupa. `out`: distância até o colisor; `free` (mm): até
 * onde fora dele ninguém é mexido.
 */
export function keepInside(linear: Float32Array, fixed: Float32Array, out: (x: number, y: number, z: number) => number, free: number): void {
  for (let o = 0; o < fixed.length; o += 3) {
    if (fixed[o] === linear[o] && fixed[o + 1] === linear[o + 1] && fixed[o + 2] === linear[o + 2]) continue;
    const now = out(fixed[o]!, fixed[o + 1]!, fixed[o + 2]!);
    if (now <= free) continue;
    const before = out(linear[o]!, linear[o + 1]!, linear[o + 2]!);
    if (now <= before) continue;
    const back = (now - Math.max(before, free)) / (now - before);
    for (let k = 0; k < 3; k++) fixed[o + k] = fixed[o + k]! + back * (linear[o + k]! - fixed[o + k]!);
  }
}

/** Dobra (graus, contra em pé) em que a correção começa e em que está inteira. */
const BEND_FROM = 6;
const BEND_FULL = 35;

/** Quanto a junta dobrou contra em pé: os giros dos dois ossos, agora e em pé. */
export function bendAmount(now: { from: Mat3; to: Mat3 }, standing: { from: Mat3; to: Mat3 }): number {
  // Giro do osso de baixo visto do de cima: Rₐᵀ · R_b. O ângulo entre os dois sai do traço de Aᵀ · B.
  const rel = ({ from, to }: { from: Mat3; to: Mat3 }) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => from[i]! * to[j]! + from[i + 3]! * to[j + 3]! + from[i + 6]! * to[j + 6]!));
  const b = rel(standing);
  const trace = rel(now).reduce((sum, v, i) => sum + v * b[i]!, 0);
  const deg = (Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2))) * 180) / Math.PI;
  return smooth((deg - BEND_FROM) / (BEND_FULL - BEND_FROM));
}
