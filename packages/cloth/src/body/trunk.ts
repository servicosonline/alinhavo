import type { Vec3 } from "../collider";

/**
 * O tronco que dobra (docs/09, "coluna"): bacia, cintura, peito, pescoço e
 * cabeça, cada um com o seu giro, e a bacia que desloca. O corpo em pé não
 * passa por aqui: sem `trunk` na pose (ou com tudo em zero), a pele e o colisor
 * são os do corpo reto, com as mesmas contas de sempre.
 *
 * O giro sai da bacia (o meio das articulações do quadril), não do chão: cada
 * parte gira em volta da emenda com a de baixo. A pele desenhada mistura as
 * partes pelos pesos de cada vértice; o colisor, pela média desses pesos em
 * cada altura (`TrunkRig.weights`), e assim os dois dobram juntos.
 *
 * O colisor não é refeito a cada pose: leva-se o ponto do tecido de volta ao
 * corpo reto (`toRest`) e pergunta-se à tabela de sempre.
 *
 * Graus e mm, no sistema em pé do corpo (Y para cima, frente em +Z, esquerda em +X).
 */

export type Mat3 = readonly [number, number, number, number, number, number, number, number, number];
export type Transform = { r: Mat3; t: Vec3 };

/** Giro de uma parte: vira para a esquerda (`yaw`), inclina para trás (`pitch`) e para o lado (`roll`, o lado esquerdo sobe). */
export type TrunkAngles = { yaw: number; pitch: number; roll: number };

/**
 * A coluna numa pose. Os giros são contra o corpo em pé, não contra a parte de
 * baixo: cabeça parada é zero, gire o quadril o que girar. `sway` é quanto a
 * bacia sai do lugar (x para a esquerda, y para cima, z para a frente), em % do
 * comprimento da perna, para servir a qualquer altura.
 */
export type TrunkPose = {
  pelvis: TrunkAngles;
  waist: TrunkAngles;
  chest: TrunkAngles;
  neck: TrunkAngles;
  head: TrunkAngles;
  sway: Vec3;
};

/** As partes na ordem de `SPINE_PARTS`. */
export const TRUNK_PARTS = ["pelvis", "waist", "chest", "neck", "head"] as const;

export const trunkIsStraight = (t: TrunkPose | undefined): boolean =>
  !t || (t.sway.x === 0 && t.sway.y === 0 && t.sway.z === 0 && TRUNK_PARTS.every((k) => t[k].yaw === 0 && t[k].pitch === 0 && t[k].roll === 0));

/** Inclina para trás (X), para o lado (Z) e vira (Y), nessa ordem. */
export function turnMatrix(a: TrunkAngles): Mat3 {
  const p = (-a.pitch * Math.PI) / 180; // para trás: a frente (+Z) sobe
  const q = (a.roll * Math.PI) / 180;
  const y = (a.yaw * Math.PI) / 180;
  const [cp, sp, cq, sq, cy, sy] = [Math.cos(p), Math.sin(p), Math.cos(q), Math.sin(q), Math.cos(y), Math.sin(y)];
  // Rx(p): y' = y cp − z sp, z' = y sp + z cp. Rz(q), Ry(y). M = Ry · Rz · Rx.
  const rx: Mat3 = [1, 0, 0, 0, cp, -sp, 0, sp, cp];
  const rz: Mat3 = [cq, -sq, 0, sq, cq, 0, 0, 0, 1];
  const ry: Mat3 = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  return mul3(ry, mul3(rz, rx));
}

export function mul3(a: Mat3, b: Mat3): Mat3 {
  const o: number[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!);
  return o as unknown as Mat3;
}

export const apply3 = (m: Mat3, v: Vec3): Vec3 => ({
  x: m[0] * v.x + m[1] * v.y + m[2] * v.z,
  y: m[3] * v.x + m[4] * v.y + m[5] * v.z,
  z: m[6] * v.x + m[7] * v.y + m[8] * v.z,
});

// ---------------------------------------------------------------------------
// O que só depende do corpo
// ---------------------------------------------------------------------------

/** Distância entre as linhas da tabela da coluna, em mm. */
const ROW = 8;
const PARTS = TRUNK_PARTS.length;

