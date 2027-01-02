import type { Vec3 } from "./collider";
import { hypot3 } from "./hypot";

/**
 * O ar no tecido, só durante os movimentos (`createMotionRun`). Cada triângulo
 * é uma placa fina: o ar empurra na direção da normal dela, com a pressão
 * ½ · densidade do ar · C · v², em que v é a velocidade do tecido em relação ao
 * ar naquela direção. Dividida pela gramatura, a mesma pressão mexe mais no
 * tecido leve. De raspão o ar não segura nada aqui (é pouco, e o `damping` da
 * simulação já freia em toda direção).
 *
 * `AIR_DRAG` e `AIR_LEE` são ESTIMATIVAS, de olho, a calibrar com um vídeo de
 * saia andando; só a densidade do ar é medida.
 */

/** Densidade do ar a 20 °C ao nível do mar, em g/mm³ (1,2 kg/m³). */
export const AIR_DENSITY = 1.2e-6;
/** Coeficiente C da placa de frente para o ar. ESTIMATIVA: uma placa rígida fica perto de 1,2, e o tecido deixa passar um pouco. */
export const AIR_DRAG = 1;
/**
 * Quanto do ar de frente chega ao tecido do lado de trás do corpo, que fica na
 * esteira dele. ESTIMATIVA. Com o ar inteiro atrás, as costas da roupa
 * sairiam da pele como se não houvesse corpo na frente.
 */
export const AIR_LEE = 0.35;

/** O ar num instante: a velocidade dele, em mm/s. Zero = ar parado, que só resiste ao tecido. */
export type Air = (time: number) => Vec3;

export type AirInput = {
  /** Três índices por triângulo. */
  triangles: ArrayLike<number>;
  /** Massa de cada triângulo (g) e a gramatura dele (g/mm²). */
  triangleMass: ArrayLike<number>;
  triangleDensity: ArrayLike<number>;
  /** O lado de fora de cada triângulo (`outwardSigns`). */
  signs: ArrayLike<number>;
};

/**
 * Muda a velocidade `v` de cada vértice pelo ar de um subpasso de `h` s.
 *
 * Estável com qualquer `h`: cada triângulo perde a fração s ÷ (1 + s) da
 * velocidade normal em relação ao ar (s = h · pressão ÷ gramatura ÷ v), que
 * nunca chega a 1, então ela não inverte. Os triângulos somam pela massa que
 * põem em cada vértice, todos a partir das velocidades do começo do subpasso:
 * a energia do tecido em relação a um ar uniforme nunca cresce, e os dois
 * lados da roupa recebem a mesma conta. Vértice preso (`invMass` 0) não se mexe.
 */
export function createAirSolver({ triangles, triangleMass, triangleDensity, signs }: AirInput) {
  const count = triangleMass.length;
  let push = new Float64Array(0);

  return (x: Float64Array, v: Float64Array, invMass: Float64Array, air: Vec3, h: number) => {
    if (push.length !== v.length) push = new Float64Array(v.length);
    else push.fill(0);
    const wind = hypot3(air.x, air.y, air.z);
    for (let t = 0; t < count; t++) {
      const a = triangles[t * 3]! * 3;
      const b = triangles[t * 3 + 1]! * 3;
      const c = triangles[t * 3 + 2]! * 3;
      const ux = x[b]! - x[a]!;
      const uy = x[b + 1]! - x[a + 1]!;
      const uz = x[b + 2]! - x[a + 2]!;
      const wx = x[c]! - x[a]!;
      const wy = x[c + 1]! - x[a + 1]!;
      const wz = x[c + 2]! - x[a + 2]!;
      let nx = uy * wz - uz * wy;
      let ny = uz * wx - ux * wz;
      let nz = ux * wy - uy * wx;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (len < 1e-9) continue;
      const out = signs[t]! / len;
      nx *= out;
      ny *= out;
      nz *= out;
      let blow = air.x * nx + air.y * ny + air.z * nz;
      // De frente para o ar, ele chega inteiro; virado para trás, só AIR_LEE. De lado, no meio (e ali `blow` é zero).
      if (wind > 0) blow *= (1 + AIR_LEE - ((1 - AIR_LEE) * blow) / wind) / 2;
      const speed = ((v[a]! + v[b]! + v[c]!) * nx + (v[a + 1]! + v[b + 1]! + v[c + 1]!) * ny + (v[a + 2]! + v[b + 2]! + v[c + 2]!) * nz) / 3 - blow;
      const s = (h * 0.5 * AIR_DENSITY * AIR_DRAG * Math.abs(speed)) / triangleDensity[t]!;
      const j = ((-s / (1 + s)) * speed * triangleMass[t]!) / 3;
      const jx = j * nx;
      const jy = j * ny;
      const jz = j * nz;
      push[a] = push[a]! + jx;
      push[a + 1] = push[a + 1]! + jy;
      push[a + 2] = push[a + 2]! + jz;
      push[b] = push[b]! + jx;
      push[b + 1] = push[b + 1]! + jy;
      push[b + 2] = push[b + 2]! + jz;
      push[c] = push[c]! + jx;
      push[c + 1] = push[c + 1]! + jy;
      push[c + 2] = push[c + 2]! + jz;
    }
    for (let i = 0; i < invMass.length; i++) {
      const w = invMass[i]!;
      if (w === 0) continue;
      v[i * 3] = v[i * 3]! + push[i * 3]! * w;
      v[i * 3 + 1] = v[i * 3 + 1]! + push[i * 3 + 1]! * w;
      v[i * 3 + 2] = v[i * 3 + 2]! + push[i * 3 + 2]! * w;
    }
  };
}
