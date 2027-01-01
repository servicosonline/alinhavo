import { queryContact, type Collider, type Vec3 } from "../collider";
import { hypot3 } from "../hypot";
import { CAPTURE_HZ, CAPTURED } from "./motion-data";
import { buildMannequin, poseAngles, type ArmPose, type BodyConditions, type BodyOverrides, type LegPose, type PoseAngles } from "./mannequin";
import { FOOT_STANDING, STRIDE, type FootPath } from "./gait";
import { TRUNK_PARTS, type TrunkAngles, type TrunkPose } from "./trunk";
import type { Body } from "./types";
import { danceBody, lieBody, sitBody, squatBody, waveBody } from "./moves";
import { WALK_FRAMES, WALK_HZ, runTrunk, walkPose } from "./walk-cycle";

/**
 * Movimento na Prova (Fase 7): o corpo anda, corre, dança, acena, senta,
 * agacha e deita. Cada movimento é um clipe de quadros-chave (ângulos das
 * articulações e o giro do corpo inteiro). Desde o M3, andar, correr,
 * dançar, acenar e agachar vêm de captura de movimento da CMU
 * (`motion-data.ts`, gerado por `scripts/cmu-convert.mts`; o andar é uma passada periódica, `walk-cycle.ts`); sentar e deitar
 * continuam escritos aqui (o sentar capturado é num banquinho alto, com os
 * pés embaixo do assento; no deitar a pessoa ajoelha). A coluna e os pés do
 * corpo realista vêm de `moves.ts` (`MotionClip.body`); o manequim não os lê. Todo clipe
 * começa e termina na pose em pé, a mesma em que a roupa assenta antes de o
 * movimento começar.
 *
 * Unidades: graus, mm e s. Coordenadas do corpo (Y para cima, chão em 0,
 * frente em +Z, esquerda em +X).
 */

export type MotionId = "andar" | "correr" | "dancar" | "acenar" | "sentar" | "agachar" | "deitar";

/**
 * O corpo inteiro: giro em volta do eixo vertical (`yaw`, vira para a
 * esquerda), inclinação para trás (`pitch`, 90 = deitado de costas) e para o
 * lado (`roll`), e o deslocamento no chão (`x`, `z`). A altura sai sozinha:
 * o corpo nunca entra no chão.
 */
export type RootPose = { yaw: number; pitch: number; roll: number; x: number; z: number };

export type MotionPose = PoseAngles & { root: RootPose };

export type MotionClip = {
  id: MotionId;
  name: string;
  hint: string;
  /** Quadros-chave em ordem de tempo; o primeiro em 0 e o último no fim do clipe, os dois em pé. */
  keys: readonly { t: number; pose: MotionPose }[];
  /** Assento (sentar): o banco aparece quando o quadril chega nele. */
  seat?: boolean;
  /** Clipe rápido: mais subpassos de simulação, para o tecido não atravessar um membro. */
  fast?: boolean;
  /**
   * No lugar (andar, correr, dançar, acenar): o tronco fica na altura de em pé e
   * o pé sai do chão na passada. Sem isso, o corpo desceria até o pé mais baixo
   * a cada passo, e o tronco subindo e descendo chacoalhava a roupa para baixo.
   */
  inPlace?: boolean;
  /**
   * O trecho (s) que toca em volta: a pose em `to` é a mesma de `from`. O que
   * vem antes (sair de em pé e as passadas em que a roupa entra no ritmo) e
   * depois (voltar a em pé) é simulado, mas não aparece no looping. Antes de
   * `from` há pelo menos um ciclo igual, de onde sai a emenda da roupa.
   * Sem ele, toca o clipe inteiro.
   */
  loop?: { from: number; to: number };
  /**
   * Velocidade da passada como ela toca na tela, em comprimentos de perna por
   * segundo: a do pé de apoio indo para trás. O corpo não sai do lugar, então é
   * ela que dá o ar de frente (`headwind`). Sem ela, o ar fica parado.
   */
  pace?: number;
  /** A cabeça olha em volta enquanto o trecho toca (só no desenho; o corpo realista). */
  look?: boolean;
  /**
   * A coluna e os pés dos clipes escritos à mão, num instante (só o corpo realista os lê). Fora dos quadros-chave de
   * propósito: assim os membros, e com eles o manequim, passam pelos mesmos ângulos de antes, número a número.
   */
  body?: (t: number, pose: MotionPose) => Pick<PoseAngles, "trunk" | "feet">;
};

const ROOT: RootPose = { yaw: 0, pitch: 0, roll: 0, x: 0, z: 0 };
const REST = poseAngles("em-pe");
const arm = (abduction: number, flexion: number, elbow: number): ArmPose => ({ abduction, flexion, elbow });
const leg = (abduction: number, flexion: number, knee: number): LegPose => ({ abduction, flexion, knee });