export type TrunkRig = {
  /** Altura da primeira linha (mm, corpo reto). */
  bottom: number;
  rows: number;
  /** Peso de cada parte em cada altura (linhas × 5): a média da pele do tronco ali. */
  weights: Float64Array;
  /** Onde cada parte gira: o meio dos quadris e as emendas da cintura, do peito, do pescoço e da cabeça. */
  pivots: readonly Vec3[];
  /** Comprimento da perna (quadril, joelho, tornozelo), em mm: a medida do `sway`. */
  leg: number;
};

/**
 * A tabela da coluna de um corpo. `parts`: o peso de cada parte por vértice
 * (soma 1); `share`: quanto o vértice é do tronco. Na média de uma altura pesa
 * mais quem está longe do eixo: é onde a roupa encosta (no ombro, a base do
 * pescoço não pode mandar no lugar da ponta).
 */
export function trunkRig(options: {
  positions: Float32Array;
  parts: Float32Array;
  share: (vertex: number) => number;
  bottom: number;
  top: number;
  hips: Vec3;
  neck: Vec3;
  head: Vec3;
  leg: number;
  centerZ: (y: number) => number;
}): TrunkRig {
  const { positions, parts, share, bottom, top } = options;
  const rows = Math.ceil((top - bottom) / ROW) + 1;
  const weights = new Float64Array(rows * PARTS);
  const sum = new Float64Array(rows);
  for (let v = 0; v < positions.length / 3; v++) {
    const s = share(v);
    if (s < 0.5) continue;
    const y = positions[v * 3 + 1]!;
    if (y < bottom - ROW || y > top + ROW) continue;
    const r2 = positions[v * 3]! ** 2 + (positions[v * 3 + 2]! - options.centerZ(y)) ** 2;
    const at = (y - bottom) / ROW;
    // Três linhas para cada lado, sumindo com a distância.
    for (let r = Math.max(0, Math.ceil(at - 3)); r <= Math.min(rows - 1, Math.floor(at + 3)); r++) {
      const w = s * r2 * (1 - Math.abs(r - at) / 3.5);
      sum[r] = sum[r]! + w;
      for (let k = 0; k < PARTS; k++) weights[r * PARTS + k] = weights[r * PARTS + k]! + w * parts[v * PARTS + k]!;
    }
  }
  for (let r = 0; r < rows; r++) {
    const from = sum[r]! > 0 ? r : r - 1;
    for (let k = 0; k < PARTS; k++) weights[r * PARTS + k] = sum[r]! > 0 ? weights[r * PARTS + k]! / sum[r]! : from >= 0 ? weights[from * PARTS + k]! : k === 0 ? 1 : 0;
  }
  // Alisa: a direção para fora do colisor sai da inclinação desta tabela.
  for (let pass = 0; pass < 6; pass++) {
    const prev = weights.slice();
    for (let r = 1; r < rows - 1; r++)
      for (let k = 0; k < PARTS; k++) weights[r * PARTS + k] = (prev[(r - 1) * PARTS + k]! + 2 * prev[r * PARTS + k]! + prev[(r + 1) * PARTS + k]!) / 4;
  }
  /** Altura em que as partes de cima de `k` passam a pesar mais que a metade. */
  const joint = (k: number): Vec3 => {
    let y = top;
    for (let r = 0; r < rows; r++) {
      let above = 0;
      for (let j = k; j < PARTS; j++) above += weights[r * PARTS + j]!;
      if (above < 0.5) continue;
      y = bottom + r * ROW;
      break;
    }
    return { x: 0, y, z: options.centerZ(y) };
  };
  return { bottom, rows, weights, pivots: [options.hips, joint(1), joint(2), options.neck, options.head], leg: options.leg };
}

// ---------------------------------------------------------------------------
// O corpo numa pose
// ---------------------------------------------------------------------------

/**
 * O tronco dobrado numa pose. As duas contas usam o corpo antes da descida
 * (`shift`): `toRest` leva um ponto da pose ao corpo reto e `toPosed`, de volta.
 */
