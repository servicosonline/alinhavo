import { relaxHands, type FingerWeights } from "./hands";
import { bendAmount, dualQuaternion, fixJoints, jointSkin, keepInside, type JointSkin } from "./joint-skin";
import { newContact, type Collider, type Vec3 } from "../collider";
import type { BodyConditions, BodyOverrides, PoseAngles } from "./mannequin";
import { HEEL_RANGE, LIMB_WHOLE, cutChain, poseAngles } from "./mannequin";
import {
  applyBelly,
  convexHull,
  hullPerimeter,
  planeBasis,
  fitRealistic,
  sliceMesh,
  SKIN_GROUPS,
  type BodySex,
  type JointId,
  type MakeHumanAsset,
  type RealisticBelly,
  type RealisticFit,
  type SkinGroup,
} from "./makehuman";
import { HARMONICS, TABLE_STEP, realisticCollider, torsoDistance, type TorsoProfile } from "./realistic-collider";
import { sdRoundCone } from "./shapes";
import type { FootPath } from "./gait";
import { bendTrunk, place, trunkIsStraight, trunkRig, type TrunkBend, type TrunkRig } from "./trunk";
import type { Body, HeadFollow, BodyMesh, BodyPose, LegSample, TorsoSection } from "./types";

/**
 * Corpo realista (Fase 7, M2): a malha do MakeHuman ajustada às medidas
 * (`fitRealistic`), deformada pelo esqueleto com os pesos de pele (pele
 * linear, por grupo) e com um colisor rápido de formas ajustadas à malha:
 * tronco por seções (raio em série de cossenos, uma a cada 5 mm), cabeça
 * elipsoide e cones arredondados nos membros, que andam com os ossos. Entra
 * pelo mesmo contrato `Body` do manequim e aceita as mesmas poses por ângulos.
 */

const RAD = Math.PI / 180;
const UP: Vec3 = { x: 0, y: 1, z: 0 };
/**
 * Quanto a pele de uma perna pode ficar fora do colisor (mm): a roupa é
 * desenhada 4 mm para fora, então até aí a carne não aparece através dela.
 */
const LIMB_SKIN_OUT = 4;

/** Ângulos amostrados por seção para ajustar a série. */
const SAMPLES = 96;
/** Distância entre as seções ajustadas, em mm. */
const SECTION_STEP = 5;
/** Passadas de suavização (1-2-1) das seções ao longo da altura. */
const SMOOTH_PASSES = 4;

type Mat3 = [number, number, number, number, number, number, number, number, number];
type Transform = { r: Mat3; t: Vec3 };
type Cone = { group: SkinGroup; a: Vec3; b: Vec3; r1: number; r2: number };

export type FootJoints = { heel: Vec3; heelRadius: number; ball: Vec3; tipZ: number };

export type RealisticModel = {
  fit: RealisticFit;
  sex: BodySex;
  /** Posições de desenho em repouso (mm, chão em 0). */
  rest: Float32Array;
  triangles: Uint32Array;
  skinGroups: Uint8Array;
  skinWeights: Float32Array;
  /** Como o tronco de cada vértice se reparte pela coluna (`SPINE_PARTS`); só conta com ela dobrada. */
  spineWeights: Float32Array;
  /** Os dedos, só para o desenho da mão relaxada. */
  fingers: FingerWeights;
  joints: Record<JointId, Vec3>;
  torso: TorsoProfile;
  head: { c: Vec3; r: Vec3 };
  /** A corrente de cada membro (três cones; o pé é um só). É ela que o membro cortado corta. */
  cones: Cone[];
  /** Os cones do colisor: os da corrente, com o pé inteiro trocado pelos cones finos dele (`footParts`). */
  solid: Cone[];
  sections: { crotch: TorsoSection; hip: TorsoSection; waist: TorsoSection; bust: TorsoSection; shoulder: TorsoSection; neck: TorsoSection; belly?: TorsoSection };
  /** Gestante: a barriga aplicada (null sem barriga ou quando a volta pedida não passa a do corpo). */
  belly: RealisticBelly | null;
  /** Condições aplicadas (membro cortado, gestante, salto). */
  conditions: BodyConditions;
  shoulderPoints: { left: Vec3; right: Vec3 };
  headTop: number;
  /** Pontos da superfície do tronco e da cabeça (repouso, sem a descida), para achar o ponto mais baixo ao girar. */
  support: Vec3[];
  /** De onde em diante os pontos de `support` são da cabeça. */
  headSupport: number;
  /** Pontos extremos da malha de cada membro (repouso), que andam com o grupo: o apoio dos membros ao girar. */
  limbSupport: { group: SkinGroup; p: Vec3 }[];
  /** Onde cada pé rola no chão (repouso): o meio do calcanhar e o da planta da frente, com o raio. Sem pé, null. */
  footJoints: { left: FootJoints | null; right: FootJoints | null };
  /** Raio das referências dos membros (pelas voltas medidas): coxa, joelho, tornozelo; braço, cotovelo, punho. */
  legRadii: [number, number, number];
  armRadii: [number, number, number];
};

// ---------------------------------------------------------------------------
// Modelo em repouso (uma vez por corpo)
// ---------------------------------------------------------------------------

const models = new WeakMap<MakeHumanAsset, Map<string, RealisticModel>>();
const fits = new WeakMap<MakeHumanAsset, Map<string, RealisticFit>>();
const CACHE_SIZE = 6;

/** Os últimos `CACHE_SIZE` valores de cada arquivo, pela chave (o usado agora vai para o fim). */
function cached<T>(store: WeakMap<MakeHumanAsset, Map<string, T>>, asset: MakeHumanAsset, key: string, make: () => T): T {
  let cache = store.get(asset);
  if (!cache) store.set(asset, (cache = new Map()));
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const value = make();
  cache.set(key, value);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
  return value;
}

/**
 * O corpo ajustado às medidas, em repouso. Guardado pelos últimos corpos pedidos (o ajuste leva ~1 s; mexer só
 * na barriga reaproveita o ajuste). `belly`: gestante, a volta da barriga em mm (`applyBelly`).
 */
export function realisticModel(
  asset: MakeHumanAsset,
  table: Record<string, number>,
  overrides: BodyOverrides = {},
  sex: BodySex = "feminino",
  conditions: BodyConditions = {},
): RealisticModel {
  const fitKey = JSON.stringify([table, overrides, sex]);
  const mm = conditions.belly !== undefined && Number.isFinite(conditions.belly) ? Math.round(conditions.belly) : null;
  return cached(models, asset, JSON.stringify([fitKey, mm, conditions.limbs ?? {}, conditions.heel ?? 0]), () => {
    const fit = cached(fits, asset, fitKey, () => fitRealistic(asset, table, overrides, sex));
    if (mm === null) return buildModel(asset, fit, null, conditions);
    const pregnant = applyBelly(asset, fit, mm);
    return buildModel(asset, pregnant.fit, pregnant.belly, conditions);
  });
}