/** A pose em pé, com o que mudar por cima (esquerda primeiro). */
function pose(change: { arms?: [ArmPose?, ArmPose?]; legs?: [LegPose?, LegPose?]; root?: Partial<RootPose>; trunk?: TrunkPose; feet?: readonly [FootPath, FootPath] } = {}): MotionPose {
  return {
    arms: [change.arms?.[0] ?? REST.arms[0], change.arms?.[1] ?? REST.arms[1]],
    legs: [change.legs?.[0] ?? REST.legs[0], change.legs?.[1] ?? REST.legs[1]],
    root: { ...ROOT, ...change.root },
    ...(change.trunk ? { trunk: change.trunk } : {}),
    ...(change.feet ? { feet: change.feet } : {}),
  };
}

/** Tempo (s) de ir da pose em pé à primeira pose capturada, e da última de volta. */
export const CAPTURE_BLEND = 0.5;

/**
 * Quadros-chave de um clipe capturado: em pé, a captura a `CAPTURE_HZ` e em pé
 * de novo. A ordem dos números é a de `motion-data.ts`. O corpo não anda no chão (x e z em 0).
 */
function captured(id: MotionId, body?: (key: number, yaw: number) => Pick<PoseAngles, "trunk" | "feet">): { t: number; pose: MotionPose }[] {
  const frames = CAPTURED[id];
  if (!frames) throw new Error(`movimento sem captura: ${id}`);
  const out: { t: number; pose: MotionPose }[] = [{ t: 0, pose: pose() }];
  frames.forEach((v, i) => {
    out.push({
      t: CAPTURE_BLEND + i / CAPTURE_HZ,
      pose: pose({
        arms: [arm(v[0]!, v[1]!, v[2]!), arm(v[3]!, v[4]!, v[5]!)],
        legs: [leg(v[6]!, v[7]!, v[8]!), leg(v[9]!, v[10]!, v[11]!)],
        root: { yaw: v[12]!, pitch: v[13]!, roll: v[14]! },
        ...body?.(i, v[12]!),
      }),
    });
  });
  out.push({ t: out.at(-1)!.t + CAPTURE_BLEND, pose: pose() });
  return out;
}

/** Passadas do andar: as primeiras põem a roupa no ritmo, a última é a que toca em volta. */
const WALK_CYCLES = 3;
/** Quadro da passada em que o andar começa: o mais perto da pose em pé (pernas e braços). */
const WALK_START = (() => {
  const far = (i: number) => {
    const { left, right } = walkPose(i);
    return [left, right].reduce((acc, s) => acc + s.leg.flexion ** 2 + s.leg.knee ** 2 + s.arm.flexion ** 2, 0);
  };
  let best = 0;
  for (let i = 1; i < WALK_FRAMES; i++) if (far(i) < far(best)) best = i;
  return best;
})();

function walking(): { keys: { t: number; pose: MotionPose }[]; loop: { from: number; to: number } } {
  const keys: { t: number; pose: MotionPose }[] = [{ t: 0, pose: pose() }];
  const time = (i: number) => CAPTURE_BLEND + i / WALK_HZ;
  const total = WALK_CYCLES * WALK_FRAMES;
  for (let i = 0; i <= total; i++) {
    const { left, right, trunk, feet } = walkPose(WALK_START + i);
    keys.push({ t: time(i), pose: pose({ arms: [left.arm, right.arm], legs: [left.leg, right.leg], trunk, feet }) });
  }
  keys.push({ t: time(total) + CAPTURE_BLEND, pose: pose() });
  return { keys, loop: { from: time(total - WALK_FRAMES), to: time(total) } };
}

/**
 * A passada do correr, medida no próprio clipe (mediana do pé perto do chão, nos
 * dois corpos; conferida em `air.test.ts`). O clipe toca em cerca do dobro
 * da velocidade da pessoa gravada, e o ar acompanha o que se vê.
 */
const RUN_PACE = 3.9;

/**
 * O ar de frente do clipe no instante `t`, em comprimentos de perna por segundo:
 * entra e sai aos poucos, nos mesmos trechos em que o corpo sai de em pé e volta,
 * e fica constante nas passadas que o looping mistura.
 */
export function headwind(clip: MotionClip, t: number): number {
  if (!clip.pace) return 0;
  const u = Math.min(1, Math.max(0, Math.min(t, motionDuration(clip) - t) / CAPTURE_BLEND));
  return clip.pace * u * u * (3 - 2 * u);
}

// Escritos à mão. Sentar numa cadeira (quadril e joelho a 90°) e deitar (inclina para trás com o corpo inteiro reto).
const seated = pose({ arms: [arm(14, 35, 60), arm(14, 35, 60)], legs: [leg(4, 90, 90), leg(4, 90, 90)] });
const lying = pose({ arms: [arm(12, 0, 10), arm(12, 0, 10)], root: { pitch: 90 } });

