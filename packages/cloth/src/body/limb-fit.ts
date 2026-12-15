import type { Vec3 } from "../collider";

/**
 * Movimentos capturados (Fase 7, M3): das posições das articulações de uma
 * captura de movimento para os ângulos do nosso corpo (`PoseAngles` e
 * `RootPose`). O nosso membro tem só abrir (`abduction`), levar à frente
 * (`flexion`) e uma dobradiça (cotovelo ou joelho) no mesmo plano, sem torção,
 * e o tronco é uma peça só. Por isso o ajuste é pela DIREÇÃO dos ossos, não
 * copiando ângulos de Euler: o esqueleto da captura (comprimentos e pose de
 * repouso) deixa de importar, e a mesma conversão serve ao manequim e ao corpo
 * realista, que usam a mesma `limbDirection`.
 *
 * Este arquivo só importa tipos: o script de conversão (`scripts/cmu-convert.mts`)
 * o roda direto no Node.
 *
 * Coordenadas do corpo: Y para cima, frente em +Z, esquerda em +X. Graus.
 */

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/** Abaixo disto (cos da abertura), o plano de levar à frente some: braço na horizontal para o lado. */
const SINGULAR = 0.08;

/** Peso da pose anterior na escolha entre as duas respostas (ver fitLimb). */
const CONTINUITY = 0.2;

/** Abertura do membro em pé (a do manequim): braço e perna. */
const NEUTRAL_ABDUCTION = { elbow: 14, knee: 2 } as const;

export type LimbAngles = { abduction: number; flexion: number; bend: number };

/** `a` (graus) na faixa [lo, lo + 360). */
export function wrapFrom(a: number, lo: number): number {
  return lo + ((((a - lo) % 360) + 360) % 360);
}

/** O ângulo `a` (graus) somado de voltas inteiras para ficar o mais perto de `near`. */
export function unwrapNear(a: number, near: number): number {
  return a + 360 * Math.round((near - a) / 360);
}

/**
 * Os ângulos do membro que dão a direção do osso de cima (`upper`) e a do osso
 * de baixo (`lower`), unitárias, no sistema do tronco.
 *
 * A mesma conta de `limbDirection` ao contrário: d = (lado·sen a, −cos a·cos f, cos a·sen f).
 * Há sempre duas respostas (a e 180 − a, com f do outro lado), e as duas
 * dobram no mesmo plano (o de x constante): fica a mais perto do membro em
 * pé (`NEUTRAL_ABDUCTION` e flexão 0; só a menor flexão virava a coxa do
 * agachamento, quase na horizontal, para a resposta de 150°), com um peso para a pose anterior (`prev`, `CONTINUITY`), para não trocar de resposta
 * a cada quadro perto do empate. Só a pose anterior prendia o braço numa
 * resposta torta (abertura de 140° com flexão de −160°) muito depois do
 * movimento que a pediu. Com o braço na horizontal para o lado (cos a ≈ 0), `flexion` e a
 * dobradiça não mudam a direção: ficam as da pose anterior.
 *
 * Dobradiça: cotovelo = direção do antebraço em `flexion + bend`; joelho =
 * direção da canela em `flexion − bend`. O osso de baixo da captura nem sempre
 * cai no plano do nosso membro: vale o ângulo que deixa a direção mais perto
 * (mínimos quadrados), e não o ângulo entre os dois ossos.
 *
 * Faixas: abertura e dobradiça em [−90°, 270°) (o cotovelo dobrado além de
 * 180° fica 196°, não −164°), flexão em [−180°, 180°). Sem elas, seguir a
 * pose anterior acumulava voltas inteiras quando o braço passava pela
 * horizontal (cotovelo a −1000° nos polichinelos).
 */
