import type { BodyLeg, PiecePlacement } from "@alinhavo/geometry";
import { convexHull, hullPerimeter, planeBasis } from "./body/makehuman";
import type { Body, LegSample } from "./body/types";
import type { PieceMesh } from "./mesh";

/**
 * Folga por região, em mm: quanto a volta da roupa passa da volta do corpo
 * numa altura (cintura, quadril, coxa, joelho, boca, busto, braço). É o número
 * que a modelista e a estilista usam ("joelho: 1,2 cm de folga"), e não a cor
 * do mapa de pressão.
 *
 * A volta da roupa é medida **no molde**: o corte da roupa vestida por um
 * plano dá, em cada triângulo, um trecho; somamos o comprimento desse trecho
 * no tecido plano (posição de repouso do triângulo). Assim o número é o que se
 * mede no molde na linha em que a roupa assentou no corpo: não depende da
 * espessura (a roupa fica alguns mm fora da pele) nem do quanto o tecido
 * esticou. Folga negativa = a roupa é menor que o corpo ali (malha que estica).
 *
 * A volta do corpo é a da fita: fecho convexo do corte da malha do corpo no
 * mesmo plano (o tronco pelas medidas obtidas no corpo, `fit.obtained`, que já
 * são medidas assim).
 *
 * O **gancho** não é uma volta (Fase 10.5): é um comprimento, a costura do
 * gancho no molde (frente + costas) contra o caminho no corpo da cintura da
 * frente à das costas, por baixo, no plano do meio. Ver `waistCrotchReading`.
 *
 * A roupa vestida só é cortada em pé (`easeReadings`). Sentada, um corte na
 * horizontal pegaria coxa e quadril juntos: `easePlanes` segue os ossos (o
 * quadril pela dobra entre o tronco e a coxa, o joelho pela dobra dele) e dá a
 * volta do corpo, que `sit.ts` compara com a volta do molde.
 */
export type EaseRegion = "busto" | "cintura" | "quadril" | "gancho" | "coxa" | "joelho" | "boca" | "braco";

export const EASE_REGIONS: readonly EaseRegion[] = ["busto", "cintura", "quadril", "gancho", "coxa", "joelho", "boca", "braco"];

export const EASE_REGION_PT: Record<EaseRegion, string> = {
  busto: "Busto",
  cintura: "Cintura",
  quadril: "Quadril",
  gancho: "Gancho até a cintura",
  coxa: "Coxa",
  joelho: "Joelho",
  boca: "Boca",
  braco: "Braço",
};

type Vec = { x: number; y: number; z: number };

/** Plano da medida: ponto, normal unitária e, nos membros, o lado (só as partes daquele membro). */
export type EasePlane = {
  region: EaseRegion;
  o: Vec;
  n: Vec;
  /** Membro: só a roupa daquele lado entra (perna ou braço esquerdo). */
  limb?: { kind: "leg" | "arm"; side: BodyLeg };
  /** Volta do corpo nesse plano, em mm. */
  body: number;
  /** Cintura: o alto da roupa assentou esses mm abaixo da linha da cintura. */
  below?: number;
  /**
   * Cintura: o corte segue o cós, que quase nunca assenta nivelado. Por ângulo em volta do eixo Y que passa
   * por `o` (`RIM_BINS` partes iguais, a partir de +X para +Z), quantos mm o corte fica abaixo de `o.y`
   * (0 ou negativo). Só com `n` para cima.
   */
  rim?: Float64Array;
};

/** Até 1 cm abaixo da linha da cintura ainda é a cintura. */
export const WAIST_SLACK = 10;

/** O que cada vértice da roupa em prova é: tronco, perna ou braço de um lado. */
export type EaseVertexMask = Uint8Array;
const TORSO = 1;
const LEG_LEFT = 2;
const LEG_RIGHT = 4;
const ARM_LEFT = 8;
const ARM_RIGHT = 16;

/** Máscara por vértice da roupa em prova, pela posição de cada parte. */
export function easeMask(meshes: readonly PieceMesh[], placements: readonly (PiecePlacement | undefined)[]): EaseVertexMask {
  const total = meshes.reduce((s, m) => s + m.positions.length / 2, 0);
  const mask = new Uint8Array(total);
  let k = 0;
  meshes.forEach((mesh, i) => {
    const p = placements[i];
    const count = mesh.positions.length / 2;
    let bits = 0;
    if (p?.arm) bits = p.arm === "esquerda" ? ARM_LEFT : ARM_RIGHT;
    else if (p) bits = TORSO | (p.leg ? (p.leg === "esquerda" ? LEG_LEFT : LEG_RIGHT) : 0);
    mask.fill(bits, k, k + count);
    k += count;
  });
  return mask;
}

function limbBit(limb: EasePlane["limb"]): number {
  if (!limb) return TORSO;
  if (limb.kind === "leg") return limb.side === "esquerda" ? LEG_LEFT : LEG_RIGHT;
  return limb.side === "esquerda" ? ARM_LEFT : ARM_RIGHT;
}