export const MOTIONS: readonly MotionClip[] = [
  // A passada capturada dobra o joelho mais rápido que a escrita à mão: com os subpassos de sempre a barra atravessava a canela.
  { id: "andar", name: "Andar", hint: "Caminha no lugar: a roupa na passada", ...walking(), fast: true, inPlace: true, look: true, pace: STRIDE / 100 / (WALK_FRAMES / WALK_HZ) },
  { id: "correr", name: "Correr", hint: "Corre no lugar: passadas grandes", keys: captured("correr", (i) => ({ trunk: runTrunk(i / CAPTURE_HZ) })), fast: true, inPlace: true, pace: RUN_PACE },
  { id: "dancar", name: "Dançar", hint: "Gira o quadril e mexe os braços", keys: captured("dancar", danceBody), fast: true, inPlace: true },
  { id: "acenar", name: "Acenar", hint: "O braço direito para cima, acenando", keys: captured("acenar", waveBody), inPlace: true },
  {
    id: "sentar",
    name: "Sentar",
    hint: "Senta num banco e levanta",
    seat: true,
    body: sitBody,
    keys: [
      { t: 0, pose: pose() },
      { t: 1.4, pose: seated },
      { t: 2.8, pose: seated },
      { t: 4.2, pose: pose() },
    ],
  },
  { id: "agachar", name: "Agachar", hint: "Agacha e levanta", keys: captured("agachar", squatBody) },
  {
    id: "deitar",
    name: "Deitar",
    hint: "Inclina para trás até deitar de costas e levanta",
    body: lieBody,
    keys: [
      { t: 0, pose: pose() },
      { t: 2, pose: lying },
      { t: 3.5, pose: lying },
      { t: 5.5, pose: pose() },
    ],
  },
];

export const motionClip = (id: MotionId): MotionClip => MOTIONS.find((m) => m.id === id)!;

/** Duração do clipe, em s. */
export const motionDuration = (clip: MotionClip) => clip.keys.at(-1)!.t;

// ---------------------------------------------------------------------------
// Pose no tempo
// ---------------------------------------------------------------------------

/** O que o clipe tem além dos membros, em algum quadro: a coluna e o caminho dos pés. */
type Extras = { spine: boolean; feet: boolean };
const extrasOf = (poses: readonly MotionPose[]): Extras => ({ spine: poses.some((p) => p.trunk), feet: poses.some((p) => p.feet) });

/** Os números da pose. O que o clipe tem e esta pose não vai como em pé: o tronco reto e os pés no lugar. */
function flatten(p: MotionPose, { spine, feet }: Extras = extrasOf([p])): number[] {
  const out: number[] = [];
  for (const a of p.arms) out.push(a.abduction, a.flexion, a.elbow);
  for (const l of p.legs) out.push(l.abduction, l.flexion, l.knee);
  out.push(p.root.yaw, p.root.pitch, p.root.roll, p.root.x, p.root.z);
  const t = p.trunk;
  if (t) {
    for (const k of TRUNK_PARTS) out.push(t[k].yaw, t[k].pitch, t[k].roll);
    out.push(t.sway.x, t.sway.y, t.sway.z);
  } else if (spine) for (let i = 0; i < SPINE_NUMBERS; i++) out.push(0);
  if (feet) for (const f of p.feet ?? [FOOT_STANDING, FOOT_STANDING]) out.push(f.x, f.y, f.z, f.pitch, f.toe, f.yaw ?? 0, f.orbit ?? 0, f.knee ?? 0);
  return out;
}

/** Quantos números a coluna ocupa em `flatten`: três giros por parte e o deslocamento. */
const SPINE_NUMBERS = TRUNK_PARTS.length * 3 + 3;

/** Lê a coluna de `SPINE_NUMBERS` números a partir de `i`, na ordem de `flatten`. */
function readTrunk(v: readonly number[], i: number): TrunkPose {
  const turn = (k: number): TrunkAngles => ({ yaw: v[i + k * 3]!, pitch: v[i + k * 3 + 1]!, roll: v[i + k * 3 + 2]! });
  return { pelvis: turn(0), waist: turn(1), chest: turn(2), neck: turn(3), head: turn(4), sway: { x: v[i + 15]!, y: v[i + 16]!, z: v[i + 17]! } };
}

function unflatten(v: readonly number[], { spine, feet }: Extras): MotionPose {
  const a = (i: number) => arm(v[i]!, v[i + 1]!, v[i + 2]!);
  const l = (i: number) => leg(v[i]!, v[i + 1]!, v[i + 2]!);
  const at = spine ? 17 + SPINE_NUMBERS : 17;
  const f = (i: number): FootPath => ({ x: v[i]!, y: v[i + 1]!, z: v[i + 2]!, pitch: v[i + 3]!, toe: v[i + 4]!, yaw: v[i + 5]!, orbit: v[i + 6]!, knee: v[i + 7]! });
  return { arms: [a(0), a(3)], legs: [l(6), l(9)], root: { yaw: v[12]!, pitch: v[13]!, roll: v[14]!, x: v[15]!, z: v[16]! }, ...(spine ? { trunk: readTrunk(v, 17) } : {}), ...(feet ? { feet: [f(at), f(at + 8)] as const } : {}) };
}

