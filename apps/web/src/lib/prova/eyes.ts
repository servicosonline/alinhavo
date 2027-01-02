/**
 * Os olhos do corpo realista, só no desenho. A malha do corpo tem o bolso do olho pronto, mas vazio. Aqui
 * cada olho é meia esfera que entra nele: 24 pontos do bolso, que andam só com a cabeça, dizem onde ela está,
 * de que tamanho e para onde olha. Assim o olho segue a cabeça em qualquer corpo, pose e momento do movimento,
 * também quando ela olha em volta (`look-around.ts`), sem o Worker mandar nada a mais.
 */

/** Vértices de desenho do corpo realista (`makehuman-data.ts`); os índices abaixo são desta malha. */
export const REALISTIC_VERTICES = 13380;

/** Raio do olho no corpo de origem, em mm. A pálpebra passa 0,7 mm por fora dele. */
const RADIUS = 14.95;

/** Os pontos do bolso: o vértice no olho esquerdo do corpo, o espelho dele no direito e o lugar a partir do centro do olho esquerdo (mm). */
const POCKET: readonly (readonly [left: number, right: number, x: number, y: number, z: number])[] = [
  [7747, 1055, 4.1, 4.8, 14.4],
  [8005, 1313, -12.8, -4.7, -8.3],
  [7983, 1291, 5, 12.3, -8.9],
  [7864, 1172, 5.3, -14.7, 3.1],
  [7870, 1178, -10.2, 11, 4.3],
  [11721, 5106, -9.5, -6.9, 10.2],
  [7859, 1167, 15.9, -0.5, 0],
  [7851, 1159, 4.1, 14.6, 4.1],
  [7984, 1292, -10.7, 8.2, -8.4],
  [7911, 1219, -5.9, -14.7, -2],
  [7810, 1118, 11.2, -6.2, 9.2],
  [7873, 1181, -15.4, -0.9, 2.8],
  [7766, 1074, -7.2, 2.6, 13.9],
  [7881, 1189, 12.8, 9.4, -0.7],
  [7803, 1111, 12.2, 5.3, 8.4],
  [7813, 1121, -0.6, -9.6, 12.3],
  [7948, 1256, -5.9, 14.2, -3.6],
  [7894, 1202, -12.8, -9.4, 0.4],
  [7862, 1170, 12.8, -9.4, 1.4],
  [7928, 1236, -14.7, 5.4, -1.3],
  [7840, 1148, -5.5, -12.4, 7.9],
  [7905, 1213, 7.1, 14, -1.8],
  [11733, 5118, -10.5, -10.5, -5.9],
  [7843, 1151, -5.3, 11.6, 8.8],
];

const RINGS = 12;
const SIDES = 28;
/** A meia esfera passa um pouco do meio (graus): a borda fica escondida dentro da pálpebra. */
const REACH = 95;

/** Vértices dos dois olhos, depois dos do corpo. */
export const EYE_VERTICES = 2 * (1 + RINGS * SIDES);

/** Direções da meia esfera (olhando para +Z), uma vez para os dois olhos. */
const DIRECTIONS = (() => {
  const out = [0, 0, 1];
  for (let ring = 1; ring <= RINGS; ring++) {
    const a = (((REACH * ring) / RINGS) * Math.PI) / 180;
    for (let k = 0; k < SIDES; k++) {
      const b = (2 * Math.PI * k) / SIDES;
      out.push(Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a));
    }
  }
  return Float32Array.from(out);
})();

/** Os triângulos dos dois olhos, virados para fora; `first` é o primeiro vértice deles na malha. */
export function eyeTriangles(first: number): number[] {
  const out: number[] = [];
  for (const base of [first, first + EYE_VERTICES / 2]) {
    const at = (ring: number, k: number) => base + 1 + (ring - 1) * SIDES + (k % SIDES);
    for (let k = 0; k < SIDES; k++) {
      out.push(base, at(1, k), at(1, k + 1));
      for (let r = 1; r < RINGS; r++) out.push(at(r, k), at(r + 1, k), at(r + 1, k + 1), at(r, k), at(r + 1, k + 1), at(r, k + 1));
    }
  }
  return out;
}

/** Por vértice dos dois olhos, para onde ele aponta com o olho reto (x para a esquerda do corpo, y para cima, z para a frente): é onde a íris é pintada. */
export function eyeDirections(): Float32Array {
  const out = new Float32Array(EYE_VERTICES * 3);
  out.set(DIRECTIONS);
  out.set(DIRECTIONS, DIRECTIONS.length);
  return out;
}

export type EyeFrame = { center: [number, number, number]; /** Leva um ponto do olho de origem (mm, a partir do centro) ao corpo: 3 × 3, por linhas. */ turn: number[] };

/** Inversa de uma matriz 3 × 3 simétrica (por linhas). */
function invert(m: readonly number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m as [number, number, number, number, number, number, number, number, number];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map((x) => x / det);
}

/** Para cada olho: os pontos do bolso no corpo de origem, a média deles e a parte dos mínimos quadrados que não muda. */
const FITS = [1, -1].map((side) => {
  const points = POCKET.map(([left, right, x, y, z]) => ({ vertex: side === 1 ? left : right, p: [x * side, y, z] as const }));
  const mean = [0, 1, 2].map((k) => points.reduce((s, q) => s + q.p[k]!, 0) / points.length);
  const spread = new Array<number>(9).fill(0);
  for (const { p } of points) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) spread[r * 3 + c]! += (p[r]! - mean[r]!) * (p[c]! - mean[c]!);
  return { points, mean, inverse: invert(spread) };
});

/** Onde está cada olho (o esquerdo do corpo primeiro) nestas posições: a transformação que melhor leva o bolso de origem ao de agora. */
export function eyeFrames(positions: ArrayLike<number>): [EyeFrame, EyeFrame] {
  return FITS.map(({ points, mean, inverse }) => {
    const now = [0, 0, 0];
    for (const { vertex } of points) for (let k = 0; k < 3; k++) now[k]! += positions[vertex * 3 + k]! / points.length;
    const cross = new Array<number>(9).fill(0);
    for (const { vertex, p } of points) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cross[r * 3 + c]! += (positions[vertex * 3 + r]! - now[r]!) * (p[c]! - mean[c]!);
    const turn = cross.map((_, i) => {
      const r = Math.floor(i / 3) * 3;
      const c = i % 3;
      return cross[r]! * inverse[c]! + cross[r + 1]! * inverse[c + 3]! + cross[r + 2]! * inverse[c + 6]!;
    });
    const center = now.map((x, r) => x - turn[r * 3]! * mean[0]! - turn[r * 3 + 1]! * mean[1]! - turn[r * 3 + 2]! * mean[2]!);
    return { center, turn } as EyeFrame;
  }) as [EyeFrame, EyeFrame];
}

/** Põe os olhos no lugar, em `positions` a partir do vértice `first` (os do corpo vêm antes e não mudam). */
export function placeEyes(positions: Float32Array, first: number): void {
  let o = first * 3;
  for (const { center, turn } of eyeFrames(positions)) {
    for (let i = 0; i < DIRECTIONS.length; i += 3) {
      const [x, y, z] = [DIRECTIONS[i]! * RADIUS, DIRECTIONS[i + 1]! * RADIUS, DIRECTIONS[i + 2]! * RADIUS];
      for (let r = 0; r < 3; r++) positions[o++] = center[r]! + turn[r * 3]! * x + turn[r * 3 + 1]! * y + turn[r * 3 + 2]! * z;
    }
  }
}