function buildModel(asset: MakeHumanAsset, fit: RealisticFit, belly: RealisticBelly | null, conditions: BodyConditions = {}): RealisticModel {
  const n = asset.drawnCount;
  const pos = fit.positions;
  const rest = pos.slice(0, n * 3);
  const J = fit.measure.joints;
  const L = fit.measure.levels;
  const H = L.top - L.floor;
  const groupIndex = (g: SkinGroup) => SKIN_GROUPS.indexOf(g);
  const dominant = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (asset.skinWeights[i * 4 + k]! > asset.skinWeights[i * 4 + best]!) best = k;
    dominant[i] = asset.skinGroups[i * 4 + best]!;
  }
  const armGroups = new Set(["bracoE", "antebracoE", "maoE", "bracoD", "antebracoD", "maoD"].map((g) => groupIndex(g as SkinGroup)));
  const tri = asset.triangles;
  const count = tri.length / 3;
  // O tronco e a cabeça saem da malha na pose em pé (a pele do ombro muda com o braço; a pose em pé é a mais usada).
  const standing = skin({ rest, skinGroups: asset.skinGroups, skinWeights: asset.skinWeights }, poseTransforms(J, poseAngles("em-pe")).transforms, 0);
  // O alto do ombro (deltoide acima da articulação) entra no tronco, como no manequim: é onde a roupa apoia.
  const upperArm = new Set([groupIndex("bracoE"), groupIndex("bracoD")]);
  const shoulderTop = Math.min(J.ombroE.y, J.ombroD.y) - 20;
  const torsoVertex = (v: number) => !armGroups.has(dominant[v]!) || (upperArm.has(dominant[v]!) && standing[v * 3 + 1]! >= shoulderTop);
  const noArm = new Uint8Array(count);
  // Triângulo do tronco: pelo menos dois vértices do tronco (a borda com o braço entra).
  for (let t = 0; t < count; t++) noArm[t] = [0, 1, 2].filter((k) => torsoVertex(tri[t * 3 + k]!)).length >= 2 ? 1 : 0;
  const hullAt = (y: number) => convexHull(sliceMesh(standing, tri, noArm, { x: 0, y, z: 0 }, UP));
  const sectionAt = (y: number): TorsoSection => {
    const hull = hullAt(y);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of hull) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    return { y, halfWidth: (maxX - minX) / 2, halfDepth: (maxZ - minZ) / 2, centerZ: (maxZ + minZ) / 2 };
  };

  // --- Tronco: do gancho até o pescoço ----------------------------------------
  const bottom = L.crotch;
  const top = L.neck + 0.015 * H;
  const torso = torsoProfile(hullAt, bottom, top);

  // --- Cabeça: elipsoide que cobre a malha acima do pescoço ---------------------
  let lo = { x: Infinity, y: Infinity, z: Infinity };
  let hi = { x: -Infinity, y: -Infinity, z: -Infinity };
  const headVerts: number[] = [];
  for (let i = 0; i < n; i++) {
    if (rest[i * 3 + 1]! < L.neck || armGroups.has(dominant[i]!)) continue;
    headVerts.push(i);
    lo = { x: Math.min(lo.x, rest[i * 3]!), y: Math.min(lo.y, rest[i * 3 + 1]!), z: Math.min(lo.z, rest[i * 3 + 2]!) };
    hi = { x: Math.max(hi.x, rest[i * 3]!), y: Math.max(hi.y, rest[i * 3 + 1]!), z: Math.max(hi.z, rest[i * 3 + 2]!) };
  }
  const hc = { x: 0, y: (lo.y + hi.y) / 2, z: (lo.z + hi.z) / 2 };
  const hr0 = { x: (hi.x - lo.x) / 2, y: (hi.y - lo.y) / 2, z: (hi.z - lo.z) / 2 };
  const norm = headVerts.map((i) => Math.hypot((rest[i * 3]! - hc.x) / hr0.x, (rest[i * 3 + 1]! - hc.y) / hr0.y, (rest[i * 3 + 2]! - hc.z) / hr0.z)).sort((a, b) => a - b);
  const grow = Math.max(0.9, norm[Math.floor(norm.length * 0.99)] ?? 1);
  const head = { c: hc, r: { x: hr0.x * grow, y: hr0.y * grow, z: hr0.z * grow } };

  // --- Membros: cones arredondados ajustados aos vértices de cada grupo ---------
  const cones: Cone[] = [];
  const fingertip = (wrist: Vec3, elbow: Vec3, g: SkinGroup): Vec3 => {
    const d = unit(sub(wrist, elbow));
    let best = wrist;
    let bt = 0;
    for (let i = 0; i < n; i++) {
      if (dominant[i] !== groupIndex(g)) continue;
      const p = vec(rest, i);
      const t = dot(sub(p, wrist), d);
      if (t > bt) {
        bt = t;
        best = p;
      }
    }
    // A ponta fica no eixo do antebraço (o cone cobre a mão pelo raio).
    return add(wrist, scale(d, bt));
  };
  const fitCone = (group: SkinGroup, a: Vec3, b: Vec3, from = 0, quantile = 0.95, maxR1 = Infinity): Cone => {
    const g = groupIndex(group);
    const ab = sub(b, a);
    const len2 = dot(ab, ab);
    const BINS = 8;
    const bins: number[][] = Array.from({ length: BINS }, () => []);
    for (let i = 0; i < n; i++) {
      if (dominant[i] !== g) continue;
      const p = vec(rest, i);
      const t = dot(sub(p, a), ab) / len2;
      if (t < from || t > 1) continue;
      const d = Math.hypot(...xyz(sub(p, add(a, scale(ab, t)))));
      bins[Math.min(BINS - 1, Math.floor(((t - from) / (1 - from)) * BINS))]!.push(d);
    }
    const pts: [number, number][] = [];
    bins.forEach((list, k) => {
      if (list.length < 3) return;
      list.sort((x, y) => x - y);
      pts.push([from + ((k + 0.5) / BINS) * (1 - from), list[Math.floor(list.length * quantile)]!]);
    });
    // Reta pelos raios das faixas, levantada até cobrir todas.
    const m = pts.length;
    const st = pts.reduce((s, p) => s + p[0], 0) / m;
    const sr = pts.reduce((s, p) => s + p[1], 0) / m;
    const cov = pts.reduce((s, p) => s + (p[0] - st) * (p[1] - sr), 0);
    const vt = pts.reduce((s, p) => s + (p[0] - st) ** 2, 0) || 1;
    const slope = cov / vt;
    let r1 = sr - slope * st;
    let lift = 0;
    for (const [t, r] of pts) lift = Math.max(lift, r - (r1 + slope * t));
    r1 += lift;
    const r2 = r1 + slope;
    // Antes de `from` (perto da articulação, onde o tronco cobre), o raio não passa do de `from`.
    if (from > 0) r1 = Math.min(r1, r1 + slope * from);
    r1 = Math.min(r1, maxR1);
    const len = Math.sqrt(len2);
    const clamp = (r: number) => Math.max(8, r);
    let c1 = clamp(r1);
    let c2 = clamp(r2);
    // O cone arredondado pede |r1 − r2| < comprimento.
    if (Math.abs(c1 - c2) > len * 0.9) {
      if (c1 > c2) c1 = c2 + len * 0.9;
      else c2 = c1 + len * 0.9;
    }
    return { group, a, b, r1: c1, r2: c2 };
  };
  /**
   * Corte da carne ao longo do eixo: em cada faixa, o fecho convexo do corte
   * da malha do grupo (plano perpendicular ao eixo), com o centro do fecho
   * (em 3D), o raio do círculo de mesma volta (como a fita) e a maior
   * distância do centro ao fecho. `t` de 0 a 1 entre `a` e `b`.
   */
  type GirthBand = { t: number; center: Vec3; girth: number; reach: number };
  const girthProfile = (group: SkinGroup, a: Vec3, b: Vec3, ts: readonly number[]): GirthBand[] => {
    const g = groupIndex(group);
    const mask = new Uint8Array(count);
    for (let t = 0; t < count; t++) mask[t] = [0, 1, 2].filter((k) => dominant[tri[t * 3 + k]!] === g).length >= 2 ? 1 : 0;
    const ab = sub(b, a);
    const axis = unit(ab);
    const { u, v } = planeBasis(axis);
    const out: GirthBand[] = [];
    for (const t of ts) {
      const o = add(a, scale(ab, t));
      const hull = convexHull(sliceMesh(rest, tri, mask, o, axis, 200));
      if (hull.length < 3) continue;
      // Centro de área do polígono.
      let area = 0;
      let cu = 0;
      let cv = 0;
      for (let i = 0; i < hull.length; i++) {
        const [x0, y0] = hull[i]!;
        const [x1, y1] = hull[(i + 1) % hull.length]!;
        const c = x0 * y1 - x1 * y0;
        area += c;
        cu += (x0 + x1) * c;
        cv += (y0 + y1) * c;
      }
      if (Math.abs(area) < 1e-6) continue;
      cu /= 3 * area;
      cv /= 3 * area;
      const reach = Math.max(...hull.map(([x, y]) => Math.hypot(x - cu, y - cv)));
      out.push({ t, center: add(o, add(scale(u, cu), scale(v, cv))), girth: hullPerimeter(hull) / (2 * Math.PI), reach });
    }
    return out;
  };
  /**
   * Cone pela carne (pernas e pés). O eixo passa pelos centros dos cortes
   * (mínimos quadrados). O raio de cada faixa é a volta medida como a fita,
   * subida só o que for preciso para a pele não ficar mais de `LIMB_SKIN_OUT`
   * mm fora do colisor (corte oval). A reta dos raios cobre todas as faixas.
   * Antes o raio era a distância do eixo das articulações à carne mais longe:
   * fora do meio da perna e num corte oval, isso inflava o cone (a canela
   * tinha 108 mm no joelho, que tem 54 mm), e a calça assentava esticada sobre
   * um colisor maior que a perna desenhada: a Prova marcava 40% de pressão
   * numa calça solta.
   */
  const girthCone = (group: SkinGroup, a: Vec3, b: Vec3, from = 0, maxR1 = Infinity): Cone => {
    const ts = Array.from({ length: 10 }, (_, k) => from + ((k + 0.5) / 10) * (1 - from));
    const bands = girthProfile(group, a, b, ts);
    if (bands.length < 3) return fitCone(group, a, b, from, 0.95, maxR1);
    const m = bands.length;
    const line = (f: (band: GirthBand) => number) => {
      const st = bands.reduce((s, p) => s + p.t, 0) / m;
      const sf = bands.reduce((s, p) => s + f(p), 0) / m;
      const cov = bands.reduce((s, p) => s + (p.t - st) * (f(p) - sf), 0);
      const vt = bands.reduce((s, p) => s + (p.t - st) ** 2, 0) || 1;
      const slope = cov / vt;
      return { at0: sf - slope * st, slope };
    };
    const cx = line((p) => p.center.x);
    const cy = line((p) => p.center.y);
    const cz = line((p) => p.center.z);
    const at = (t: number): Vec3 => ({ x: cx.at0 + cx.slope * t, y: cy.at0 + cy.slope * t, z: cz.at0 + cz.slope * t });
    const need = (p: GirthBand) => Math.max(p.girth, p.reach - LIMB_SKIN_OUT);
    const r = line(need);
    let r1 = r.at0;
    let lift = 0;
    for (const p of bands) lift = Math.max(lift, need(p) - (r1 + r.slope * p.t));
    r1 += lift;
    const r2 = r1 + r.slope;
    if (from > 0) r1 = Math.min(r1, r1 + r.slope * from);
    r1 = Math.min(r1, maxR1);
    const na = at(0);
    const nb = at(1);
    const len = Math.hypot(...xyz(sub(nb, na)));
    let c1 = Math.max(8, r1);
    let c2 = Math.max(8, r2);
    if (Math.abs(c1 - c2) > len * 0.9) {
      if (c1 > c2) c1 = c2 + len * 0.9;
      else c2 = c1 + len * 0.9;
    }
    return { group, a: na, b: nb, r1: c1, r2: c2 };
  };
  /**
   * Alto do eixo da coxa: a articulação do quadril fica atrás e por fora da
   * carne da coxa; o eixo passa pelo meio dos vértices do alto da coxa (t de 0,2 a 0,4).
   */
  const thighTop = (group: SkinGroup, hip: Vec3, knee: Vec3): Vec3 => {
    const g = groupIndex(group);
    const ab = sub(knee, hip);
    const len2 = dot(ab, ab);
    let sum = { x: 0, y: 0, z: 0 };
    let count = 0;
    for (let i = 0; i < n; i++) {
      if (dominant[i] !== g) continue;
      const p = vec(rest, i);
      const t = dot(sub(p, hip), ab) / len2;
      if (t < 0.2 || t > 0.4) continue;
      sum = add(sum, sub(p, add(hip, scale(ab, t))));
      count++;
    }
    if (count === 0) return hip;
    return add(hip, scale(sum, 1 / count));
  };
  /** Pé: eixo do calcanhar à ponta, na altura média de cada ponta, e os raios ajustados à malha. */
  const footCone = (group: SkinGroup): Cone => {
    const g = groupIndex(group);
    const verts: Vec3[] = [];
    for (let i = 0; i < n; i++) if (dominant[i] === g) verts.push(vec(rest, i));
    const zs = verts.map((p) => p.z).sort((x, y) => x - y);
    const zMin = zs[0]!;
    const zMax = zs.at(-1)!;
    const end = (lo: number, hi: number): Vec3 => {
      const sel = verts.filter((p) => p.z >= lo && p.z <= hi);
      const m = (f: (p: Vec3) => number) => sel.reduce((acc, p) => acc + f(p), 0) / Math.max(1, sel.length);
      return { x: m((p) => p.x), y: m((p) => p.y), z: lo + (hi - lo) / 2 };
    };
    const span = zMax - zMin;
    const a0 = end(zMin, zMin + 0.2 * span);
    const b0 = end(zMax - 0.2 * span, zMax);
    const c = girthCone(group, a0, b0);
    const d = unit(sub(b0, a0));
    return { ...c, a: add(c.a, scale(d, c.r1 * 0.6)), b: sub(c.b, scale(d, c.r2 * 0.6)) };
  };
  /**
   * O pé inteiro no colisor, em seis cones finos: do calcanhar às duas bordas
   * da planta, das bordas aos dedos, o meio dos dedos e o peito do pé (que
   * desce do tornozelo). O pé é largo e baixo: o cone único de `footCone` só
   * cobre a largura com um raio de 66 mm, e subia até o tornozelo com 13 cm de
   * largura (a carne ali tem 6). A 6 cm do chão a volta era de 53 cm, e a do pé
   * é de 31: a barra de uma calça de boca 46 ficava presa e esticada em volta
   * dele, e a Prova marcava 2 a 3 vezes a pressão do manequim (Fase 13.12).
   */
  const footParts = (group: SkinGroup, ankle: Vec3): Cone[] => {
    const g = groupIndex(group);
    const verts: Vec3[] = [];
    for (let i = 0; i < n; i++) if (dominant[i] === g) verts.push(vec(rest, i));
    const zs = verts.map((p) => p.z);
    const zMin = Math.min(...zs);
    const span = Math.max(...zs) - zMin;
    const sole = Math.min(...verts.map((p) => p.y));
    /** Corte do pé em z: largura da parte de baixo (`low` mm da planta) e altura. */
    const band = (z: number, low = Infinity) => {
      const sel = verts.filter((p) => Math.abs(p.z - z) <= span * 0.06 && p.y <= sole + low);
      const xs = sel.map((p) => p.x);
      const ys = sel.map((p) => p.y);
      return sel.length < 3 ? null : { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    };
    const heel = band(zMin + span * 0.14, span * 0.2);
    const ball = band(zMin + span * 0.72);
    const toes = band(zMin + span * 0.93);
    if (!heel || !ball || !toes) return [];
    const rHeel = (heel.x1 - heel.x0) / 2;
    const rBall = (ball.y1 - ball.y0) / 2;
    const rToes = Math.max(8, (toes.y1 - toes.y0) / 2);
    const heelAt = { x: (heel.x0 + heel.x1) / 2, y: sole + rHeel, z: zMin + rHeel };
    const knots = (b: typeof ball, r: number, z: number) =>
      [b.x0 + r, b.x1 - r, (b.x0 + b.x1) / 2].map((x): Vec3 => ({ x, y: b.y0 + r, z }));
    const [ballIn, ballOut, ballMid] = knots(ball, rBall, zMin + span * 0.72) as [Vec3, Vec3, Vec3];
    const [toesIn, toesOut, toesMid] = knots(toes, rToes, zMin + span - rToes) as [Vec3, Vec3, Vec3];
    // Peito do pé: do tornozelo ao meio da planta, erguido até cobrir a pele do alto.
    const rTop = rHeel * 0.85;
    const top = { ...ankle };
    for (let k = 1; k < 8; k++) {
      const z = ankle.z + ((ballMid.z - ankle.z) * k) / 8;
      const skinTop = z > ankle.z + rTop ? band(z)?.y1 : undefined;
      if (skinTop === undefined) continue;
      const t = (z - ankle.z) / (ballMid.z - ankle.z);
      const slope = (top.y - ballMid.y) / (ballMid.z - ankle.z);
      const covered = top.y + (ballMid.y - top.y) * t + (rTop + (rBall - rTop) * t) * Math.hypot(1, slope);
      if (skinTop > covered) top.y += (skinTop - covered) / (1 - t);
    }
    const cone = (a: Vec3, b: Vec3, r1: number, r2: number): Cone => ({ group, a, b, r1, r2 });
    return [
      cone(heelAt, ballIn, rHeel, rBall),
      cone(heelAt, ballOut, rHeel, rBall),
      cone(ballIn, toesIn, rBall, rToes),
      cone(ballOut, toesOut, rBall, rToes),
      cone(ballMid, toesMid, rBall, rToes),
      cone(top, ballMid, rTop, rBall),
    ];
  };
  /**
   * Eixo pelo meio da carne: as articulações do joelho e do tornozelo não
   * ficam no meio da perna (a panturrilha fica atrás delas). Medido do eixo
   * das articulações, o raio sai com a distância do eixo à carne somada: a
   * canela virava um cone de 108 mm no joelho (a perna tem 54 mm), a calça
   * assentava esticada nele, e a Prova marcava 40% de pressão onde a calça
   * estava solta. O centro da carne é medido em duas faixas (t de 0,1 a 0,3
   * e de 0,7 a 0,9) e levado às pontas pela reta entre elas.
   */
  const fleshAxis = (group: SkinGroup, a: Vec3, b: Vec3): { a: Vec3; b: Vec3 } => {
    const g = groupIndex(group);
    const ab = sub(b, a);
    const len2 = dot(ab, ab);
    const bands = [
      { lo: 0.1, hi: 0.3, sum: { x: 0, y: 0, z: 0 }, t: 0, count: 0 },
      { lo: 0.7, hi: 0.9, sum: { x: 0, y: 0, z: 0 }, t: 0, count: 0 },
    ];
    for (let i = 0; i < n; i++) {
      if (dominant[i] !== g) continue;
      const p = vec(rest, i);
      const t = dot(sub(p, a), ab) / len2;
      for (const band of bands) {
        if (t < band.lo || t > band.hi) continue;
        band.sum = add(band.sum, sub(p, add(a, scale(ab, t))));
        band.t += t;
        band.count++;
      }
    }
    if (bands.some((band) => band.count < 3)) return { a, b };
    const [o1, o2] = bands.map((band) => ({ off: scale(band.sum, 1 / band.count), t: band.t / band.count }));
    const offAt = (t: number) => add(o1!.off, scale(sub(o2!.off, o1!.off), (t - o1!.t) / (o2!.t - o1!.t)));
    return { a: add(a, offAt(0)), b: add(b, offAt(1)) };
  };
  for (const s of ["E", "D"] as const) {
    const sh = J[`ombro${s}`];
    const el = J[`cotovelo${s}`];
    const wr = J[`punho${s}`];
    const hip = J[`quadril${s}`];
    const kn = J[`joelho${s}`];
    const an = J[`tornozelo${s}`];
    // Coxa e canela pelo meio da própria carne; no joelho pode sobrar um degrau pequeno entre as duas.
    const shin = fleshAxis(`canela${s}`, kn, an);
    const top = thighTop(`coxa${s}`, hip, kn);
    const thighEnd = fleshAxis(`coxa${s}`, top, kn).b;
    cones.push(
      fitCone(`braco${s}`, sh, el, 0.25),
      fitCone(`antebraco${s}`, el, wr),
      // Mão: a metade dos vértices dentro (dedos abertos e o polegar ficam de fora; um cone gordo empurraria a roupa no quadril).
      fitCone(`mao${s}`, wr, fingertip(wr, el, `mao${s}`), 0, 0.5),
      // Coxa: no alto, no máximo a volta da coxa medida (a carne do quadril fica com o tronco; um cone gordo sai pela lateral do quadril e empurra a calça a cada passo).
      girthCone(`coxa${s}`, top, thighEnd, 0.25, (fit.obtained.coxa / (2 * Math.PI)) * 1.2),
      girthCone(`canela${s}`, shin.a, shin.b),
      footCone(`pe${s}`),
    );
  }
  // Membro cortado: so o que fica entra no colisor e na malha. O grupo de pele e preservado pelo indice da corrente.
  const cutCones = (list: Cone[], keep: number): Cone[] => cutChain(list, keep).map((l, i) => ({ ...l, group: list[i]!.group }));
  const keptCones = [
    ...cutCones(cones.slice(0, 3), conditions.limbs?.leftArm ?? LIMB_WHOLE),
    ...cutCones(cones.slice(3, 6), conditions.limbs?.leftLeg ?? LIMB_WHOLE),
    ...cutCones(cones.slice(6, 9), conditions.limbs?.rightArm ?? LIMB_WHOLE),
    ...cutCones(cones.slice(9, 12), conditions.limbs?.rightLeg ?? LIMB_WHOLE),
  ];
  // O pé que ficou inteiro entra no colisor pelos cones finos; o cortado no meio segue com o cone único.
  const feet = (["E", "D"] as const).flatMap((s, k) => {
    const keep = conditions.limbs?.[k === 0 ? "leftLeg" : "rightLeg"] ?? LIMB_WHOLE;
    const shin = cones.find((c) => c.group === `canela${s}`);
    return keep >= LIMB_WHOLE && shin ? footParts(`pe${s}`, shin.b) : [];
  });
  const fine = new Set(feet.map((c) => c.group));
  const solid = [...keptCones.filter((c) => !fine.has(c.group)), ...feet];
  // Os cones do pé na ordem de `footParts`: o primeiro sai do calcanhar e o último chega ao meio da planta.
  const jointsOf = (group: SkinGroup): FootJoints | null => {
    const parts = feet.filter((c) => c.group === group);
    return parts.length === 0 ? null : { heel: parts[0]!.a, heelRadius: parts[0]!.r1, ball: parts.at(-1)!.b, tipZ: Math.max(...parts.map((c) => c.b.z + c.r2)) };
  };
  const footJoints = { left: jointsOf("peE"), right: jointsOf("peD") };
  cones.length = 0;
  cones.push(...keptCones);

  const tips = L.tips;
  const shoulderY = (tips.left.y + tips.right.y) / 2;
  const shoulderSection = sectionAt(shoulderY);
  const o = fit.obtained;
  const r = (c: number) => c / (2 * Math.PI);
  const trunkSupport = torsoSupport(torso);
  return {
    fit,
    sex: fit.sex,
    rest,
    triangles: asset.triangles,
    skinGroups: asset.skinGroups,
    skinWeights: asset.skinWeights,
    spineWeights: asset.spineWeights,
    fingers: asset.fingers,
    joints: J,
    torso,
    head,
    cones,
    solid,
    sections: {
      crotch: sectionAt(L.crotch + 2),
      hip: sectionAt(L.hip),
      waist: sectionAt(L.waist),
      bust: sectionAt(L.bust),
      shoulder: { ...shoulderSection, halfWidth: Math.max(shoulderSection.halfWidth, Math.abs(tips.left.x), Math.abs(tips.right.x)) },
      neck: sectionAt(L.neckBase),
      ...(belly ? { belly: sectionAt(belly.y) } : {}),
    },
    belly,
    conditions,
    shoulderPoints: { left: tips.left, right: tips.right },
    headTop: L.top,
    support: [...trunkSupport, ...ellipsoidSupport(head)],
    headSupport: trunkSupport.length,
    footJoints,
    limbSupport: limbExtremes(rest, dominant),
    legRadii: [r(o.coxa), r(o.joelho), r(o.tornozelo)],
    armRadii: [r(o.braco), r(o.braco) * 0.82, r(o.punho)],
  };
}