/**
 * Pose no tempo t (s), entre os quadros-chave por uma curva monotônica
 * (passa por todos, sem tranco e sem passar do ponto: parado é parado). Fora do clipe, a pose em pé. Nas pontas, a curva
 * para (velocidade zero), então emendar o fim no começo não dá tranco.
 */
export function motionPose(clip: MotionClip, t: number): MotionPose {
  const keys = clip.keys;
  const still = !(t > 0) ? keys[0]!.pose : t >= motionDuration(clip) ? keys.at(-1)!.pose : null;
  if (still) return unflatten(flatten(still), extrasOf([still]));
  let k = 0;
  while (k < keys.length - 2 && keys[k + 1]!.t <= t) k++;
  const k0 = keys[k]!;
  const k1 = keys[k + 1]!;
  const u = (t - k0.t) / (k1.t - k0.t);
  const extras = extrasOf(keys.map((key) => key.pose));
  const p1 = flatten(k0.pose, extras);
  const p2 = flatten(k1.pose, extras);
  // Tangentes monotônicas (Fritsch-Carlson, como a pchip): a curva nunca passa de um quadro-chave.
  // Onde a pose para (dois quadros iguais) ou vira, a tangente é zero; zero também nas pontas do clipe.
  const tangent = (i: number) => {
    if (i <= 0 || i >= keys.length - 1) return p1.map(() => 0);
    const a = flatten(keys[i - 1]!.pose, extras);
    const c = flatten(keys[i]!.pose, extras);
    const b = flatten(keys[i + 1]!.pose, extras);
    const h0 = keys[i]!.t - keys[i - 1]!.t;
    const h1 = keys[i + 1]!.t - keys[i]!.t;
    return c.map((x, j) => {
      const d0 = (x - a[j]!) / h0;
      const d1 = (b[j]! - x) / h1;
      if (d0 === 0 || d1 === 0 || Math.sign(d0) !== Math.sign(d1)) return 0;
      // Média harmônica ponderada: limita a tangente e impede o passa-do-ponto.
      const w0 = 2 * h1 + h0;
      const w1 = h1 + 2 * h0;
      return (w0 + w1) / (w0 / d0 + w1 / d1);
    });
  };
  const m1 = tangent(k);
  const m2 = tangent(k + 1);
  const span = k1.t - k0.t;
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  const at = unflatten(p1.map((x, j) => h00 * x + h10 * span * m1[j]! + h01 * p2[j]! + h11 * span * m2[j]!), extras);
  return clip.body ? { ...at, ...clip.body(t, at) } : at;
}

// ---------------------------------------------------------------------------
// O corpo na pose
// ---------------------------------------------------------------------------

type Mat3 = readonly [number, number, number, number, number, number, number, number, number];

/** Giro do corpo: inclina para trás (X), para o lado (Z) e vira (Y), nessa ordem. */
function rootMatrix(r: RootPose): Mat3 {
  const p = (-r.pitch * Math.PI) / 180; // para trás: a frente (+Z) sobe
  const q = (r.roll * Math.PI) / 180;
  const y = (r.yaw * Math.PI) / 180;
  const [cp, sp, cq, sq, cy, sy] = [Math.cos(p), Math.sin(p), Math.cos(q), Math.sin(q), Math.cos(y), Math.sin(y)];
  // Rx(p): y' = y cp − z sp, z' = y sp + z cp. Rz(q), Ry(y). M = Ry · Rz · Rx.
  const rx: Mat3 = [1, 0, 0, 0, cp, -sp, 0, sp, cp];
  const rz: Mat3 = [cq, -sq, 0, sq, cq, 0, 0, 0, 1];
  const ry: Mat3 = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  return mul(ry, mul(rz, rx));
}

function mul(a: Mat3, b: Mat3): Mat3 {
  const o: number[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!);
  return o as unknown as Mat3;
}

const apply = (m: Mat3, v: Vec3): Vec3 => ({
  x: m[0] * v.x + m[1] * v.y + m[2] * v.z,
  y: m[3] * v.x + m[4] * v.y + m[5] * v.z,
  z: m[6] * v.x + m[7] * v.y + m[8] * v.z,
});
const applyT = (m: Mat3, v: Vec3): Vec3 => ({
  x: m[0] * v.x + m[3] * v.y + m[6] * v.z,
  y: m[1] * v.x + m[4] * v.y + m[7] * v.z,
  z: m[2] * v.x + m[5] * v.y + m[8] * v.z,
});

