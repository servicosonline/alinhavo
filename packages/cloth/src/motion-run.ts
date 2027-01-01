import type { Air } from "./air";
import type { BodyConditions, BodyOverrides } from "./body/mannequin";
import {
  bodyBones,
  boneStep,
  clipBodyOptionsWith,
  headwind,
  mannequinBuilder,
  motionDuration,
  motionPose,
  motionSeatWith,
  onSeat,
  posedWith,
  probeMoved,
  seatCollider,
  type Bone,
  type BodyBuilder,
  type MotionClip,
  type Seat,
} from "./body/motion";
import type { Body, BodyMesh } from "./body/types";
import { queryContact, type Collider, type Vec3 } from "./collider";
import type { Simulation } from "./simulation";

/**
 * O movimento simulado, quadro a quadro ("preparar e tocar"): a simulação
 * roda mais devagar que o tempo real, então o movimento é calculado antes e
 * guardado; depois toca liso. A roupa já assentada em pé entra parada, e o
 * corpo começa a se mexer.
 *
 * A cada `colliderEvery` subpassos o corpo vai para a pose daquele instante
 * (só o colisor, sem a malha) e a simulação desconta da folga guardada o
 * quanto ele andou. A malha do corpo é montada só nos quadros guardados.
 */
export type MotionFrame = {
  /** Tempo no movimento, em s. */
  t: number;
  /** x, y, z da roupa (mm), como `Simulation.positions`. */
  positions: Float32Array;
  /** O corpo nessa pose, para desenhar. */
  body: BodyMesh;
  /** Onde o pescoço e a cabeça dobram nessa pose, para o olhar em volta (corpo realista). */
  head?: Body["head"];
  /** O corpo nessa pose como obstáculo (o desenho da roupa sai de dentro dele). */
  collider: Collider;
  /** O banco já está em uso (o quadril chegou nele). */
  seated: boolean;
};

export type MotionRunOptions = {
  clip: MotionClip;
  /** Medidas (nome → mm), ajustes e condições: as mesmas do corpo em que a roupa assentou. */
  table: Record<string, number>;
  overrides?: BodyOverrides;
  conditions?: BodyConditions;
  /** Outros obstáculos que ficam (o chão). */
  fixed?: readonly Collider[];
  /** O corpo (padrão: o manequim dessas medidas). Com ele, as medidas, os ajustes e as condições não são usados. */
  builder?: BodyBuilder;
  /** Quadros guardados por segundo. Padrão: 30. */
  fps?: number;
  /** De quantos em quantos subpassos o corpo muda de pose. Padrão: 4. */
  colliderEvery?: number;
  /** A roupa sente o ar (`air.ts`). Padrão: sim; `false` só para comparar e medir. */
  air?: boolean;
};

export type MotionRun = {
  readonly clip: MotionClip;
  /** Quantos quadros o movimento guarda (do 0 ao fim, inclusive). */
  readonly frameCount: number;
  /** O banco do "sentar" (para desenhar), ou null. */
  readonly seat: Seat | null;
  /** Calcula o próximo quadro; null quando acabou. */
  next(): MotionFrame | null;
};

export function createMotionRun(sim: Simulation, options: MotionRunOptions): MotionRun {
  const { clip, table } = options;
  const overrides = options.overrides ?? {};
  const conditions = options.conditions ?? {};
  const fixed = options.fixed ?? [];
  const fps = Math.max(1, options.fps ?? 30);
  const every = Math.max(1, Math.round(options.colliderEvery ?? 4));
  const duration = motionDuration(clip);
  const frameCount = Math.ceil(duration * fps) + 1;
  const builder = options.builder ?? mannequinBuilder(table, overrides, conditions);
  const seat = motionSeatWith(clip, builder);
  const seatBox = seat ? seatCollider(seat) : null;
  const start = sim.time;
  // Clipe rápido: passos de simulação menores (o dobro de subpassos por quadro).
  const maxDt = clip.fast ? 1 / 120 : 1 / 60;
  const bodyOptions = clipBodyOptionsWith(clip, builder);

  const first = posedWith(builder, motionPose(clip, 0), { ...bodyOptions, mesh: false });
  let probe: Vec3[] = first.probe;
  let bones: Bone[] = bodyBones(first.body);
  let trunk = first.body.trunk;
  let seated = false;
  let substeps = 0;
  let frame = 0;

  // O corpo anda sem sair do lugar, olhando para +Z: o ar de frente da passada vem para −Z.
  const joints = first.body.landmarks.legs.left;
  const leg = boneLength(joints[0]!, joints[1]!) + boneLength(joints[1]!, joints[2]!);
  const flow: Vec3 = { x: 0, y: 0, z: 0 };
  const air: Air | undefined =
    options.air === false
      ? undefined
      : (time) => {
          flow.z = -headwind(clip, time - start) * leg;
          return flow;
        };

  const onSubstep = (time: number) => {
    if (substeps++ % every !== 0) return;
    const now = posedWith(builder, motionPose(clip, time - start), { ...bodyOptions, mesh: false });
    const moved = probeMoved(probe, now.probe);
    probe = now.probe;
    // A pele anda com os ossos, espalhada pelos subpassos até a próxima troca.
    const nextBones = bodyBones(now.body);
    const step = boneStep(bones, nextBones, every, { before: trunk, after: now.body.trunk });
    bones = nextBones;
    trunk = now.body.trunk;
    const { collider } = now.body;
    const moving: Collider = {
      query: (x, y, z) => collider.query(x, y, z),
      queryInto: (x, y, z, near, touch, out) => queryContact(collider, x, y, z, near, touch, out),
      surfaceStep: step,
    };
    if (seat) seated = onSeat(now.body, seat);
    sim.setColliders(seated && seatBox ? [moving, ...fixed, seatBox] : [moving, ...fixed], moved);
  };

  return {
    clip,
    frameCount,
    seat,
    next() {
      if (frame >= frameCount) return null;
      const t = Math.min(duration, frame / fps);
      while (sim.time - start < t - 1e-9) sim.step(Math.min(maxDt, t - (sim.time - start)), onSubstep, air);
      const body = posedWith(builder, motionPose(clip, t), bodyOptions).body;
      frame++;
      return { t, positions: Float32Array.from(sim.positions), body: body.mesh, ...(body.head ? { head: body.head } : {}), collider: body.collider, seated };
    },
  };
}

const boneLength = (a: Vec3, b: Vec3) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