/** Ajusta a série de cossenos do raio do tronco em cada seção e monta a tabela fina. */
function torsoProfile(hullAt: (y: number) => [number, number][], bottom: number, top: number): TorsoProfile {
  const K = HARMONICS;
  const ys: number[] = [];
  for (let y = bottom; y < top; y += SECTION_STEP) ys.push(y);
  ys.push(top);
  const fitted = ys.map((y) => {
    const hull = hullAt(y);
    if (hull.length < 3) return { cz: 0, a: new Float64Array(K + 1) };
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [, z] of hull) {
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    const cz = (minZ + maxZ) / 2;
    // Raio do fecho em cada ângulo φ (a partir de +Z, para +X), simétrico (o corpo é).
    const R = new Float64Array(SAMPLES);
    for (let j = 0; j < SAMPLES; j++) {
      const phi = (2 * Math.PI * j) / SAMPLES;
      R[j] = rayHull(hull, 0, cz, Math.sin(phi), Math.cos(phi));
    }
    const sym = R.map((v, j) => Math.max(v, R[(SAMPLES - j) % SAMPLES]!));
    const a = new Float64Array(K + 1);
    for (let k = 0; k <= K; k++) {
      let s = 0;
      for (let j = 0; j < SAMPLES; j++) s += sym[j]! * Math.cos((2 * Math.PI * k * j) / SAMPLES);
      a[k] = (k === 0 ? 1 : 2) * (s / SAMPLES);
    }
    // Sobe a série até cobrir o fecho (no máximo 6 mm: os cantos agudos ficam um pouco de fora).
    let deficit = 0;
    for (let j = 0; j < SAMPLES; j++) {
      let v = 0;
      for (let k = 0; k <= K; k++) v += a[k]! * Math.cos((2 * Math.PI * k * j) / SAMPLES);
      deficit = Math.max(deficit, sym[j]! - v);
    }
    a[0] = a[0]! + Math.min(6, deficit);
    return { cz, a };
  });
  // Suaviza ao longo da altura (a distância dividida pelo gradiente precisa de um raio que muda sem degraus).
  for (let pass = 0; pass < SMOOTH_PASSES; pass++) {
    const prev = fitted.map((f) => ({ cz: f.cz, a: Float64Array.from(f.a) }));
    for (let i = 1; i < fitted.length - 1; i++) {
      fitted[i]!.cz = (prev[i - 1]!.cz + 2 * prev[i]!.cz + prev[i + 1]!.cz) / 4;
      for (let k = 0; k <= K; k++) fitted[i]!.a[k] = (prev[i - 1]!.a[k]! + 2 * prev[i]!.a[k]! + prev[i + 1]!.a[k]!) / 4;
      // O raio médio não encolhe: a roupa não entra no corpo onde ele afina rápido.
      fitted[i]!.a[0] = Math.max(fitted[i]!.a[0]!, prev[i]!.a[0]!);
    }
  }
  const rows = Math.ceil((top - bottom) / TABLE_STEP) + 1;
  const coeffs = new Float64Array(rows * (K + 1));
  const centerZ = new Float64Array(rows);
  for (let r = 0; r < rows; r++) {
    const y = Math.min(top, bottom + r * TABLE_STEP);
    let i = 0;
    while (i < ys.length - 2 && ys[i + 1]! <= y) i++;
    const t = Math.max(0, Math.min(1, (y - ys[i]!) / (ys[i + 1]! - ys[i]! || 1)));
    centerZ[r] = fitted[i]!.cz * (1 - t) + fitted[i + 1]!.cz * t;
    for (let k = 0; k <= K; k++) coeffs[r * (K + 1) + k] = fitted[i]!.a[k]! * (1 - t) + fitted[i + 1]!.a[k]! * t;
  }
  return { bottom, top, coeffs, centerZ, rows };
}