const UP: Vec = { x: 0, y: 1, z: 0 };
const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const lerp = (a: Vec, b: Vec, t: number): Vec => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
function unit(v: Vec): Vec {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

/** Em quantos ângulos a altura do cós é lida (5° cada, ~1 cm numa cintura). */
const RIM_BINS = 72;

/** Altura do corte no ângulo `a`, em mm a partir de `o.y` (reta entre um ângulo lido e o seguinte). */
function rimAt(rim: Float64Array, a: number): number {
  const k = (((a / (2 * Math.PI)) * RIM_BINS) % RIM_BINS + RIM_BINS) % RIM_BINS;
  const i = Math.floor(k) % RIM_BINS;
  return rim[i]! + (rim[(i + 1) % RIM_BINS]! - rim[i]!) * (k - Math.floor(k));
}

/** Distância com sinal de cada vértice de `pos` ao corte (o plano ou, com `rim`, a linha que segue o cós). */
function cutDistance(pos: ArrayLike<number>, { o, n, rim }: Pick<EasePlane, "o" | "n" | "rim">): (i: number) => number {
  const flat = (i: number) => (pos[i * 3]! - o.x) * n.x + (pos[i * 3 + 1]! - o.y) * n.y + (pos[i * 3 + 2]! - o.z) * n.z;
  if (!rim) return flat;
  return (i) => flat(i) - rimAt(rim, Math.atan2(pos[i * 3 + 2]! - o.z, pos[i * 3]! - o.x));
}

/** Ponto do eixo do membro a uma fração `t` entre as amostras a e b, com o raio e a direção do trecho. */
function onAxis(a: LegSample, b: LegSample, t: number) {
  return { p: lerp(a, b, t), r: a.r + (b.r - a.r) * t, n: unit(sub(b, a)) };
}

/** Distância de p ao segmento ab. */
function segmentDistance(p: Vec, a: Vec, b: Vec): number {
  const ab = sub(b, a);
  const ap = sub(p, a);
  const len2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z || 1;
  const t = Math.min(1, Math.max(0, (ap.x * ab.x + ap.y * ab.y + ap.z * ab.z) / len2));
  return Math.hypot(ap.x - ab.x * t, ap.y - ab.y * t, ap.z - ab.z * t);
}

/** Os braços como cápsulas (ombro → cotovelo → punho), para tirar do corte do tronco. */
function armCapsules(body: Body): { a: Vec; b: Vec; r: number }[] {
  const out: { a: Vec; b: Vec; r: number }[] = [];
  for (const arm of [body.landmarks.arms.left, body.landmarks.arms.right]) {
    const r = Math.max(0, ...arm.map((s) => s.r)) * 1.3 + 5;
    for (let k = 0; k + 1 < arm.length; k++) out.push({ a: arm[k]!, b: arm[k + 1]!, r });
  }
  return out;
}

/**
 * Volta do corpo no plano pela malha do corpo: fecho convexo dos pontos do
 * corte até `radius` do centro e, no membro, do lado dele (x > 0 é a esquerda),
 * para a outra perna não entrar na conta. `noArms`: tira os pontos dos braços
 * (o tronco cortado na altura em que o braço pende ao lado). `rim`: a fita
 * segue o cós (`EasePlane.rim`), subindo e descendo com ele.
 */
function bodyGirth(body: Body, o: Vec, n: Vec, radius: number, side?: BodyLeg, noArms = false, rim?: Float64Array): number {
  const capsules = noArms ? armCapsules(body) : [];
  const pos = body.mesh.positions;
  const tri = body.mesh.indices;
  const { u, v } = planeBasis(n);
  const pts: number[] = [];
  const r2 = radius * radius;
  const dist = cutDistance(pos, { o, n, rim });
  for (let t = 0; t < tri.length; t += 3) {
    const ids = [tri[t]!, tri[t + 1]!, tri[t + 2]!];
    const d = ids.map(dist);
    for (let e = 0; e < 3; e++) {
      const i = ids[e]!;
      const j = ids[(e + 1) % 3]!;
      const di = d[e]!;
      const dj = d[(e + 1) % 3]!;
      if ((di > 0) === (dj > 0) || di === dj) continue;
      const s = di / (di - dj);
      const x = pos[i * 3]! + (pos[j * 3]! - pos[i * 3]!) * s;
      if (side && (side === "esquerda" ? x < 0 : x > 0)) continue;
      const p = { x, y: pos[i * 3 + 1]! + (pos[j * 3 + 1]! - pos[i * 3 + 1]!) * s, z: pos[i * 3 + 2]! + (pos[j * 3 + 2]! - pos[i * 3 + 2]!) * s };
      const q = sub(p, o);
      if (q.x * q.x + q.y * q.y + q.z * q.z > r2) continue;
      if (capsules.some((c) => segmentDistance(p, c.a, c.b) < c.r)) continue;
      pts.push(q.x * u.x + q.y * u.y + q.z * u.z, q.x * v.x + q.y * v.y + q.z * v.z);
    }
  }
  if (pts.length < 6) return 0;
  const hull = convexHull(pts);
  if (!rim) return hullPerimeter(hull);
  // Com `n` para cima, (u, v) é (x, z): o comprimento conta também o quanto a fita sobe e desce.
  const height = hull.map(([x, z]) => rimAt(rim, Math.atan2(z, x)));
  return hull.reduce((total, [x, z], i) => {
    const j = (i + 1) % hull.length;
    return total + Math.hypot(hull[j]![0] - x, hull[j]![1] - z, height[j]! - height[i]!);
  }, 0);
}

/**
 * Quadril sentado: o plano pela dobra entre o tronco e a coxa, que passa pelas
 * articulações do quadril e desce para trás até embaixo do bumbum. A volta é
 * medida na malha sentada (a da tabela é a de em pé).
 */
function seatedHip(body: Body): EasePlane | null {
  const L = body.landmarks;
  const [hl, kl] = L.legs.left;
  const [hr, kr] = L.legs.right;
  if (!hl || !kl || !hr || !kr) return null;
  const mid = lerp(hl, hr, 0.5);
  const thigh = unit(sub(lerp(kl, kr, 0.5), mid));
  const n = unit(sub(UP, thigh));
  const reach = 2 * Math.max(L.hip.halfWidth, L.hip.halfDepth);
  return { region: "quadril", o: mid, n, body: bodyGirth(body, mid, n, reach, undefined, true) };
}

/**
 * Os planos das medidas no corpo em pé ou sentado. A boca da perna depende da roupa (é a
 * altura da barra), então entra em `easeReadings`.
 */
export function easePlanes(body: Body): EasePlane[] {
  const L = body.landmarks;
  const out: EasePlane[] = [];
  const torso = (region: EaseRegion, s: { y: number; centerZ: number }, girth: number) =>
    out.push({ region, o: { x: 0, y: s.y, z: s.centerZ }, n: UP, body: girth });
  torso("busto", L.bust, body.fit.obtained.busto);
  torso("cintura", L.waist, body.fit.obtained.cintura);
  const seated = body.pose === "sentada";
  const hipFold = seated ? seatedHip(body) : null;
  if (hipFold) out.push(hipFold);
  else torso("quadril", L.hip, body.fit.obtained.quadril);
  for (const side of ["esquerda", "direita"] as const) {
    const leg = side === "esquerda" ? L.legs.left : L.legs.right;
    const [hip, knee, ankle] = leg as [LegSample, LegSample, LegSample];
    if (hip && knee && ankle) {
      // Coxa: 5 cm abaixo do gancho, no eixo da coxa (sentada, a mesma distância ao longo do osso).
      const t = Math.min(0.6, Math.max(0.05, (hip.y - (L.crotch.y - 50)) / Math.max(1, seated ? Math.hypot(knee.x - hip.x, knee.y - hip.y, knee.z - hip.z) : hip.y - knee.y)));
      const coxa = onAxis(hip, knee, t);
      out.push({ region: "coxa", o: coxa.p, n: coxa.n, limb: { kind: "leg", side }, body: bodyGirth(body, coxa.p, coxa.n, coxa.r * 1.8, side, seated) });
      const j = onAxis(knee, ankle, 0);
      // Do quadril ao tornozelo: na perna reta é o próprio eixo; no joelho dobrado, o plano pela dobra.
      const n = unit(sub(ankle, hip));
      out.push({ region: "joelho", o: j.p, n, limb: { kind: "leg", side }, body: bodyGirth(body, j.p, n, j.r * 1.8, side, seated) });
    }
    const arm = side === "esquerda" ? L.arms.left : L.arms.right;
    const [shoulder, elbow] = arm as [LegSample, LegSample];
    if (shoulder && elbow) {
      // Braço (bíceps): a 40% do ombro ao cotovelo. Só até 1,25 raio do eixo e do lado do braço: com mais,
      // o corte pegava o tronco ao lado (o braço pende encostado) e a volta saía ~7 cm maior no manequim.
      const b = onAxis(shoulder, elbow, 0.4);
      out.push({ region: "braco", o: b.p, n: b.n, limb: { kind: "arm", side }, body: bodyGirth(body, b.p, b.n, b.r * 1.25, side) });
    }
  }
  return out;
}

/**
 * Plano da boca da perna: 2 cm acima do ponto mais baixo da roupa daquela
 * perna, perpendicular à canela; a calça que chega ao chão é medida 2 cm acima
 * do tornozelo (embaixo dele o tecido amontoa no pé).
 */
export function hemPlane(body: Body, positions: ArrayLike<number>, mask: EaseVertexMask, side: BodyLeg): EasePlane | null {
  const leg = side === "esquerda" ? body.landmarks.legs.left : body.landmarks.legs.right;
  const [hip, knee, ankle] = leg as [LegSample, LegSample, LegSample];
  if (!hip || !knee || !ankle) return null;
  const bit = side === "esquerda" ? LEG_LEFT : LEG_RIGHT;
  let low = Infinity;
  for (let i = 0; i < mask.length; i++) if (mask[i]! & bit) low = Math.min(low, positions[i * 3 + 1]!);
  if (!Number.isFinite(low)) return null;
  const y = Math.max(low, ankle.y) + 20;
  // Abaixo do joelho: na canela; acima, na coxa.
  const [a, b] = y < knee.y ? [knee, ankle] : [hip, knee];
  const t = Math.min(1, Math.max(0, (a.y - y) / Math.max(1, a.y - b.y)));
  const at = onAxis(a, b, t);
  // A volta do corpo na boca: guardada por altura (5 mm), porque a barra se mexe pouco entre um mapa e outro.
  let cache = hemCache.get(body);
  if (!cache) hemCache.set(body, (cache = new Map()));
  const key = `${side}:${Math.round(y / 5)}`;
  let girth = cache.get(key);
  if (girth === undefined) cache.set(key, (girth = bodyGirth(body, at.p, at.n, at.r * 1.8, side)));
  return { region: "boca", o: at.p, n: at.n, limb: { kind: "leg", side }, body: girth };
}

const hemCache = new WeakMap<Body, Map<string, number>>();

/** A cintura é medida 1,5 cm abaixo do alto do cós. */
const WAIST_DROP = 15;

/**
 * O alto da roupa em volta do tronco, por ângulo (`RIM_BINS`), em mm. Onde não
 * há tecido (zíper aberto) ou o alto despenca, desce no máximo 45° a partir do
 * que está ao lado: a medida atravessa a abertura em vez de descer por ela.
 */
function garmentRim(positions: ArrayLike<number>, triangles: ArrayLike<number>, triCount: number, mask: EaseVertexMask, o: Vec, binArc: number): Float64Array {
  const rim = new Float64Array(RIM_BINS).fill(-Infinity);
  const step = (2 * Math.PI) / RIM_BINS;
  for (let t = 0; t < triCount; t++) {
    for (let e = 0; e < 3; e++) {
      const i = triangles[t * 3 + e]!;
      const j = triangles[t * 3 + ((e + 1) % 3)]!;
      if (!(mask[i]! & TORSO) || !(mask[j]! & TORSO)) continue;
      const xi = positions[i * 3]! - o.x;
      const zi = positions[i * 3 + 2]! - o.z;
      const dx = positions[j * 3]! - o.x - xi;
      const dz = positions[j * 3 + 2]! - o.z - zi;
      const from = Math.atan2(zi, xi);
      let span = Math.atan2(zi + dz, xi + dx) - from;
      if (span > Math.PI) span -= 2 * Math.PI;
      if (span < -Math.PI) span += 2 * Math.PI;
      const lo = Math.min(from, from + span);
      const hi = Math.max(from, from + span);
      for (let k = Math.ceil(lo / step); k * step <= hi; k++) {
        // Onde a aresta cruza a direção do ângulo.
        const c = Math.cos(k * step);
        const s = Math.sin(k * step);
        const across = dx * s - dz * c;
        const at = across === 0 ? 0 : Math.min(1, Math.max(0, (zi * c - xi * s) / across));
        const b = ((k % RIM_BINS) + RIM_BINS) % RIM_BINS;
        rim[b] = Math.max(rim[b]!, positions[i * 3 + 1]! + (positions[j * 3 + 1]! - positions[i * 3 + 1]!) * at);
      }
    }
  }
  // Duas voltas para cada lado: a descida pode passar pelo começo da contagem.
  for (let k = 1; k < RIM_BINS * 2; k++) rim[k % RIM_BINS] = Math.max(rim[k % RIM_BINS]!, rim[(k - 1) % RIM_BINS]! - binArc);
  for (let k = RIM_BINS * 2 - 1; k > 0; k--) rim[(k - 1) % RIM_BINS] = Math.max(rim[(k - 1) % RIM_BINS]!, rim[k % RIM_BINS]! - binArc);
  return rim;
}

/**
 * A roupa que assenta abaixo da linha da cintura (a calça desce alguns mm, a
 * de cós baixo bem mais): a cintura é medida 1,5 cm abaixo do alto da roupa, e
 * o corpo na mesma linha, pela malha, sem os braços que pendem ao lado. A linha
 * **segue o cós em volta do corpo** (`rim`): ele assenta torto (as costas mais
 * altas que a frente, as laterais entre as duas), e um corte na horizontal
 * perto do ponto mais alto passava por cima da frente e media só parte da volta
 * (690 mm num cós de 771). Onde o cós passa da cintura, vale a linha dela.
 * Acima da metade entre cintura e quadril; mais baixo que isso, não é mais
 * cintura. `below`: quanto o ponto mais alto da roupa ficou abaixo da cintura.
 */
function waistPlane(body: Body, positions: ArrayLike<number>, triangles: ArrayLike<number>, triCount: number, mask: EaseVertexMask, plane: EasePlane): EasePlane | null {
  let top = -Infinity;
  for (let i = 0; i < mask.length; i++) if (mask[i]! & TORSO) top = Math.max(top, positions[i * 3 + 1]!);
  const { waist, hip } = body.landmarks;
  const y = Math.min(waist.y, top - WAIST_DROP);
  if (y < (waist.y + hip.y) / 2) return null;
  const t = (waist.y - y) / Math.max(1, waist.y - hip.y);
  const o = { x: 0, y, z: waist.centerZ + (hip.centerZ - waist.centerZ) * t };
  const rim = garmentRim(positions, triangles, triCount, mask, o, plane.body / RIM_BINS).map((h) => Math.min(0, h - WAIST_DROP - y));
  // A roupa cobre a linha da cintura em toda a volta: é ela que vale.
  if (y === waist.y && rim.every((h) => h === 0)) return null;
  const reach = 1.5 * Math.max(waist.halfWidth, waist.halfDepth, hip.halfWidth, hip.halfDepth);
  const below = waist.y - top;
  return { ...plane, o, rim, body: bodyGirth(body, o, UP, reach, undefined, true, rim), below: below > WAIST_SLACK ? below : undefined };
}

export type EaseCut = {
  /** Volta da roupa no molde (mm) e quanto do ângulo em volta do eixo ela cobre (0 a 1). */
  length: number;
  coverage: number;
  /** Maior trecho seguido em volta do eixo sem roupa (0 a 1): a frente sozinha deixa meia volta vazia. */
  gap: number;
};

const BINS = 36;

/**
 * Corte da roupa em prova pelo plano: comprimento no molde (repouso) e
 * cobertura em volta do centro. `rest`: x, y de repouso por vértice (o tecido
 * plano). Só os triângulos com os três vértices na parte do corpo do plano.
 * Com `rim`, o corte segue o cós em vez do plano.
 */
export function garmentCut(
  positions: ArrayLike<number>,
  triangles: ArrayLike<number>,
  triCount: number,
  rest: ArrayLike<number>,
  mask: EaseVertexMask,
  plane: Pick<EasePlane, "o" | "n" | "limb" | "rim">,
): EaseCut {
  const { o, n } = plane;
  const bit = limbBit(plane.limb);
  const { u, v } = planeBasis(n);
  const bins = new Uint8Array(BINS);
  let length = 0;
  const dist = cutDistance(positions, plane);
  for (let t = 0; t < triCount; t++) {
    const ids = [triangles[t * 3]!, triangles[t * 3 + 1]!, triangles[t * 3 + 2]!];
    if (!ids.every((i) => mask[i]! & bit)) continue;
    const d = ids.map(dist);
    if (d.every((x) => x > 0) || d.every((x) => x < 0)) continue;
    const hits: { rx: number; ry: number; angle: number }[] = [];
    for (let e = 0; e < 3; e++) {
      const i = ids[e]!;
      const j = ids[(e + 1) % 3]!;
      const di = d[e]!;
      const dj = d[(e + 1) % 3]!;
      if ((di > 0) === (dj > 0) || di === dj) continue;
      const s = di / (di - dj);
      const q = {
        x: positions[i * 3]! + (positions[j * 3]! - positions[i * 3]!) * s - o.x,
        y: positions[i * 3 + 1]! + (positions[j * 3 + 1]! - positions[i * 3 + 1]!) * s - o.y,
        z: positions[i * 3 + 2]! + (positions[j * 3 + 2]! - positions[i * 3 + 2]!) * s - o.z,
      };
      const angle = Math.atan2(q.x * v.x + q.y * v.y + q.z * v.z, q.x * u.x + q.y * u.y + q.z * u.z);
      hits.push({ rx: rest[i * 2]! + (rest[j * 2]! - rest[i * 2]!) * s, ry: rest[i * 2 + 1]! + (rest[j * 2 + 1]! - rest[i * 2 + 1]!) * s, angle });
    }
    if (hits.length !== 2) continue;
    length += Math.hypot(hits[0]!.rx - hits[1]!.rx, hits[0]!.ry - hits[1]!.ry);
    // Cobertura: o arco entre os dois pontos do trecho (pelo lado mais curto).
    let a0 = hits[0]!.angle;
    let span = hits[1]!.angle - a0;
    if (span > Math.PI) span -= 2 * Math.PI;
    if (span < -Math.PI) span += 2 * Math.PI;
    if (span < 0) {
      a0 += span;
      span = -span;
    }
    const first = Math.floor(((a0 + Math.PI) / (2 * Math.PI)) * BINS);
    const last = Math.floor(((a0 + span + Math.PI) / (2 * Math.PI)) * BINS);
    for (let b = first; b <= last; b++) bins[((b % BINS) + BINS) % BINS] = 1;
  }
  let gap = 0;
  let run = 0;
  // Duas voltas: o vão pode passar pelo começo da contagem.
  for (let b = 0; b < BINS * 2; b++) {
    run = bins[b % BINS] ? 0 : run + 1;
    gap = Math.max(gap, Math.min(run, BINS));
  }
  return { length, coverage: bins.reduce((s, b) => s + b, 0) / BINS, gap: gap / BINS };
}

/**
 * Uma região medida: volta da roupa e do corpo e a folga, em mm (nos membros, a
 * média dos dois lados). `crossings`: bordas da roupa que atravessam a volta
 * (índice na lista de bordas e quantas vezes, contando metade espelhada e par),
 * numa volta só (no membro, a do primeiro lado medido). Mover cada uma `d` mm
 * para fora alarga a volta em cerca de `d` × cruzamentos.
 */
export type EaseReading = {
  region: EaseRegion;
  garment: number;
  body: number;
  ease: number;
  crossings: EaseCrossing[];
  /**
   * Cintura: a roupa desceu e assentou esses mm abaixo da linha da cintura. A
   * folga ali sai pequena por construção (a roupa para onde agarra);
   * o sintoma é a descida, não a folga.
   */
  below?: number;
};

/**
 * Bordas da roupa (pares de vértices, com a borda dona de cada par) para contar os cruzamentos.
 * `gancho`: as bordas (índices dos donos) da costura do gancho no molde (`crotchSegments`); sem elas, o gancho
 * não é medido.
 */
export type EaseEdges = {
  lines: ArrayLike<number>;
  owner: ArrayLike<number>;
  gancho?: readonly number[];
  /**
   * Onde fica cada ponta de cada linha no segmento do molde (fração do comprimento, 0 = início do segmento
   * no molde, já desvirada na metade espelhada e na cópia do par), duas por linha como `lines`. Com ela, o
   * cruzamento diz onde a borda atravessa a volta (`EaseCrossing.at`), para mover só aquele trecho.
   */
  t?: ArrayLike<number>;
};

/**
 * Borda que atravessa a volta: quantas vezes e, com `EaseEdges.t`, onde (fração do comprimento do segmento
 * do molde, uma por vez).
 */
export type EaseCrossing = { edge: number; count: number; at?: number[] };

function crossingsOf(edges: EaseEdges | undefined, positions: ArrayLike<number>, mask: EaseVertexMask, plane: EasePlane, radius: number) {
  if (!edges) return [];
  const bit = limbBit(plane.limb);
  const { o } = plane;
  const count = new Map<number, number>();
  const at = new Map<number, number[]>();
  const dist = cutDistance(positions, plane);
  for (let k = 0; k * 2 + 1 < edges.lines.length; k++) {
    const i = edges.lines[k * 2]!;
    const j = edges.lines[k * 2 + 1]!;
    if (!(mask[i]! & bit) || !(mask[j]! & bit)) continue;
    const di = dist(i);
    const dj = dist(j);
    if ((di > 0) === (dj > 0) || di === dj) continue;
    // Só perto do eixo (no membro, a outra perna não conta).
    const dx = positions[i * 3]! - o.x;
    const dy = positions[i * 3 + 1]! - o.y;
    const dz = positions[i * 3 + 2]! - o.z;
    if (dx * dx + dy * dy + dz * dz > radius * radius) continue;
    const e = edges.owner[k]!;
    count.set(e, (count.get(e) ?? 0) + 1);
    if (edges.t) {
      const s = di / (di - dj);
      const ti = edges.t[k * 2]!;
      const tj = edges.t[k * 2 + 1]!;
      at.set(e, [...(at.get(e) ?? []), ti + (tj - ti) * s]);
    }
  }
  return [...count]
    .map(([edge, c]): EaseCrossing => (at.has(edge) ? { edge, count: c, at: at.get(edge)!.sort((a, b) => a - b) } : { edge, count: c }))
    .sort((a, b) => a.edge - b.edge);
}

/** A roupa precisa dar a volta no corpo ali (um top que acaba acima da cintura não tem folga na cintura). */
export const EASE_MIN_COVERAGE = 0.75;

/**
 * As folgas da roupa em prova, na ordem de `EASE_REGIONS`. `triCount` e o
 * começo de `positions`, `rest` e `mask`: só a roupa em prova (o look fica de fora).
 */
export function easeReadings(
  planes: readonly EasePlane[],
  body: Body,
  positions: ArrayLike<number>,
  triangles: ArrayLike<number>,
  triCount: number,
  rest: ArrayLike<number>,
  mask: EaseVertexMask,
  edges?: EaseEdges,
): EaseReading[] {
  const all = planes.map((p) => (p.region === "cintura" ? (waistPlane(body, positions, triangles, triCount, mask, p) ?? p) : p));
  for (const side of ["esquerda", "direita"] as const) {
    const bit = side === "esquerda" ? LEG_LEFT : LEG_RIGHT;
    if (!mask.some((m) => (m & bit) !== 0)) continue;
    const hem = hemPlane(body, positions, mask, side);
    if (hem) all.push(hem);
  }
  const out: EaseReading[] = [];
  for (const region of EASE_REGIONS) {
    const found = all
      .filter((p) => p.region === region && p.body > 0)
      .map((p) => ({ p, cut: garmentCut(positions, triangles, triCount, rest, mask, p) }))
      .filter(({ cut }) => cut.coverage >= EASE_MIN_COVERAGE);
    if (found.length === 0) continue;
    const garment = found.reduce((s, f) => s + f.cut.length, 0) / found.length;
    const bodyGirthMean = found.reduce((s, f) => s + f.p.body, 0) / found.length;
    const first = found[0]!.p;
    // Raio para contar cruzamentos: a volta da roupa como círculo, com sobra.
    const radius = (Math.max(garment, bodyGirthMean) / (2 * Math.PI)) * 2.5;
    const reading: EaseReading = { region, garment, body: bodyGirthMean, ease: garment - bodyGirthMean, crossings: crossingsOf(edges, positions, mask, first, radius) };
    if (first.below !== undefined) reading.below = first.below;
    out.push(reading);
  }
  const crotch = edges ? waistCrotchReading(body, positions, rest, mask, edges) : null;
  if (crotch) {
    // Na ordem de EASE_REGIONS.
    const at = out.findIndex((r) => EASE_REGIONS.indexOf(r.region) > EASE_REGIONS.indexOf("gancho"));
    out.splice(at < 0 ? out.length : at, 0, crotch);
  }
  return out;
}

/** Linhas da borda com dono em `owners` e os dois vértices com `bit`. */
function ownedLines(edges: EaseEdges, owners: readonly number[], mask: EaseVertexMask, bit: number): number[] {
  const set = new Set(owners);
  const out: number[] = [];
  for (let k = 0; k * 2 + 1 < edges.lines.length; k++) {
    if (!set.has(edges.owner[k]!)) continue;
    const i = edges.lines[k * 2]!;
    const j = edges.lines[k * 2 + 1]!;
    if (!(mask[i]! & bit) || !(mask[j]! & bit)) continue;
    out.push(k);
  }
  return out;
}

/** Comprimento no molde (repouso) das linhas `ks`. */
function restLength(edges: EaseEdges, ks: readonly number[], rest: ArrayLike<number>): number {
  let total = 0;
  for (const k of ks) {
    const i = edges.lines[k * 2]!;
    const j = edges.lines[k * 2 + 1]!;
    total += Math.hypot(rest[i * 2]! - rest[j * 2]!, rest[i * 2 + 1]! - rest[j * 2 + 1]!);
  }
  return total;
}

/**
 * Comprimento do gancho no corpo, como a fita: no plano do meio (x = 0), da
 * frente na altura `front.y` às costas na altura `back.y`, passando por baixo
 * do gancho. A fita não entra nas reentrâncias (entre as nádegas, a lordose):
 * fecho convexo dos pontos do corte abaixo da reta que liga as duas pontas,
 * menos essa reta. 0 se o corte não acha a frente ou as costas.
 */
export function bodyCrotchLength(body: Body, front: { y: number }, back: { y: number }): number {
  const { hip, waist, crotch } = body.landmarks;
  const pos = body.mesh.positions;
  const tri = body.mesh.indices;
  const reach = 2 * Math.max(hip.halfDepth, waist.halfDepth) + 50;
  const top = Math.max(front.y, back.y) + 50;
  const pts: [number, number][] = [];
  for (let t = 0; t < tri.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const i = tri[t + e]!;
      const j = tri[t + ((e + 1) % 3)]!;
      const di = pos[i * 3]!;
      const dj = pos[j * 3]!;
      if ((di > 0) === (dj > 0) || di === dj) continue;
      const s = di / (di - dj);
      const y = pos[i * 3 + 1]! + (pos[j * 3 + 1]! - pos[i * 3 + 1]!) * s;
      const z = pos[i * 3 + 2]! + (pos[j * 3 + 2]! - pos[i * 3 + 2]!) * s;
      if (y > top || y < crotch.y - 200 || Math.abs(z - hip.centerZ) > reach) continue;
      pts.push([z, y]);
    }
  }
  // As pontas: a frente (maior z) e as costas (menor z) na altura de cada uma.
  const near = (y: number) => pts.filter((p) => Math.abs(p[1] - y) < 15);
  const fs = near(front.y);
  const bs = near(back.y);
  if (fs.length === 0 || bs.length === 0) return 0;
  const f = fs.reduce((a, b) => (b[0] > a[0] ? b : a));
  const b = bs.reduce((a, c) => (c[0] < a[0] ? c : a));
  if (!(f[0] > b[0])) return 0;
  const lineY = (z: number) => b[1] + ((f[1] - b[1]) * (z - b[0])) / (f[0] - b[0]);
  const below = pts.filter((p) => p[0] > b[0] && p[0] < f[0] && p[1] < lineY(p[0]) - 1e-6);
  if (below.length === 0) return 0;
  const flat: number[] = [f[0], f[1], b[0], b[1]];
  for (const p of below) flat.push(p[0], p[1]);
  return hullPerimeter(convexHull(flat)) - Math.hypot(f[0] - b[0], f[1] - b[1]);
}