export function fitLimb(side: 1 | -1, upper: Vec3, lower: Vec3, hinge: "elbow" | "knee", prev: LimbAngles): LimbAngles {
  const s = Math.max(-1, Math.min(1, side * upper.x));
  const a1 = Math.asin(s) * DEG; // cos ≥ 0
  const a2 = 180 - a1; // cos ≤ 0
  const c1 = Math.cos(a1 * RAD);
  const f1 = Math.atan2(upper.z, -upper.y) * DEG;
  const f2 = Math.atan2(-upper.z, upper.y) * DEG;
  const candidates = [
    { a: a1, f: unwrapNear(f1, prev.flexion) },
    { a: unwrapNear(a2, prev.abduction), f: unwrapNear(f2, prev.flexion) },
  ];
  let best = candidates[0]!;
  if (c1 < SINGULAR) {
    // Perto do singular as duas respostas são a mesma direção: fica a abertura da mais perto e o resto da pose anterior.
    best = Math.abs(candidates[1]!.a - prev.abduction) < Math.abs(candidates[0]!.a - prev.abduction) ? candidates[1]! : candidates[0]!;
    return { abduction: wrapFrom(best.a, -90), flexion: prev.flexion, bend: prev.bend };
  }
  const neutral = NEUTRAL_ABDUCTION[hinge];
  const cost = (c: { a: number; f: number }) =>
    Math.abs(wrapFrom(c.a, -90) - neutral) + Math.abs(wrapFrom(c.f, -180)) + CONTINUITY * (Math.abs(c.a - prev.abduction) + Math.abs(c.f - prev.flexion));
  if (cost(candidates[1]!) < cost(candidates[0]!)) best = candidates[1]!;
  const ca = Math.cos(best.a * RAD);
  // Direção do osso de baixo no plano: g que maximiza o produto escalar com (·, −cos a·cos g, cos a·sen g).
  const g = Math.atan2(lower.z * ca, -lower.y * ca) * DEG;
  const sign = hinge === "elbow" ? 1 : -1;
  const bend = unwrapNear(sign * (g - best.f), prev.bend);
  return { abduction: wrapFrom(best.a, -90), flexion: wrapFrom(best.f, -180), bend: wrapFrom(bend, -90) };
}

/** Matriz 3×3 por linhas. */
export type Frame = readonly [number, number, number, number, number, number, number, number, number];

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

/**
 * O sistema de uma parte do corpo no mundo, pela esquerda (direita → esquerda)
 * e pelo alto (de baixo para cima): as colunas são esquerda, alto e frente
 * (frente = esquerda × alto). O alto é endireitado para ficar a 90° da esquerda.
 */
export function bodyFrame(left: Vec3, up: Vec3): Frame {
  const x = norm(left);
  const y = norm(sub(up, { x: x.x * dot(up, x), y: x.y * dot(up, x), z: x.z * dot(up, x) }));
  const z = cross(x, y);
  return [x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z];
}

/** Direção do mundo no sistema da parte (transposta da matriz). */
export function toFrame(m: Frame, v: Vec3): Vec3 {
  return { x: m[0] * v.x + m[3] * v.y + m[6] * v.z, y: m[1] * v.x + m[4] * v.y + m[7] * v.z, z: m[2] * v.x + m[5] * v.y + m[8] * v.z };
}

/** Direção unitária de `a` para `b`. */
export const direction = (a: Vec3, b: Vec3): Vec3 => norm(sub(b, a));

/**
 * O giro do corpo inteiro (`RootPose` sem o deslocamento) do sistema da bacia,
 * com o rumo de partida (`heading`, graus) descontado. A mesma ordem de
 * `rootMatrix` em `motion.ts`: M = Ry(yaw) · Rz(roll) · Rx(−pitch).
 */
export function rootAngles(m: Frame, heading: number): { yaw: number; pitch: number; roll: number } {
  const roll = Math.asin(Math.max(-1, Math.min(1, m[3]))) * DEG;
  const pitch = -Math.atan2(-m[5], m[4]) * DEG;
  const yaw = Math.atan2(-m[6], m[0]) * DEG - heading;
  return { yaw: unwrapNear(yaw, 0), pitch, roll };
}