/** Pontos do tronco pela série: a cada 2 cm de altura, 16 ângulos. */
function torsoSupport(tp: TorsoProfile): Vec3[] {
  const K = HARMONICS;
  const out: Vec3[] = [];
  for (let r = 0; r < tp.rows; r += 10) {
    const y = Math.min(tp.top, tp.bottom + r * TABLE_STEP);
    for (let j = 0; j < 16; j++) {
      const phi = (2 * Math.PI * j) / 16;
      let R = 0;
      for (let k = 0; k <= K; k++) R += tp.coeffs[r * (K + 1) + k]! * Math.cos(k * phi);
      out.push({ x: R * Math.sin(phi), y, z: tp.centerZ[r]! + R * Math.cos(phi) });
    }
  }
  return out;
}

/** Em cada membro, o vértice mais longe em 14 direções (eixos e diagonais): onde ele encosta no chão. */
function limbExtremes(rest: Float32Array, dominant: Uint8Array): { group: SkinGroup; p: Vec3 }[] {
  const dirs: Vec3[] = [];
  for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) dirs.push({ x: d[0]!, y: d[1]!, z: d[2]! });
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) dirs.push(unit({ x: sx, y: sy, z: sz }));
  const out: { group: SkinGroup; p: Vec3 }[] = [];
  SKIN_GROUPS.forEach((group, g) => {
    if (group === "tronco") return;
    for (const d of dirs) {
      let best = -1;
      let bv = -Infinity;
      for (let i = 0; i < dominant.length; i++) {
        if (dominant[i] !== g) continue;
        const v = rest[i * 3]! * d.x + rest[i * 3 + 1]! * d.y + rest[i * 3 + 2]! * d.z;
        if (v > bv) {
          bv = v;
          best = i;
        }
      }
      if (best >= 0) out.push({ group, p: vec(rest, best) });
    }
  });
  return out;
}

/** Pontos da cabeça: os seis polos e oito cantos do elipsoide. */
function ellipsoidSupport(e: { c: Vec3; r: Vec3 }): Vec3[] {
  const out: Vec3[] = [];
  for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) out.push({ x: e.c.x + d[0]! * e.r.x, y: e.c.y + d[1]! * e.r.y, z: e.c.z + d[2]! * e.r.z });
  const k = 1 / Math.sqrt(3);
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) out.push({ x: e.c.x + sx * k * e.r.x, y: e.c.y + sy * k * e.r.y, z: e.c.z + sz * k * e.r.z });
  return out;
}

/** Distância do ponto (x0, z0) até o fecho convexo na direção (dx, dz). */
function rayHull(hull: readonly [number, number][], x0: number, z0: number, dx: number, dz: number): number {
  let best = 0;
  for (let i = 0; i < hull.length; i++) {
    const [ax, az] = hull[i]!;
    const [bx, bz] = hull[(i + 1) % hull.length]!;
    const ex = bx - ax;
    const ez = bz - az;
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((ax - x0) * ez - (az - z0) * ex) / den;
    const u = ((ax - x0) * dz - (az - z0) * dx) / den;
    if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9) best = Math.max(best, t);
  }
  return best;
}

// ---------------------------------------------------------------------------
// O corpo numa pose
// ---------------------------------------------------------------------------

export type RealisticOptions = { mesh?: boolean; shift?: number };