/** Pontos de apoio do corpo (bordas das seções do tronco e as articulações com o raio), para achar o mais baixo depois do giro. */
function supportPoints(body: Body): { p: Vec3; r: number }[] {
  if (body.support) return body.support.map((s) => ({ p: { ...s.p }, r: s.r }));
  const out: { p: Vec3; r: number }[] = [];
  const l = body.landmarks;
  for (const s of [l.crotch, l.hip, l.waist, l.bust, l.shoulder, l.neck, ...(l.belly ? [l.belly] : [])]) {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      out.push({ p: { x: s.halfWidth * Math.cos(a), y: s.y, z: s.centerZ + s.halfDepth * Math.sin(a) }, r: 0 });
    }
  }
  for (const chain of [l.legs.left, l.legs.right, l.arms.left, l.arms.right]) for (const j of chain) out.push({ p: { x: j.x, y: j.y, z: j.z }, r: j.r });
  // Cabeça: alto e nuca (o manequim não diz o alto da cabeça: sai do pescoço).
  const top = l.headTop ?? l.neck.y + (l.neck.y - l.shoulder.y) * 4;
  out.push({ p: { x: 0, y: top, z: -l.neck.halfDepth }, r: 0 }, { p: { x: 0, y: top, z: l.neck.halfDepth }, r: 0 });
  return out;
}

/** Corpo girado e deslocado: o colisor pergunta no corpo de antes, e a malha e as referências andam junto. */
function transformBody(body: Body, m: Mat3, offset: Vec3): Body {
  const inner = body.collider;
  const collider: Collider = {
    query(x, y, z) {
      const local = applyT(m, { x: x - offset.x, y: y - offset.y, z: z - offset.z });
      const q = inner.query(local.x, local.y, local.z);
      return { distance: q.distance, normal: apply(m, q.normal) };
    },
    queryInto(x, y, z, near, touch, out) {
      // As contas de applyT e apply, sem criar os pontos.
      const dx = x - offset.x;
      const dy = y - offset.y;
      const dz = z - offset.z;
      queryContact(inner, m[0] * dx + m[3] * dy + m[6] * dz, m[1] * dx + m[4] * dy + m[7] * dz, m[2] * dx + m[5] * dy + m[8] * dz, near, touch, out);
      if (!(out.distance < touch)) return;
      const { nx, ny, nz } = out;
      out.nx = m[0] * nx + m[1] * ny + m[2] * nz;
      out.ny = m[3] * nx + m[4] * ny + m[5] * nz;
      out.nz = m[6] * nx + m[7] * ny + m[8] * nz;
    },
  };
  const turned = (src: Float32Array): Float32Array => {
    const out = new Float32Array(src.length);
    for (let i = 0; i < src.length; i += 3) {
      const v = apply(m, { x: src[i]!, y: src[i + 1]!, z: src[i + 2]! });
      out[i] = v.x + offset.x;
      out[i + 1] = v.y + offset.y;
      out[i + 2] = v.z + offset.z;
    }
    return out;
  };
  const positions = turned(body.mesh.positions);
  const move = (p: Vec3): Vec3 => {
    const v = apply(m, p);
    return { x: v.x + offset.x, y: v.y + offset.y, z: v.z + offset.z };
  };
  const axis = (list: readonly { x: number; y: number; z: number; r: number }[]) => list.map((j) => ({ ...move(j), r: j.r }));
  const l = body.landmarks;
  return {
    ...body,
    collider,
    // O body e a pele recolhida andam junto: sem eles, a tela desenhava a pele crua nos clipes que giram o corpo.
    mesh: { ...body.mesh, positions, ...(body.mesh.display ? { display: turned(body.mesh.display) } : {}) },
    landmarks: {
      ...l,
      shoulderPoints: { left: move(l.shoulderPoints.left), right: move(l.shoulderPoints.right) },
      legs: { left: axis(l.legs.left), right: axis(l.legs.right) },
      arms: { left: axis(l.arms.left), right: axis(l.arms.right) },
    },
    ...(body.trunk
      ? {
          trunk: {
            bent: body.trunk.bent,
            toRest: (p: Vec3) => body.trunk!.toRest(applyT(m, { x: p.x - offset.x, y: p.y - offset.y, z: p.z - offset.z })),
            toPosed: (p: Vec3) => move(body.trunk!.toPosed(p)),
          },
        }
      : {}),
    ...(body.feet ? { feet: body.feet.map((f) => ({ ankle: move(f.ankle), heel: move(f.heel), ball: move(f.ball), tip: move(f.tip) })) } : {}),
    // A cabeça que olha em volta gira no corpo sem o giro: os clipes que a usam não têm (`look`).
    ...(body.head ? { head: { ...body.head, neck: move(body.head.neck), head: move(body.head.head) } } : {}),
  };
}

/** Folga entre a coxa sentada e o alto do banco, em mm: a espessura do tecido e a folga da colisão. */
export const SEAT_CLEARANCE = 10;

/** Assento do "sentar": altura do alto (mm) e a caixa no chão. */
export type Seat = { top: number; minX: number; maxX: number; minZ: number; maxZ: number; /** Altura da articulação do quadril sentado (mm). */ hip: number };