export type TrunkBend = {
  /** Onde cada parte foi parar, na ordem de `TRUNK_PARTS`. */
  parts: readonly Transform[];
  /** Giro da direção em que a bacia olha: as direções dos membros foram medidas nela. */
  heading: Mat3;
  /**
   * Ponto da pose → corpo reto. `out`: x, y, z no corpo reto e, em 3 a 5, quanto
   * o ponto correspondente anda por mm de altura além do reto (ver `slope`).
   */
  toRest(x: number, y: number, z: number, out: Float64Array): void;
  /**
   * Quanto o ponto da pose está abaixo da primeira linha da tabela, em mm do corpo reto (negativo = acima). Daí para
   * baixo a dobra é a dessa linha, então é uma conta só: é por ela que a perna da calça dispensa o resto.
   */
  below(x: number, y: number, z: number): number;
  /** Ponto do corpo reto → pose. */
  toPosed(p: Vec3): Vec3;
  /** Gradiente no corpo reto (`g`, com o `out` de `toRest`) → gradiente na pose, no próprio `g`. */
  slope(at: Float64Array, g: Float64Array): void;
  /** O máximo que `slope` pode aumentar um gradiente naquele ponto. */
  squeeze(at: Float64Array): number;
};

/** Menor esticamento em altura que a conta aceita (o lado de dentro de uma dobra forte). */
const LEAST_STRETCH = 0.3;