/** Monta o corpo realista numa pose (com nome ou por ângulos). Devolve também quanto ele desceu. */
export function buildRealistic(model: RealisticModel, pose: BodyPose | PoseAngles = "em-pe", options: RealisticOptions = {}): { body: Body; shift: number } {
  const asked = typeof pose === "string" ? poseAngles(pose) : pose;
  const out = armsOut(model);
  const angles: PoseAngles = out === 0 ? asked : { ...asked, arms: [openArm(asked.arms[0], out), openArm(asked.arms[1], out)] };
  const J = model.joints;
  const bend = trunkIsStraight(angles.trunk) ? null : bendTrunk(rigOf(model), angles.trunk!);
  const { transforms, posed, toes } = poseTransforms(J, angles, bend, model.footJoints);
  const restAnkle = Math.min(J.tornozeloE.y, J.tornozeloD.y);
  const heelMm = Math.min(HEEL_RANGE[1], Math.max(HEEL_RANGE[0], Number.isFinite(model.conditions.heel) ? model.conditions.heel! : 0));
  const standingAnkles = [((model.conditions.limbs?.leftLeg ?? LIMB_WHOLE) >= 2 ? posed.tornozeloE!.y : Infinity), ((model.conditions.limbs?.rightLeg ?? LIMB_WHOLE) >= 2 ? posed.tornozeloD!.y : Infinity)].filter((y) => Number.isFinite(y));
  const lowestAnkle = standingAnkles.length > 0 ? Math.min(...standingAnkles) : Math.min(posed.tornozeloE!.y, posed.tornozeloD!.y);
  const shift = Number.isFinite(options.shift) ? options.shift! : lowestAnkle - (restAnkle + heelMm);
  const down = (p: Vec3): Vec3 => ({ x: p.x, y: p.y - shift, z: p.z });
  const move = (g: SkinGroup, p: Vec3) => {
    const toe = toes[SKIN_GROUPS.indexOf(g)];
    const t = toe && p.z > toe.from ? toe.t : transforms[SKIN_GROUPS.indexOf(g)]!;
    return down(add(apply(t.r, p), t.t));
  };

  // O tronco, a cabeça e os ombros: parados no corpo reto, com a coluna quando ela dobra.
  const onTrunk = (p: Vec3): Vec3 => down(bend ? bend.toPosed(p) : p);
  const onHead = (p: Vec3): Vec3 => down(bend ? place(bend.parts[4]!, p) : p);
  const onChest = (p: Vec3): Vec3 => down(bend ? place(bend.parts[2]!, p) : p);

  // --- Colisor ---------------------------------------------------------------
  const collider = realisticCollider(
    model.torso,
    shift,
    { c: onHead(model.head.c), r: model.head.r },
    model.solid.map((c) => ({ a: move(c.group, c.a), b: move(c.group, c.b), r1: c.r1, r2: c.r2 })),
    bend,
  );

  const mesh: BodyMesh =
    options.mesh === false
      ? { positions: new Float32Array(0), indices: new Uint32Array(0) }
      : {
          positions: skin(model, transforms, shift, bend, toes),
          indices: Uint32Array.from(keptTriangles(model)),
          cover: realisticCover(model),
          display: legsInsideCollider(model, smoothJoints(model, skin({ ...model, rest: dressedRest(model) }, transforms, shift, bend, toes), transforms, shift, bend, collider), collider),
        };
  const sec = (s: TorsoSection): TorsoSection => ({ ...s, y: s.y - shift });
  const axis = (ids: JointId[], radii: readonly number[]): LegSample[] => ids.map((id, i) => ({ ...down(posed[id]!), r: radii[i]! }));
  const S = model.sections;
  const o = model.fit.obtained;
  const body: Body = {
    kind: "makehuman",
    pose: typeof pose === "string" ? pose : "movimento",
    mesh,
    collider,
    fit: { reading: model.fit.reading, obtained: { busto: o.busto, cintura: o.cintura, quadril: o.quadril, altura: o.altura } },
    landmarks: {
      crotch: sec(S.crotch),
      hip: sec(S.hip),
      waist: sec(S.waist),
      bust: sec(S.bust),
      shoulder: sec(S.shoulder),
      neck: sec(S.neck),
      ...(S.belly ? { belly: sec(S.belly) } : {}),
      shoulderPoints: { left: onChest(model.shoulderPoints.left), right: onChest(model.shoulderPoints.right) },
      legs: { left: axis(["quadrilE", "joelhoE", "tornozeloE"], model.legRadii), right: axis(["quadrilD", "joelhoD", "tornozeloD"], model.legRadii) },
      arms: { left: axis(["ombroE", "cotoveloE", "punhoE"], model.armRadii), right: axis(["ombroD", "cotoveloD", "punhoD"], model.armRadii) },
      headTop: bend ? onHead({ ...model.head.c, y: model.headTop }).y : model.headTop - shift,
    },
    support: [...model.support.map((p, i) => ({ p: i < model.headSupport ? onTrunk(p) : onHead(p), r: 0 })), ...model.limbSupport.filter((s) => model.cones.some((c) => c.group === s.group)).map((s) => ({ p: move(s.group, s.p), r: 0 }))],
    ...(angles.feet ? { feet: feetOf(model, move) } : {}),
    head: {
      neck: onChest(rigOf(model).pivots[3]!),
      head: down(bend ? place(bend.parts[3]!, rigOf(model).pivots[4]!) : rigOf(model).pivots[4]!),
      follow: () => headFollow(model),
    },
    trunk: {
      bent: bend !== null,
      toRest(p) {
        if (!bend) return { x: p.x, y: p.y + shift, z: p.z };
        const out = new Float64Array(6);
        bend.toRest(p.x, p.y + shift, p.z, out);
        return { x: out[0]!, y: out[1]!, z: out[2]! };
      },
      toPosed: onTrunk,
    },
  };
  return { body, shift };
}

/** Os pés guiados, já na pose (sem os cortados). */
function feetOf(model: RealisticModel, move: (g: SkinGroup, p: Vec3) => Vec3): NonNullable<Body["feet"]> {
  return (["left", "right"] as const).flatMap((k) => {
    const joints = model.footJoints[k];
    if (!joints) return [];
    const group: SkinGroup = k === "left" ? "peE" : "peD";
    const ankle = model.joints[k === "left" ? "tornozeloE" : "tornozeloD"];
    const at = (p: Vec3) => move(group, p);
    return [{ ankle: at(ankle), heel: at(joints.heel), ball: at(joints.ball), tip: at({ ...joints.ball, z: joints.tipZ }) }];
  });
}

function headFollow(model: RealisticModel): HeadFollow {
  const rows: [number, number, number][] = [];
  for (let v = 0; v < model.skinGroups.length / 4; v++) {
    let trunk = 0;
    for (let k = 0; k < 4; k++) if (model.skinGroups[v * 4 + k] === 0) trunk += model.skinWeights[v * 4 + k]!;
    const head = trunk * model.spineWeights[v * 5 + 4]!;
    const neck = head + trunk * model.spineWeights[v * 5 + 3]!;
    if (neck > 0.002) rows.push([v, neck, head]);
  }
  return { vertices: Uint32Array.from(rows, (r) => r[0]), neck: Float32Array.from(rows, (r) => r[1]), head: Float32Array.from(rows, (r) => r[2]) };
}

const rigs = new WeakMap<RealisticModel, TrunkRig>();

/** A tabela da coluna deste corpo (uma vez por corpo; só o movimento a usa). */
export function rigOf(model: RealisticModel): TrunkRig {
  const hit = rigs.get(model);
  if (hit) return hit;
  const { joints: J, torso, skinGroups, skinWeights } = model;
  const trunk = SKIN_GROUPS.indexOf("tronco");
  const rig = trunkRig({
    positions: model.rest,
    parts: model.spineWeights,
    share: (v) => {
      let w = 0;
      for (let k = 0; k < 4; k++) if (skinGroups[v * 4 + k] === trunk) w += skinWeights[v * 4 + k]!;
      return w;
    },
    bottom: torso.bottom,
    top: torso.top,
    hips: scale(add(J.quadrilE, J.quadrilD), 0.5),
    neck: J.pescoco,
    head: J.cabeca,
    leg: Math.hypot(...xyz(sub(J.joelhoE, J.quadrilE))) + Math.hypot(...xyz(sub(J.tornozeloE, J.joelhoE))),
    centerZ: (y) => torso.centerZ[Math.min(torso.rows - 1, Math.max(0, Math.round((y - torso.bottom) / TABLE_STEP)))]!,
  });
  rigs.set(model, rig);
  return rig;
}

const kept = new WeakMap<RealisticModel, Uint32Array>();

/**
 * Os triângulos da malha que ficam (os índices): sai o triângulo com dois ou
 * mais vértices de um membro cortado (o grupo de pele mais forte do vértice não
 * tem mais cone). Só depende do modelo, então é feito uma vez: montar o corpo
 * acontece a cada troca de pose do movimento, quase sempre só o colisor.
 */
function keptTriangles(model: RealisticModel): Uint32Array {
  const hit = kept.get(model);
  if (hit) return hit;
  const keptGroups = new Set(model.cones.map((c) => c.group));
  const isCutVertex = (v: number): boolean => {
    let best = 0;
    for (let k = 1; k < 4; k++) if (model.skinWeights[v * 4 + k]! > model.skinWeights[v * 4 + best]!) best = k;
    const g = SKIN_GROUPS[model.skinGroups[v * 4 + best]!]!;
    return g !== "tronco" && !keptGroups.has(g);
  };
  const out: number[] = [];
  for (let t = 0; t < model.triangles.length; t += 3) {
    const a = model.triangles[t]!;
    const b = model.triangles[t + 1]!;
    const c = model.triangles[t + 2]!;
    if (Number(isCutVertex(a)) + Number(isCutVertex(b)) + Number(isCutVertex(c)) >= 2) continue;
    out.push(a, b, c);
  }
  const indices = Uint32Array.from(out);
  kept.set(model, indices);
  return indices;
}

const covers = new WeakMap<RealisticModel, Uint8Array>();

/**
 * Body neutro do corpo realista (Fase 10.4: a captura e o vídeo vão para a cliente): 1 em cada vértice de
 * desenho que ele cobre. No corpo em pé (repouso), pelo grupo de pele: só o tronco (os braços e as coxas
 * ficam de fora pela própria divisão da pele, que faz a cava e a perna do body), da virilha
 * (`BODY_COVER_BELOW` abaixo do gancho) até o decote, a `BODY_COVER_NECKLINE` do caminho do busto à linha
 * do ombro. Aplicado pelo índice, vale em todas as poses.
 */