/**
 * Gancho: a costura do gancho de uma perna no molde (frente + costas) contra o
 * caminho no corpo da cintura da frente à das costas. Medido sempre na cintura do
 * corpo, e não onde a roupa parou: a calça de gancho curto desce até o gancho
 * caber, e medir onde ela parou esconderia a falta (o mesmo cuidado da
 * cintura). Então gancho curto sai negativo, e a roupa de cós baixo também (é a
 * falta até a cintura). `crossings`: as bordas de cima (a cintura da frente e a
 * das costas), uma vez cada: subir cada uma `d` mm alonga o gancho em `d` na
 * frente e `d` nas costas. O cós e a pala em parte separada não vestem a perna,
 * mas o centro deles (com o nome "centro", Fase 14.10) entra na conta (Fase 13.14).
 */
export function waistCrotchReading(
  body: Body,
  positions: ArrayLike<number>,
  rest: ArrayLike<number>,
  mask: EaseVertexMask,
  edges: EaseEdges,
): EaseReading | null {
  if (!edges.gancho?.length) return null;
  const set = new Set(edges.gancho);
  const onLeg = (i: number) => (mask[i]! & (LEG_LEFT | LEG_RIGHT)) !== 0;
  // O centro do cós ou da pala: costurado com o próprio par, então cada trecho aparece duas vezes.
  const above: number[] = [];
  for (let k = 0; k * 2 + 1 < edges.lines.length; k++) {
    if (set.has(edges.owner[k]!) && !onLeg(edges.lines[k * 2]!) && !onLeg(edges.lines[k * 2 + 1]!)) above.push(k);
  }
  for (const bit of [LEG_LEFT, LEG_RIGHT]) {
    const ks = ownedLines(edges, edges.gancho, mask, bit);
    if (ks.length === 0) continue;
    const verts = new Set<number>();
    for (const k of [...ks, ...above]) verts.add(edges.lines[k * 2]!).add(edges.lines[k * 2 + 1]!);
    const cz = body.landmarks.hip.centerZ;
    let front = -1;
    let back = -1;
    let low = Infinity;
    for (const v of verts) {
      const y = positions[v * 3 + 1]!;
      low = Math.min(low, y);
      if (positions[v * 3 + 2]! > cz) {
        if (front < 0 || y > positions[front * 3 + 1]!) front = v;
      } else if (back < 0 || y > positions[back * 3 + 1]!) back = v;
    }
    // Precisa passar por baixo do gancho do corpo, com uma ponta na frente e outra nas costas.
    if (front < 0 || back < 0 || low > body.landmarks.crotch.y + 60) return null;
    const waistY = body.landmarks.waist.y;
    const bodyLength = bodyCrotchLength(body, { y: waistY }, { y: waistY });
    if (!(bodyLength > 0)) return null;
    const garment = restLength(edges, ks, rest) + restLength(edges, above, rest) / 2;
    // As bordas de cima: a linha que sai de cada ponta e não é do gancho.
    const ours = (i: number) => (mask[i]! & bit) !== 0 || !onLeg(i);
    const tops = new Set<number>();
    for (let k = 0; k * 2 + 1 < edges.lines.length; k++) {
      const i = edges.lines[k * 2]!;
      const j = edges.lines[k * 2 + 1]!;
      if (set.has(edges.owner[k]!) || !ours(i) || !ours(j)) continue;
      if (i === front || j === front || i === back || j === back) tops.add(edges.owner[k]!);
    }
    return {
      region: "gancho",
      garment,
      body: bodyLength,
      ease: garment - bodyLength,
      crossings: [...tops].sort((a, b) => a - b).map((edge) => ({ edge, count: 1 })),
    };
  }
  return null;
}

/** Repouso (x, y do tecido plano) por vértice, na ordem da simulação. */
export function restPositions(meshes: readonly PieceMesh[]): Float64Array {
  const total = meshes.reduce((s, m) => s + m.positions.length, 0);
  const out = new Float64Array(total);
  let k = 0;
  for (const m of meshes) {
    out.set(m.positions, k);
    k += m.positions.length;
  }
  return out;
}