export function bendTrunk(rig: TrunkRig, pose: TrunkPose): TrunkBend {
  const { rows, bottom, weights, pivots } = rig;
  const parts: Transform[] = [];
  TRUNK_PARTS.forEach((name, k) => {
    const r = turnMatrix(pose[name]);
    const pivot = pivots[k]!;
    // A bacia sai do lugar pelo `sway`; as outras vão com a emenda da parte de baixo.
    const unit = rig.leg / 100;
    const at = k === 0 ? { x: pivot.x + pose.sway.x * unit, y: pivot.y + pose.sway.y * unit, z: pivot.z + pose.sway.z * unit } : place(parts[k - 1]!, pivot);
    const turned = apply3(r, pivot);
    parts.push({ r, t: { x: at.x - turned.x, y: at.y - turned.y, z: at.z - turned.z } });
  });

  // Por linha, a mistura das partes (3 × 4) e a inversa dela.
  const go = new Float64Array(rows * 12);
  const back = new Float64Array(rows * 12);
  for (let r = 0; r < rows; r++) {
    const o = r * 12;
    for (let k = 0; k < PARTS; k++) {
      const w = weights[r * PARTS + k]!;
      if (w === 0) continue;
      const { r: m, t } = parts[k]!;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) go[o + i * 4 + j] = go[o + i * 4 + j]! + w * m[i * 3 + j]!;
      go[o + 3] = go[o + 3]! + w * t.x;
      go[o + 7] = go[o + 7]! + w * t.y;
      go[o + 11] = go[o + 11]! + w * t.z;
    }
    const [a, b, c, tx, d, e, f, ty, g, h, i, tz] = go.subarray(o, o + 12) as unknown as number[];
    const A = e! * i! - f! * h!;
    const B = f! * g! - d! * i!;
    const C = d! * h! - e! * g!;
    const q = 1 / (a! * A + b! * B + c! * C);
    const inv = [A * q, (c! * h! - b! * i!) * q, (b! * f! - c! * e!) * q, B * q, (a! * i! - c! * g!) * q, (c! * d! - a! * f!) * q, C * q, (b! * g! - a! * h!) * q, (a! * e! - b! * d!) * q];
    for (let n = 0; n < 3; n++) {
      back[o + n * 4] = inv[n * 3]!;
      back[o + n * 4 + 1] = inv[n * 3 + 1]!;
      back[o + n * 4 + 2] = inv[n * 3 + 2]!;
      back[o + n * 4 + 3] = -(inv[n * 3]! * tx! + inv[n * 3 + 1]! * ty! + inv[n * 3 + 2]! * tz!);
    }
  }
  const last = rows - 1;
  // Um teto para a norma das inversas: √(‖·‖₁ ‖·‖∞).
  let norm = 1;
  for (let r = 0; r < rows; r++) {
    const m = back.subarray(r * 12, r * 12 + 12);
    let line = 0;
    let column = 0;
    for (let n = 0; n < 3; n++) {
      line = Math.max(line, Math.abs(m[n * 4]!) + Math.abs(m[n * 4 + 1]!) + Math.abs(m[n * 4 + 2]!));
      column = Math.max(column, Math.abs(m[n]!) + Math.abs(m[n + 4]!) + Math.abs(m[n + 8]!));
    }
    norm = Math.max(norm, Math.sqrt(line * column));
  }

  return {
    parts,
    heading: turnMatrix({ yaw: pose.pelvis.yaw, pitch: 0, roll: 0 }),
    below: (x, y, z) => bottom - (back[4]! * x + back[5]! * y + back[6]! * z + back[7]!),
    toRest(px, py, pz, out) {
      // A altura no corpo reto é a que devolve ela mesma: passos de Newton a partir da altura na pose, até 0,05 mm
      // (na caminhada, um basta).
      let y = py - go[7]!;
      for (let pass = 0; pass < 3; pass++) {
        const f = (y - bottom) / ROW;
        const r = f <= 0 ? 0 : f >= last ? last - 1 : Math.floor(f);
        const t = f <= 0 ? 0 : f >= last ? 1 : f - r;
        const o = r * 12 + 4;
        const lo = back[o]! * px + back[o + 1]! * py + back[o + 2]! * pz + back[o + 3]!;
        const hi = back[o + 12]! * px + back[o + 13]! * py + back[o + 14]! * pz + back[o + 15]!;
        const rise = f <= 0 || f >= last ? 0 : (lo - hi) / ROW;
        const grow = 1 + rise;
        const step = (lo + (hi - lo) * t - y) / (grow > LEAST_STRETCH ? grow : LEAST_STRETCH);
        y += step;
        if (step < 0.05 && step > -0.05) break;
      }
      const f = (y - bottom) / ROW;
      const r = f <= 0 ? 0 : f >= last ? last - 1 : Math.floor(f);
      const t = f <= 0 ? 0 : f >= last ? 1 : f - r;
      const inside = f > 0 && f < last;
      for (let n = 0; n < 3; n++) {
        const o = r * 12 + n * 4;
        const lo = back[o]! * px + back[o + 1]! * py + back[o + 2]! * pz + back[o + 3]!;
        const hi = back[o + 12]! * px + back[o + 13]! * py + back[o + 14]! * pz + back[o + 15]!;
        out[n] = lo + (hi - lo) * t;
        out[n + 3] = inside ? (lo - hi) / ROW : 0;
      }
    },
    toPosed(p) {
      const f = Math.min(last, Math.max(0, (p.y - bottom) / ROW));
      const r = Math.min(last - 1, Math.floor(f));
      const t = f - r;
      const o = r * 12;
      const line = (n: number) => {
        const lo = go[o + n]! * p.x + go[o + n + 1]! * p.y + go[o + n + 2]! * p.z + go[o + n + 3]!;
        const hi = go[o + n + 12]! * p.x + go[o + n + 13]! * p.y + go[o + n + 14]! * p.z + go[o + n + 15]!;
        return lo + (hi - lo) * t;
      };
      return { x: line(0), y: line(4), z: line(8) };
    },
    slope(at, g) {
      const grow = 1 + at[4]!;
      const gx = g[0]!;
      const gz = g[2]!;
      const gy = g[1]! - (at[3]! * gx + at[4]! * g[1]! + at[5]! * gz) / (grow > LEAST_STRETCH ? grow : LEAST_STRETCH);
      // Pela transposta da inversa, na linha mais perto (o giro muda devagar com a altura).
      const o = Math.min(last, Math.max(0, Math.round((at[1]! - bottom) / ROW))) * 12;
      g[0] = back[o]! * gx + back[o + 4]! * gy + back[o + 8]! * gz;
      g[1] = back[o + 1]! * gx + back[o + 5]! * gy + back[o + 9]! * gz;
      g[2] = back[o + 2]! * gx + back[o + 6]! * gy + back[o + 10]! * gz;
    },
    squeeze(at) {
      const grow = 1 + at[4]!;
      return norm * (1 + Math.sqrt(at[3]! * at[3]! + at[4]! * at[4]! + at[5]! * at[5]!) / (grow > LEAST_STRETCH ? grow : LEAST_STRETCH));
    },
  };
}

/** Um ponto do corpo reto levado por uma parte rígida. */
export function place(part: Transform, p: Vec3): Vec3 {
  const v = apply3(part.r, p);
  return { x: v.x + part.t.x, y: v.y + part.t.y, z: v.z + part.t.z };
}