export function realisticCover(model: RealisticModel): Uint8Array {
  const hit = covers.get(model);
  if (hit) return hit;
  const n = model.rest.length / 3;
  const S = model.sections;
  const low = S.crotch.y - BODY_COVER_BELOW;
  const high = S.bust.y + (S.shoulder.y - S.bust.y) * BODY_COVER_NECKLINE;
  const torso = SKIN_GROUPS.indexOf("tronco");
  const out = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (model.skinWeights[v * 4 + k]! > model.skinWeights[v * 4 + best]!) best = k;
    if (model.skinGroups[v * 4 + best] !== torso) continue;
    const y = model.rest[v * 3 + 1]!;
    if (y >= low && y <= high) out[v] = 1;
  }
  covers.set(model, out);
  return out;
}

const dressed = new WeakMap<RealisticModel, Float32Array>();

/**
 * Posições de desenho em repouso com o body: a pele coberta alisada (Taubin, sem encolher), para o tecido
 * do body não marcar o mamilo, e as mãos relaxadas. Só o desenho; o colisor continua saindo da malha original.
 */
export function dressedRest(model: RealisticModel): Float32Array {
  const hit = dressed.get(model);
  if (hit) return hit;
  const cover = realisticCover(model);
  const neighbors: Set<number>[] = [];
  for (let t = 0; t < model.triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = model.triangles[t + k]!;
      if (!cover[a]) continue;
      (neighbors[a] ??= new Set()).add(model.triangles[t + ((k + 1) % 3)]!).add(model.triangles[t + ((k + 2) % 3)]!);
    }
  }
  const P = Float32Array.from(model.rest);
  const moved: number[] = [];
  for (let v = 0; v < cover.length; v++) if (cover[v] && neighbors[v]) moved.push(v);
  const next = new Float32Array(moved.length * 3);
  const step = (factor: number) => {
    moved.forEach((v, i) => {
      const ns = neighbors[v]!;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (const u of ns) sum += P[u * 3 + c]!;
        next[i * 3 + c] = P[v * 3 + c]! + factor * (sum / ns.size - P[v * 3 + c]!);
      }
    });
    moved.forEach((v, i) => P.set(next.subarray(i * 3, i * 3 + 3), v * 3));
  };
  for (let pass = 0; pass < BODY_SMOOTH_PASSES; pass++) {
    step(0.5);
    step(-0.53);
  }
  // Um pouco para dentro (pela normal), para o body não aparecer pela roupa justa onde ela encosta no corpo.
  const normals = new Float32Array(P.length);
  for (let t = 0; t < model.triangles.length; t += 3) {
    const a = model.triangles[t]!;
    const b = model.triangles[t + 1]!;
    const c = model.triangles[t + 2]!;
    const ux = P[b * 3]! - P[a * 3]!;
    const uy = P[b * 3 + 1]! - P[a * 3 + 1]!;
    const uz = P[b * 3 + 2]! - P[a * 3 + 2]!;
    const wx = P[c * 3]! - P[a * 3]!;
    const wy = P[c * 3 + 1]! - P[a * 3 + 1]!;
    const wz = P[c * 3 + 2]! - P[a * 3 + 2]!;
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    for (const v of [a, b, c]) {
      normals[v * 3] = normals[v * 3]! + nx;
      normals[v * 3 + 1] = normals[v * 3 + 1]! + ny;
      normals[v * 3 + 2] = normals[v * 3 + 2]! + nz;
    }
  }
  // Cheio no meio, diminuindo nas `BODY_INSET_RINGS` voltas de vértices junto à borda (sem degrau no decote).
  const ring = new Uint8Array(cover.length);
  let front = moved.filter((v) => [...neighbors[v]!].some((u) => !cover[u]));
  for (const v of front) ring[v] = 1;
  for (let r = 2; r <= BODY_INSET_RINGS && front.length > 0; r++) {
    const next: number[] = [];
    for (const v of front) {
      for (const u of neighbors[v]!) {
        if (!cover[u] || ring[u] !== 0) continue;
        ring[u] = r;
        next.push(u);
      }
    }
    front = next;
  }
  for (const v of moved) {
    const len = Math.hypot(normals[v * 3]!, normals[v * 3 + 1]!, normals[v * 3 + 2]!);
    if (len < 1e-12) continue;
    const depth = (BODY_INSET * (ring[v] === 0 ? 1 : ring[v]! / (BODY_INSET_RINGS + 1))) / len;
    for (let c = 0; c < 3; c++) P[v * 3 + c] = P[v * 3 + c]! - depth * normals[v * 3 + c]!;
  }
  relaxHands(P, model.fingers, [model.joints.punhoE, model.joints.punhoD]);
  dressed.set(model, P);
  return P;
}

/** As dobras que a pele linear murcha: os dois ossos (o tronco vale o peito no ombro e a bacia no quadril), a junta, a ponta do osso de baixo e até onde a dobra vai (mm). */
const FOLDS: readonly { from: SkinGroup; to: SkinGroup; part?: number; joint: JointId; tip: JointId; reach: number; side?: 1 | -1 }[] = (["E", "D"] as const).flatMap((s) => [
  { from: "tronco", to: `braco${s}`, part: 2, joint: `ombro${s}`, tip: `cotovelo${s}`, reach: 130 } as const,
  { from: `braco${s}`, to: `antebraco${s}`, joint: `cotovelo${s}`, tip: `punho${s}`, reach: 130 } as const,
  { from: "tronco", to: `coxa${s}`, part: 0, joint: `quadril${s}`, tip: `joelho${s}`, reach: 260, side: s === "E" ? 1 : -1 } as const,
  { from: `coxa${s}`, to: `canela${s}`, joint: `joelho${s}`, tip: `tornozelo${s}`, reach: 220 } as const,
]);

const foldSkins = new WeakMap<RealisticModel, { skin: JointSkin; standing: { from: Mat3; to: Mat3 }[] }>();

const foldBones = (transforms: readonly Transform[], bend: TrunkBend | null) =>
  FOLDS.map((f) => ({ from: f.part !== undefined && bend ? bend.parts[f.part]! : transforms[SKIN_GROUPS.indexOf(f.from)]!, to: transforms[SKIN_GROUPS.indexOf(f.to)]! }));

/** Corrige a pele de desenho nas dobras (`joint-skin.ts`), pelo quanto cada uma dobrou contra o corpo em pé. */
function smoothJoints(model: RealisticModel, display: Float32Array, transforms: readonly Transform[], shift: number, bend: TrunkBend | null, collider: Collider): Float32Array {
  const rest = dressedRest(model);
  const turns = (bones: ReturnType<typeof foldBones>) => bones.map((b) => ({ from: b.from.r as Mat3, to: b.to.r as Mat3 }));
  let hit = foldSkins.get(model);
  if (!hit) {
    const weight = (v: number, bone: number) => {
      let w = 0;
      for (let k = 0; k < 4; k++) if (model.skinGroups[v * 4 + k] === bone) w += model.skinWeights[v * 4 + k]!;
      return w;
    };
    const J = model.joints;
    const stand = poseAngles("em-pe");
    const out = armsOut(model);
    // Num corpo maior a dobra também é maior.
    const size = model.legRadii[0]! / FOLD_THIGH;
    hit = {
      skin: jointSkin(
        rest,
        FOLDS.map((f) => ({ from: SKIN_GROUPS.indexOf(f.from), to: SKIN_GROUPS.indexOf(f.to), pivot: J[f.joint], along: unit(sub(J[f.tip], J[f.joint])), reach: f.reach * Math.max(1, size), ...(f.side ? { side: f.side } : {}) })),
        weight,
      ),
      standing: turns(foldBones(poseTransforms(J, out === 0 ? stand : { ...stand, arms: [openArm(stand.arms[0], out), openArm(stand.arms[1], out)] }).transforms, null)),
    };
    foldSkins.set(model, hit);
  }
  const bones = foldBones(transforms, bend);
  const bent = turns(bones).map((now, j) => bendAmount(now, hit.standing[j]!));
  if (bent.every((b) => b === 0)) return display;
  const limbs = transforms.map(dualQuaternion);
  const spine = bend?.parts.map(dualQuaternion);
  const { skin } = hit;
  const blend = (v: number, q: Float64Array) => {
    q.fill(0);
    let first: Float64Array | null = null;
    const put = (d: Float64Array, w: number) => {
      if (w === 0) return;
      first ??= d;
      // O mesmo giro tem dois sinais: todos do lado do primeiro.
      const s = first[0]! * d[0]! + first[1]! * d[1]! + first[2]! * d[2]! + first[3]! * d[3]! < 0 ? -w : w;
      for (let c = 0; c < 8; c++) q[c] = q[c]! + s * d[c]!;
    };
    for (let k = 0; k < 4; k++) {
      const w = model.skinWeights[v * 4 + k]!;
      const group = model.skinGroups[v * 4 + k]!;
      if (w === 0) continue;
      if (group === 0 && spine) spine.forEach((d, j) => put(d, w * model.spineWeights[v * 5 + j]!));
      else put(limbs[group]!, w);
    }
  };
  const linear = display.slice();
  fixJoints(skin, rest, display, bent, (f) => bones[skin.folds.indexOf(f)]!, blend, shift);
  keepInside(linear, display, (x, y, z) => collider.query(x, y, z).distance, LEG_DISPLAY_OUT);
  return display;
}

/** Raio da coxa (mm) do corpo M: o alcance das dobras foi escolhido nele. */
const FOLD_THIGH = 95;

/** O body desce até esse tanto abaixo do gancho (mm) e sobe até essa fração do busto à linha do ombro. */
export const BODY_COVER_BELOW = 15;
export const BODY_COVER_NECKLINE = 0.45;
/** Passadas de alisamento do body (cada uma encolhe e devolve: Taubin, λ 0,5 e μ −0,53). */
export const BODY_SMOOTH_PASSES = 12;
/**
 * O body fica até esse tanto (mm) para dentro da pele, só no desenho: onde a roupa justa encosta (o alto do
 * busto), a pele passa alguns mm da roupa simulada e, escura, apareceria como um ponto.
 */
export const BODY_INSET = 6;
export const BODY_INSET_RINGS = 3;