/**
 * O manequim na pose do movimento. `mesh: false` monta só o colisor (para
 * cada passo da simulação); a malha vai só nos quadros que se desenham.
 * Com giro, o corpo sobe até o ponto mais baixo encostar no chão.
 */
export function motionBody(
  table: Record<string, number>,
  pose: MotionPose,
  overrides: BodyOverrides = {},
  conditions: BodyConditions = {},
  options: { mesh?: boolean; shift?: number } = {},
): Body {
  return posedMotion(table, pose, overrides, conditions, options).body;
}

/**
 * Como motionBody, mais os pontos de referência do corpo já no lugar
 * (`probe`, sempre os mesmos e na mesma ordem): a maior distância entre os de
 * duas poses diz quanto a superfície andou (ver `probeMoved`).
 */
export function posedMotion(
  table: Record<string, number>,
  pose: MotionPose,
  overrides: BodyOverrides = {},
  conditions: BodyConditions = {},
  options: { mesh?: boolean; shift?: number } = {},
): { body: Body; probe: Vec3[] } {
  return posedWith(mannequinBuilder(table, overrides, conditions), pose, options);
}

/**
 * Monta o corpo de uma pose por ângulos: o manequim (`mannequinBuilder`) ou o
 * corpo realista (`realisticBuilder`). `shift`: quanto o corpo desce (mm); sem
 * ele, desce até o pé tocar o chão. Devolve também o quanto desceu.
 */
export type BodyBuilder = (pose: PoseAngles, options: { mesh?: boolean; shift?: number }) => { body: Body; shift: number };

/** O manequim procedural como montador de corpo do movimento. */
export function mannequinBuilder(table: Record<string, number>, overrides: BodyOverrides = {}, conditions: BodyConditions = {}): BodyBuilder {
  return (pose, options) => {
    const built = buildMannequin(table, pose, overrides, conditions, options);
    return { body: built.body, shift: built.shift };
  };
}

/** Como posedMotion, com qualquer corpo (o montador). */
export function posedWith(builder: BodyBuilder, pose: MotionPose, options: { mesh?: boolean; shift?: number } = {}): { body: Body; probe: Vec3[] } {
  const body = builder(pose, options).body;
  const local = probePoints(body);
  const r = pose.root;
  if (r.yaw === 0 && r.pitch === 0 && r.roll === 0 && r.x === 0 && r.z === 0) return { body, probe: local };
  const m = rootMatrix(r);
  let lowest = 0;
  if (r.pitch !== 0 || r.roll !== 0) {
    lowest = Infinity;
    for (const { p, r: radius } of supportPoints(body)) lowest = Math.min(lowest, apply(m, p).y - radius);
    lowest = Math.min(0, lowest);
  }
  const offset = { x: r.x, y: -lowest, z: r.z };
  const probe = local.map((p) => {
    const v = apply(m, p);
    return { x: v.x + offset.x, y: v.y + offset.y, z: v.z + offset.z };
  });
  return { body: transformBody(body, m, offset), probe };
}

/** Pontos de referência no corpo sem giro: borda do tronco, articulações e as pontas (dedos e pés), que andam mais. */
function probePoints(body: Body): Vec3[] {
  const out = supportPoints(body).map(({ p }) => p);
  const l = body.landmarks;
  for (const chain of [l.arms.left, l.arms.right, l.legs.left, l.legs.right]) {
    const [, mid, end] = chain;
    if (!mid || !end) continue;
    // A mão e o pé passam da última articulação: estende o último trecho.
    out.push({ x: end.x + (end.x - mid.x) * 0.5, y: end.y + (end.y - mid.y) * 0.5, z: end.z + (end.z - mid.z) * 0.5 });
  }
  return out;
}

/** Quanto a superfície andou entre duas poses, em mm (a maior distância entre os pontos de referência, com folga). */
export function probeMoved(a: readonly Vec3[], b: readonly Vec3[]): number {
  if (a.length !== b.length) return Infinity;
  let max = 0;
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.hypot(a[i]!.x - b[i]!.x, a[i]!.y - b[i]!.y, a[i]!.z - b[i]!.z));
  // Entre os pontos medidos a superfície pode andar um pouco mais (o meio de um membro que gira).
  return max * 1.25 + 0.5;
}

/**
 * O banco do "sentar", pela pose sentada do clipe: o alto fica SEAT_CLEARANCE
 * mm abaixo do ponto mais baixo do corpo sobre ele (o bumbum ou a coxa), e a caixa vai das costas do quadril até um pouco antes do joelho, para
 * as canelas e os pés ficarem de fora. null se o clipe não tem assento.
 */
export function motionSeat(clip: MotionClip, table: Record<string, number>, overrides: BodyOverrides = {}, conditions: BodyConditions = {}): Seat | null {
  return motionSeatWith(clip, mannequinBuilder(table, overrides, conditions));
}

/**
 * O banco de um corpo sentado: o alto fica SEAT_CLEARANCE mm abaixo do ponto
 * mais baixo do corpo sobre ele (o bumbum ou a coxa), e a caixa vai das costas
 * do quadril até um pouco antes do joelho, para as canelas e os pés ficarem de
 * fora.
 */