/**
 * Transformação rígida de cada grupo de pele na pose, e as articulações no lugar (sem a descida). Com a coluna
 * dobrada, o quadril vai com a bacia e o ombro com o peito, e o membro parte do giro deles; a direção do membro
 * continua a do clipe, medida no rumo da bacia.
 */
function poseTransforms(J: Record<JointId, Vec3>, angles: PoseAngles, bend: TrunkBend | null = null, footJoints?: RealisticModel["footJoints"]): { transforms: Transform[]; posed: Partial<Record<JointId, Vec3>>; toes: Toes } {
  const toes: Toes = {};
  const transforms = new Array<Transform>(SKIN_GROUPS.length);
  const identity: Transform = { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: { x: 0, y: 0, z: 0 } };
  transforms.fill(identity);
  const set = (g: SkinGroup, t: Transform) => (transforms[SKIN_GROUPS.indexOf(g)] = t);
  /** Gira em volta de `pivot` (no repouso) e leva o pivô a `to`. */
  const about = (r: Mat3, pivot: Vec3, to: Vec3): Transform => ({ r, t: sub(to, apply(r, pivot)) });
  const posed: Partial<Record<JointId, Vec3>> = {};
  const aim = (d: Vec3): Vec3 => (bend ? apply(bend.heading as Mat3, d) : d);
  /** Leva o membro da direção em repouso à do clipe, a partir do giro da parte do tronco em que ele se prende. */
  const lead = (from: Vec3, to: Vec3, part: number): Mat3 => {
    if (!bend) return arc(from, to);
    const r = bend.parts[part]!.r as Mat3;
    return mul(arc(apply(r, from), aim(to)), r);
  };
  ([1, -1] as const).forEach((side, k) => {
    const s = side === 1 ? "E" : "D";
    const arm = angles.arms[k]!;
    const sh = J[`ombro${s}`];
    const el = J[`cotovelo${s}`];
    const wr = J[`punho${s}`];
    const shP = bend ? place(bend.parts[2]!, sh) : sh;
    const rU = lead(unit(sub(el, sh)), limbDirection(side, arm.abduction, arm.flexion), 2);
    const elP = add(shP, apply(rU, sub(el, sh)));
    const rF = mul(arc(apply(rU, unit(sub(wr, el))), aim(limbDirection(side, arm.abduction, arm.flexion + arm.elbow))), rU);
    const wrP = add(elP, apply(rF, sub(wr, el)));
    set(`braco${s}`, about(rU, sh, shP));
    set(`antebraco${s}`, about(rF, el, elP));
    set(`mao${s}`, about(rF, el, elP));
    posed[`ombro${s}`] = shP;
    posed[`cotovelo${s}`] = elP;
    posed[`punho${s}`] = wrP;

    const leg = angles.legs[k]!;
    const hip = J[`quadril${s}`];
    const kn = J[`joelho${s}`];
    const an = J[`tornozelo${s}`];
    const hipP = bend ? place(bend.parts[0]!, hip) : hip;
    const path = angles.feet?.[k];
    const step = path ? footStep(path, side, hip, kn, an, footJoints?.[side === 1 ? "left" : "right"] ?? null) : null;
    const guided = step ? legTo(hipP, step.ankle, norm(sub(kn, hip)), norm(sub(an, kn)), side, step.kneeTurn) : null;
    const towards = (to: Vec3, from: Vec3, part: Mat3): Mat3 => mul(arc(apply(part, from), to), part);
    const rT = guided ? towards(guided.thigh, unit(sub(kn, hip)), (bend ? bend.parts[0]!.r : identity.r) as Mat3) : lead(unit(sub(kn, hip)), limbDirection(side, leg.abduction, leg.flexion), 0);
    const knP = add(hipP, apply(rT, sub(kn, hip)));
    const rS = guided ? towards(guided.shin, unit(sub(an, kn)), rT) : mul(arc(apply(rT, unit(sub(an, kn))), aim(limbDirection(side, leg.abduction, leg.flexion - leg.knee))), rT);
    const anP = add(knP, apply(rS, sub(an, kn)));
    set(`coxa${s}`, about(rT, hip, hipP));
    set(`canela${s}`, about(rS, kn, knP));
    // Sem o caminho do pé, ele fica plano (como no manequim): só acompanha o tornozelo.
    const rP = step ? step.turn : identity.r;
    const foot = about(rP, an, anP);
    set(`pe${s}`, foot);
    if (step?.ball) {
      const at = add(apply(foot.r, step.ball), foot.t);
      toes[SKIN_GROUPS.indexOf(`pe${s}`)] = { from: step.ball.z + 1, bend: step.ball.z, t: about(step.toeTurn, step.ball, at) };
    }
    posed[`quadril${s}`] = hipP;
    posed[`joelho${s}`] = knP;
    posed[`tornozelo${s}`] = anP;
  });
  return { transforms, posed, toes };
}

/** Os dedos de cada pé (pelo grupo de pele): dobram na planta da frente, em z = `bend` no repouso. */
type Toes = { [group: number]: { from: number; bend: number; t: Transform } };
/** A dobra dos dedos se espalha por esse tanto antes e depois da junta (mm). */
const TOE_BLEND = 14;

/** Inclina para a frente e para trás: `deg` > 0 = a ponta para cima. */
function tilt(deg: number): Mat3 {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return [1, 0, 0, 0, c, s, 0, -s, c];
}

/** Vira para a esquerda, em volta do eixo vertical. */
function turnY(deg: number): Mat3 {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return [c, 0, s, 0, 1, 0, -s, 0, c];
}

const norm = (a: Vec3) => Math.hypot(a.x, a.y, a.z);

/**
 * Onde o tornozelo fica para o pé seguir o caminho pedido: com a ponta para cima o pé rola no calcanhar; com o
 * calcanhar no alto, gira na planta da frente, que não sai do lugar.
 */
function footStep(path: FootPath, side: 1 | -1, hip: Vec3, knee: Vec3, ankle: Vec3, joints: FootJoints | null) {
  const leg = norm(sub(knee, hip)) + norm(sub(ankle, knee));
  const stand = poseAngles("em-pe").legs[0];
  const down = add(hip, scale(limbDirection(side, stand.abduction, stand.flexion), leg));
  const orbit = path.orbit ?? 0;
  const heading = orbit + (path.yaw ?? 0);
  const facing = turnY(heading);
  const kneeTurn = heading * KNEE_FOLLOWS + side * (path.knee ?? 0);
  const at = apply(turnY(orbit), { x: down.x * path.x, y: down.y + (path.y * leg) / 100, z: down.z + (path.z * leg) / 100 });
  const turn = mul(facing, tilt(path.pitch));
  const toeTurn = mul(facing, tilt(path.toe));
  if (!joints) return { ankle: at, turn, toeTurn, ball: null, kneeTurn };
  const pivot = path.pitch > 0 ? joints.heel : joints.ball;
  const from = sub(ankle, pivot);
  const roll = path.pitch > 0 ? (joints.heelRadius * path.pitch * Math.PI) / 180 : 0;
  const moved = sub(apply(tilt(path.pitch), from), from);
  return { ankle: add(at, apply(facing, { ...moved, z: moved.z - roll })), turn, toeTurn, ball: joints.ball, kneeTurn };
}

/** Quanto o joelho aponta para fora, contra a frente. */
const KNEE_OUT = 0.08;
/** Quanto o joelho acompanha o rumo do pé, contra o da bacia. */
const KNEE_FOLLOWS = 0.7;
/** O pé longe demais: a perna estica até aqui (do comprimento dela) e o pé não chega. O caminho da caminhada nunca pede isso (teste em `gait.test.ts`). */
const LEG_REACH = 1;

/** Direções da coxa e da canela para o tornozelo chegar em `ankle`, com o joelho para a frente. */
function legTo(hip: Vec3, ankle: Vec3, thigh: number, shin: number, side: 1 | -1, knee: number): { thigh: Vec3; shin: Vec3 } {
  const to = sub(ankle, hip);
  const far = Math.min(norm(to), (thigh + shin) * LEG_REACH);
  const along = unit(to);
  const pole = apply(turnY(knee), { x: side * KNEE_OUT, y: 0, z: 1 });
  const ahead = unit(sub(pole, scale(along, dot(pole, along))));
  const cos = (thigh * thigh + far * far - shin * shin) / (2 * thigh * far);
  const upper = add(scale(along, cos), scale(ahead, Math.sqrt(Math.max(0, 1 - cos * cos))));
  return { thigh: upper, shin: unit(sub(scale(along, far), scale(upper, thigh))) };
}

/**
 * O pé coberto pela calça (calcanhar e tornozelo) também é recolhido; os dedos e a planta da frente ficam
 * como são. Em repouso, a partir da articulação do tornozelo: inteiro até `FOOT_TUCK_FROM` mm à frente dela,
 * nada a partir de `FOOT_TUCK_TO`.
 */
const FOOT_TUCK_FROM = 15;
const FOOT_TUCK_TO = 70;

/** Quanto a pele desenhada da perna pode ficar fora do colisor (mm); a roupa é desenhada uns 4 mm para fora. */
const LEG_DISPLAY_OUT = 1;

/**
 * Só o desenho: recolhe até o colisor a pele das coxas, das canelas e do calcanhar que passa
 * dele (o cone é reto e a perna é curva: sobravam até ~20 mm num plus, e a
 * coxa aparecia através da saia justa). A simulação não muda.
 */