export function bodySeat(body: Body): Seat {
  const [hipL, kneeL] = body.landmarks.legs.left;
  const hip = body.landmarks.hip;
  // As seções são as do corpo reto: com a bacia levada para trás, o banco vai junto.
  const back = body.trunk?.bent ? hipL!.z - body.trunk.toRest(hipL!).z : 0;
  const box = {
    minX: -hip.halfWidth * 1.2,
    maxX: hip.halfWidth * 1.2,
    minZ: hip.centerZ + back - hip.halfDepth * 1.1,
    maxZ: hipL!.z + (kneeL!.z - hipL!.z) * 0.6,
  };
  // O fundo do corpo sobre o banco (o bumbum fica abaixo da coxa): descendo pelo colisor em vários pontos da caixa.
  let bottom = Infinity;
  for (let i = 0; i <= 6; i++) {
    for (let j = 0; j <= 6; j++) {
      const x = box.minX + ((box.maxX - box.minX) * i) / 6;
      const z = box.minZ + ((box.maxZ - box.minZ) * j) / 6;
      for (let y = hipL!.y; y > 0; y -= 2) {
        if (body.collider.query(x, y, z).distance <= 0) bottom = Math.min(bottom, y);
      }
    }
  }
  if (!Number.isFinite(bottom)) bottom = hipL!.y - hipL!.r;
  // Espaço para o tecido entre o corpo e o banco (sem ele o banco espreme o pano para dentro do corpo).
  return { top: bottom - SEAT_CLEARANCE, ...box, hip: hipL!.y };
}

/** Como motionSeat, com qualquer corpo (o montador). */
export function motionSeatWith(clip: MotionClip, builder: BodyBuilder): Seat | null {
  if (!clip.seat) return null;
  // A pose mais baixa do clipe (o quadril mais perto do chão).
  let best: Body | null = null;
  for (const k of clip.keys) {
    const b = posedWith(builder, motionPose(clip, k.t), { mesh: false }).body;
    if (!best || b.landmarks.legs.left[0]!.y < best.landmarks.legs.left[0]!.y) best = b;
  }
  return bodySeat(best!);
}

/** Colisor do banco (caixa do chão até o alto). */
export function seatCollider(seat: Seat): Collider {
  return {
    query(x, y, z) {
      const dx = Math.max(seat.minX - x, x - seat.maxX);
      const dy = Math.max(-y, y - seat.top);
      const dz = Math.max(seat.minZ - z, z - seat.maxZ);
      const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0));
      const distance = outside > 0 ? outside : Math.max(dx, dy, dz);
      // Para fora pelo lado mais perto (por cima, quase sempre).
      let normal: Vec3;
      if (outside > 0) normal = { x: Math.max(dx, 0) * Math.sign(x - (seat.minX + seat.maxX) / 2) / outside, y: Math.max(dy, 0) * (y > seat.top ? 1 : -1) / outside, z: Math.max(dz, 0) * Math.sign(z - (seat.minZ + seat.maxZ) / 2) / outside };
      else if (dy >= dx && dy >= dz) normal = { x: 0, y: y > seat.top / 2 ? 1 : -1, z: 0 };
      else if (dx >= dz) normal = { x: x > 0 ? 1 : -1, y: 0, z: 0 };
      else normal = { x: 0, y: 0, z: z > (seat.minZ + seat.maxZ) / 2 ? 1 : -1 };
      return { distance, normal };
    },
  };
}

/** O quadril já chegou ao banco (o banco entra na simulação daí em diante, até levantar). */
export function onSeat(body: Body, seat: Seat): boolean {
  return body.landmarks.legs.left[0]!.y <= seat.hip + 25;
}

/** Quanto o corpo desce em pé (mm), para o movimento no lugar manter o tronco nessa altura. */
export function standingShift(table: Record<string, number>, overrides: BodyOverrides = {}, conditions: BodyConditions = {}): number {
  return buildMannequin(table, "em-pe", overrides, conditions, { mesh: false }).shift;
}

/** Como standingShift, com qualquer corpo (o montador). */
export function standingShiftWith(builder: BodyBuilder): number {
  return builder(poseAngles("em-pe"), { mesh: false }).shift;
}

/** Opções de montagem do corpo do clipe: no lugar, a altura de em pé. */
export function clipBodyOptions(clip: MotionClip, table: Record<string, number>, overrides: BodyOverrides = {}, conditions: BodyConditions = {}): { shift?: number } {
  return clip.inPlace ? { shift: standingShift(table, overrides, conditions) } : {};
}

/** Como clipBodyOptions, com qualquer corpo (o montador). */
export function clipBodyOptionsWith(clip: MotionClip, builder: BodyBuilder): { shift?: number } {
  return clip.inPlace ? { shift: standingShiftWith(builder) } : {};
}

/** Um osso do corpo na pose: de `a` a `b` (mm). O tronco é um osso do meio do quadril ao meio dos ombros. */
export type Bone = { a: Vec3; b: Vec3 };

/** Os ossos do corpo, sempre na mesma ordem (tronco, braços e pernas com a ponta), para comparar duas poses. */
export function bodyBones(body: Body): Bone[] {
  const l = body.landmarks;
  const mid = (p: Vec3, q: Vec3): Vec3 => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2 });
  const pelvis = mid(l.legs.left[0]!, l.legs.right[0]!);
  const shoulders = mid(l.shoulderPoints.left, l.shoulderPoints.right);
  // A cabeça segue o tronco: o osso passa do ombro (o pescoço e a cabeça andam junto).
  const head = { x: shoulders.x + (shoulders.x - pelvis.x) * 0.45, y: shoulders.y + (shoulders.y - pelvis.y) * 0.45, z: shoulders.z + (shoulders.z - pelvis.z) * 0.45 };
  const bones: Bone[] = [{ a: pelvis, b: head }];
  const guided = body.feet;
  for (const chain of [l.arms.left, l.arms.right, l.legs.left, l.legs.right]) {
    const [j0, j1, j2] = chain;
    if (!j0 || !j1 || !j2) continue;
    const tip = { x: j2.x + (j2.x - j1.x) * 0.5, y: j2.y + (j2.y - j1.y) * 0.5, z: j2.z + (j2.z - j1.z) * 0.5 };
    bones.push({ a: j0, b: j1 }, { a: j1, b: j2 });
    // O pé guiado gira: em vez da ponta da canela, os ossos dele (embaixo).
    if (!guided || chain === l.arms.left || chain === l.arms.right) bones.push({ a: j2, b: tip });
  }
  for (const f of guided ?? []) bones.push({ a: f.ankle, b: f.heel }, { a: f.heel, b: f.ball }, { a: f.ball, b: f.tip });
  return bones;
}

/**
 * Quanto a superfície anda perto de (x, y, z) entre duas poses: o andar do
 * ponto mais perto no osso mais perto (a pele acompanha o osso). `steps`
 * divide o andar (por subpasso). Ossos em número diferente: parado. `trunk`:
 * o tronco das duas poses; com a coluna dobrada, o ponto mais perto do osso do
 * tronco anda o que a pele andou ali (o mesmo ponto do corpo nas duas poses).
 */
export function boneStep(before: readonly Bone[], after: readonly Bone[], steps: number, trunk?: { before: Body["trunk"]; after: Body["trunk"] }): (x: number, y: number, z: number, out?: Vec3) => Vec3 {
  // Com a coluna dobrada, a pele do tronco gira: um osso só não diz quanto ela anda de cada lado.
  const spine = trunk?.before && trunk.after && (trunk.before.bent || trunk.after.bent) ? { before: trunk.before, after: trunk.after } : null;
  const zero = { x: 0, y: 0, z: 0 };
  if (before.length !== after.length || before.length === 0) return () => zero;
  const k = 1 / Math.max(1, steps);
  // Por osso: a ponta de cima, o vetor até a de baixo e o comprimento ao quadrado.
  const spans = new Float64Array(after.length * 7);
  after.forEach(({ a, b }, i) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    spans.set([a.x, a.y, a.z, dx, dy, dz, dx * dx + dy * dy + dz * dz], i * 7);
  });
  return (x, y, z, out = { x: 0, y: 0, z: 0 }) => {
    let best = Infinity;
    let at = 0;
    let s = 0;
    for (let i = 0; i < after.length; i++) {
      const o = i * 7;
      const px = x - spans[o]!;
      const py = y - spans[o + 1]!;
      const pz = z - spans[o + 2]!;
      const dx = spans[o + 3]!;
      const dy = spans[o + 4]!;
      const dz = spans[o + 5]!;
      const len2 = spans[o + 6]!;
      const t = len2 > 0 ? Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / len2)) : 0;
      const d = hypot3(px - dx * t, py - dy * t, pz - dz * t);
      if (d < best) {
        best = d;
        at = i;
        s = t;
      }
    }
    if (spine && at === 0) {
      const was = spine.before.toPosed(spine.after.toRest({ x, y, z }));
      out.x = (x - was.x) * k;
      out.y = (y - was.y) * k;
      out.z = (z - was.z) * k;
      return out;
    }
    const p = before[at]!;
    const q = after[at]!;
    // Ponto do osso na mesma fração, antes e depois.
    out.x = (q.a.x + (q.b.x - q.a.x) * s - (p.a.x + (p.b.x - p.a.x) * s)) * k;
    out.y = (q.a.y + (q.b.y - q.a.y) * s - (p.a.y + (p.b.y - p.a.y) * s)) * k;
    out.z = (q.a.z + (q.b.z - q.a.z) * s - (p.a.z + (p.b.z - p.a.z) * s)) * k;
    return out;
  };
}