function legsInsideCollider(model: RealisticModel, display: Float32Array, collider: Collider): Float32Array {
  const legs = new Set((["coxaE", "canelaE", "coxaD", "canelaD"] as const).map((g) => SKIN_GROUPS.indexOf(g)));
  const kept = new Set(model.cones.map((c) => SKIN_GROUPS.indexOf(c.group)));
  const feet = new Map([
    [SKIN_GROUPS.indexOf("peE"), model.joints.tornozeloE.z],
    [SKIN_GROUPS.indexOf("peD"), model.joints.tornozeloD.z],
  ]);
  for (let v = 0; v < display.length / 3; v++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (model.skinWeights[v * 4 + k]! > model.skinWeights[v * 4 + best]!) best = k;
    const g = model.skinGroups[v * 4 + best]!;
    const ankle = feet.get(g);
    if ((!legs.has(g) && ankle === undefined) || !kept.has(g)) continue;
    const t = ankle === undefined ? 0 : (model.rest[v * 3 + 2]! - ankle - FOOT_TUCK_FROM) / (FOOT_TUCK_TO - FOOT_TUCK_FROM);
    if (t >= 1) continue;
    const share = t <= 0 ? 1 : 1 - t * t * (3 - 2 * t);
    // Duas vezes: longe da superfície a distância é uma estimativa.
    for (let pass = 0; pass < 2; pass++) {
      const { distance, normal } = collider.query(display[v * 3]!, display[v * 3 + 1]!, display[v * 3 + 2]!);
      const back = Math.min(30, distance - LEG_DISPLAY_OUT) * share;
      if (back <= 0) break;
      display[v * 3] = display[v * 3]! - normal.x * back;
      display[v * 3 + 1] = display[v * 3 + 1]! - normal.y * back;
      display[v * 3 + 2] = display[v * 3 + 2]! - normal.z * back;
    }
  }
  return display;
}

const openArm = (arm: PoseAngles["arms"][number], deg: number) => ({ ...arm, abduction: arm.abduction + deg });

/** Espaço mínimo entre a mão ou o antebraço e o quadril em pé, para o tecido passar (mm). Corpo com mais que isso não muda. */
const ARM_ROOM = 12;
const ARMS_OUT_MAX = 30;
const armsOuts = new WeakMap<RealisticModel, number>();

/**
 * Quantos graus os braços abrem a mais neste corpo, em toda pose e no
 * movimento. Num quadril largo a mão da pose em pé entra na carne, e a saia ou
 * a calça ficava presa entre os dois (o tecido até 20 mm dentro do corpo e a
 * costura aberta). Medido em pé, grau a grau, contra o tronco e as coxas.
 */
export function armsOut(model: RealisticModel): number {
  const hit = armsOuts.get(model);
  if (hit !== undefined) return hit;
  let deg = 0;
  while (deg < ARMS_OUT_MAX && armRoom(model, deg) < ARM_ROOM) deg++;
  armsOuts.set(model, deg);
  return deg;
}

/** Folga (mm) entre os antebraços e as mãos e o tronco e as coxas, em pé com os braços `deg` graus mais abertos. */
export function armRoom(model: RealisticModel, deg: number): number {
  const stand = poseAngles("em-pe");
  const { transforms } = poseTransforms(model.joints, { ...stand, arms: [openArm(stand.arms[0], deg), openArm(stand.arms[1], deg)] });
  const torso = torsoDistance(model.torso, 0);
  const at = newContact();
  const cones = model.cones.map((c) => {
    const t = transforms[SKIN_GROUPS.indexOf(c.group)]!;
    return { ...c, a: add(apply(t.r, c.a), t.t), b: add(apply(t.r, c.b), t.t) };
  });
  const thighs = cones.filter((c) => c.group === "coxaE" || c.group === "coxaD");
  let room = Infinity;
  for (const c of cones) {
    if (!/^(antebraco|mao)/.test(c.group)) continue;
    for (let k = 0; k <= 8; k++) {
      const p = add(c.a, scale(sub(c.b, c.a), k / 8));
      const r = c.r1 + (c.r2 - c.r1) * (k / 8);
      torso(p.x, p.y, p.z, at);
      room = Math.min(room, at.distance - r, ...thighs.map((h) => sdRoundCone(p, h.a, h.b, h.r1, h.r2) - r));
    }
  }
  return room;
}

/** O corpo realista como montador de corpo do movimento (`createMotionRun`, `posedWith`). */
export function realisticBuilder(model: RealisticModel): (pose: PoseAngles, options: RealisticOptions) => { body: Body; shift: number } {
  return (pose, options) => buildRealistic(model, pose, options);
}

/** O corpo realista ajustado às medidas, na pose: atalho de realisticModel + buildRealistic. */
export function createRealisticBody(
  asset: MakeHumanAsset,
  table: Record<string, number>,
  pose: BodyPose | PoseAngles = "em-pe",
  overrides: BodyOverrides = {},
  options: RealisticOptions & { sex?: BodySex; conditions?: BodyConditions } = {},
): Body {
  return buildRealistic(realisticModel(asset, table, overrides, options.sex, options.conditions ?? {}), pose, options).body;
}

/** Pele linear: cada vértice vai pela média dos grupos, com os pesos. Com `bend`, o tronco se reparte pela coluna. */
function skin(model: Pick<RealisticModel, "rest" | "skinGroups" | "skinWeights"> & Partial<Pick<RealisticModel, "spineWeights">>, transforms: Transform[], shift: number, bend: TrunkBend | null = null, toes: Toes = {}): Float32Array {
  const spine = bend ? model.spineWeights : undefined;
  const P = model.rest;
  const out = new Float32Array(P.length);
  const n = P.length / 3;
  for (let i = 0; i < n; i++) {
    const x = P[i * 3]!;
    const y = P[i * 3 + 1]!;
    const z = P[i * 3 + 2]!;
    let ox = 0;
    let oy = 0;
    let oz = 0;
    for (let k = 0; k < 4; k++) {
      const w = model.skinWeights[i * 4 + k]!;
      if (w === 0) continue;
      const group = model.skinGroups[i * 4 + k]!;
      if (spine && group === 0) {
        for (let j = 0; j < bend!.parts.length; j++) {
          const s = w * spine[i * 5 + j]!;
          if (s === 0) continue;
          const { r, t } = bend!.parts[j]!;
          ox += s * (r[0] * x + r[1] * y + r[2] * z + t.x);
          oy += s * (r[3] * x + r[4] * y + r[5] * z + t.y);
          oz += s * (r[6] * x + r[7] * y + r[8] * z + t.z);
        }
        continue;
      }
      const toe = toes[group];
      if (toe && z > toe.bend - TOE_BLEND) {
        // A dobra dos dedos: parte do pé, parte dos dedos.
        const u = Math.min(1, (z - toe.bend + TOE_BLEND) / (2 * TOE_BLEND));
        const s = u * u * (3 - 2 * u);
        const { r: a, t: b } = transforms[group]!;
        const { r: c, t: d } = toe.t;
        ox += w * ((1 - s) * (a[0] * x + a[1] * y + a[2] * z + b.x) + s * (c[0] * x + c[1] * y + c[2] * z + d.x));
        oy += w * ((1 - s) * (a[3] * x + a[4] * y + a[5] * z + b.y) + s * (c[3] * x + c[4] * y + c[5] * z + d.y));
        oz += w * ((1 - s) * (a[6] * x + a[7] * y + a[8] * z + b.z) + s * (c[6] * x + c[7] * y + c[8] * z + d.z));
        continue;
      }
      const { r, t } = transforms[group]!;
      ox += w * (r[0] * x + r[1] * y + r[2] * z + t.x);
      oy += w * (r[3] * x + r[4] * y + r[5] * z + t.y);
      oz += w * (r[6] * x + r[7] * y + r[8] * z + t.z);
    }
    out[i * 3] = ox;
    out[i * 3 + 1] = oy - shift;
    out[i * 3 + 2] = oz;
  }
  return out;
}

// --- Vetores e rotações --------------------------------------------------------

const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const xyz = (a: Vec3): [number, number, number] => [a.x, a.y, a.z];
const vec = (P: Float32Array, i: number): Vec3 => ({ x: P[i * 3]!, y: P[i * 3 + 1]!, z: P[i * 3 + 2]! });
function unit(a: Vec3): Vec3 {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}
const apply = (m: Mat3, v: Vec3): Vec3 => ({
  x: m[0] * v.x + m[1] * v.y + m[2] * v.z,
  y: m[3] * v.x + m[4] * v.y + m[5] * v.z,
  z: m[6] * v.x + m[7] * v.y + m[8] * v.z,
});
function mul(a: Mat3, b: Mat3): Mat3 {
  const o: number[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!);
  return o as unknown as Mat3;
}

/** Menor rotação que leva a direção unitária `from` até `to` (Rodrigues). */
function arc(from: Vec3, to: Vec3): Mat3 {
  const c = dot(from, to);
  const v = { x: from.y * to.z - from.z * to.y, y: from.z * to.x - from.x * to.z, z: from.x * to.y - from.y * to.x };
  if (c < -0.999999) {
    // Meia volta: em volta de um eixo perpendicular qualquer.
    const axis = unit(Math.abs(from.x) < 0.9 ? { x: 0, y: -from.z, z: from.y } : { x: -from.y, y: from.x, z: 0 });
    return [2 * axis.x * axis.x - 1, 2 * axis.x * axis.y, 2 * axis.x * axis.z, 2 * axis.y * axis.x, 2 * axis.y * axis.y - 1, 2 * axis.y * axis.z, 2 * axis.z * axis.x, 2 * axis.z * axis.y, 2 * axis.z * axis.z - 1];
  }
  const k = 1 / (1 + c);
  return [
    c + v.x * v.x * k, v.x * v.y * k - v.z, v.x * v.z * k + v.y,
    v.y * v.x * k + v.z, c + v.y * v.y * k, v.y * v.z * k - v.x,
    v.z * v.x * k - v.y, v.z * v.y * k + v.x, c + v.z * v.z * k,
  ];
}

/** A mesma direção do membro do manequim: pendurado, aberto para o lado e levado para a frente. */
function limbDirection(side: 1 | -1, abductionDeg: number, flexionDeg: number): Vec3 {
  const a = abductionDeg * RAD;
  const f = flexionDeg * RAD;
  const x = side * Math.sin(a);
  const y = -Math.cos(a);
  return { x, y: y * Math.cos(f), z: -y * Math.sin(f) };
}
