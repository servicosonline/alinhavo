import { FOOT_STANDING, type FootPath } from "./gait";
import { MOVES } from "./moves-data";
import type { TrunkAngles, TrunkPose } from "./trunk";

/**
 * A coluna e os pés do dançar, acenar, agachar, sentar e deitar, no corpo
 * realista (o manequim segue só pelos ângulos dos membros). Os três primeiros
 * saem das mesmas capturas dos membros (`moves-data.ts`); sentar e deitar são
 * escritos à mão, como os membros deles.
 *
 * Menos ao deitar, as pernas são guiadas pelos pés, como na caminhada: por ângulos, com
 * a bacia parada, os pés saíam até 12 cm do chão.
 */
type BodyMove = { trunk: TrunkPose; feet?: readonly [FootPath, FootPath] };

/** Distância do pé ao centro e afastamento dele para fora do quadril, em pé, em % da perna. */
const FOOT_X = 18.2;
const FOOT_OUT = 3.5;
/** Até onde a perna de apoio estica, em % dela: o joelho nunca trava reto. */
const REACH = 98.4;

const angles = (yaw: number, pitch: number, roll: number): TrunkAngles => ({ yaw, pitch, roll });

function trunkOf(v: readonly number[], change: { turn?: number; sway?: number } = {}): TrunkPose {
  const { turn = 1, sway = 1 } = change;
  const part = (k: number) => angles(v[k * 3]! * turn, v[k * 3 + 1]! * turn, v[k * 3 + 2]! * turn);
  return { pelvis: part(0), waist: part(1), chest: part(2), neck: part(3), head: part(4), sway: { x: v[15]! * sway, y: v[16]!, z: v[17]! * sway } };
}

/** Desce a bacia o que falta para os dois pés alcançarem o chão. `feet`: cada pé contra o quadril dele com a bacia no lugar, em % da perna. */
function withinReach(trunk: TrunkPose, feet: readonly { x: number; y: number; z: number }[]): TrunkPose {
  const { sway } = trunk;
  let y = sway.y;
  for (const f of feet) y = Math.min(y, f.y - 100 + Math.sqrt(Math.max(0, REACH ** 2 - (f.x - sway.x) ** 2 - (f.z - sway.z) ** 2)));
  return { ...trunk, sway: { ...sway, y } };
}

/** Os dois pés parados no chão enquanto o corpo inteiro vira `yaw`, com os joelhos abertos `knee` graus. */
const planted = (yaw: number, knee = 0): [FootPath, FootPath] => [
  { ...FOOT_STANDING, orbit: -yaw, knee },
  { ...FOOT_STANDING, orbit: -yaw, knee },
];
const PLANTED = [{ x: FOOT_OUT, y: 0, z: 0 }, { x: -FOOT_OUT, y: 0, z: 0 }];

/** Quanto do balanço da bacia da captura fica no aceno: lá os pés estão mais abertos e ela passa de um para o outro (com metade, a calça do G entrava 9 mm no corpo). */
const WAVE_SWAY = 0.15;

export const waveBody = (key: number, yaw: number): BodyMove => ({ trunk: withinReach(trunkOf(MOVES.acenar![key]!, { sway: WAVE_SWAY }), PLANTED), feet: planted(yaw) });

/** Na captura a cintura dobra 44° em cima de uma bacia quase nivelada: a dobra se divide, senão cai toda na linha do cós. */
const SQUAT_PELVIS = 0.35;
const SQUAT_WAIST = 0.8;
const SQUAT_CHEST = 0.8;
/** Os joelhos abrem ao descer (graus no mais baixo, a `SQUAT_DEPTH` % da perna): entre eles cabe a barriga, também num plus. */
const SQUAT_KNEES = 23;
const SQUAT_DEPTH = 68;

export function squatBody(key: number, yaw: number): BodyMove {
  const trunk = trunkOf(MOVES.agachar![key]!);
  const bend = trunk.waist.pitch;
  const depth = Math.min(1, Math.max(0, -trunk.sway.y / SQUAT_DEPTH));
  return {
    trunk: withinReach(
      {
        ...trunk,
        pelvis: { ...trunk.pelvis, pitch: trunk.pelvis.pitch + bend * SQUAT_PELVIS },
        waist: { ...trunk.waist, pitch: bend * SQUAT_WAIST },
        chest: { ...trunk.chest, pitch: trunk.chest.pitch * SQUAT_CHEST },
      },
      PLANTED,
    ),
    feet: planted(yaw, SQUAT_KNEES * depth),
  };
}

/** Quanto dos giros da coluna fica na dança: a captura toca no dobro da velocidade da pessoa. */
const DANCE_TURN = 0.8;
const DANCE_SWAY = 0.8;
/** Pé a menos disto do chão está no chão (% da perna), e inclinado a menos disto está plano (graus): o tremor da captura. */
const ON_FLOOR = 1.5;
const FLAT = 6;
const FOOT_PITCH = 40;

/** No fim do trecho a pessoa vira e dá um passo largo; até aqui o pé e a bacia vão (% da perna), chegando devagar. */
const FOOT_ROOM = 24;
const PELVIS_ROOM = 20;
const within = (v: number, room: number) => room * Math.tanh(v / room);

const beyond = (v: number, dead: number) => Math.sign(v) * Math.max(0, Math.abs(v) - dead);

/** Quanto do passeio dos pés da captura entra: o clipe toca no dobro da velocidade, e com ele inteiro o pé de apoio patinava. */
const DANCE_STEP = 0.4;
/** E do giro do pé, medido entre o tornozelo e os dedos: muito ruidoso, e o pé gira em volta do tornozelo. */
const DANCE_FOOT_TURN = 0.15;

export function danceBody(key: number, yaw: number): BodyMove {
  const v = MOVES.dancar![key]!;
  const feet = ([1, -1] as const).map((side, k): FootPath => {
    const [x, z, y, pitch, turn] = v.slice(18 + k * 5, 23 + k * 5) as [number, number, number, number, number];
    const tip = Math.max(-FOOT_PITCH, Math.min(FOOT_PITCH, beyond(pitch, FLAT)));
    return { x: 1 + ((side * x) / FOOT_X - 1) * DANCE_STEP, y: beyond(Math.max(0, y), ON_FLOOR), z: within(z, FOOT_ROOM) * DANCE_STEP, pitch: tip, toe: Math.max(0, tip), yaw: turn * DANCE_FOOT_TURN, orbit: -yaw };
  });
  // No twist um pé está sempre no chão; os dois no ar eram o tremor da captura.
  const hover = Math.min(feet[0]!.y, feet[1]!.y);
  for (const f of feet) f.y -= hover;
  const a = (-yaw * Math.PI) / 180;
  const under = feet.map((f, k) => {
    const x = (k === 0 ? 1 : -1) * f.x * FOOT_X;
    // O pé no sistema do corpo, contra o quadril do lado dele.
    return { x: x * Math.cos(a) + f.z * Math.sin(a) - (k === 0 ? 1 : -1) * (FOOT_X - FOOT_OUT), y: f.y, z: -x * Math.sin(a) + f.z * Math.cos(a) };
  });
  const trunk = trunkOf(v, { turn: DANCE_TURN, sway: DANCE_SWAY });
  const sway = { ...trunk.sway, x: within(trunk.sway.x, PELVIS_ROOM), z: within(trunk.sway.z, PELVIS_ROOM) };
  return { trunk: withinReach({ ...trunk, sway }, under), feet: feet as [FootPath, FootPath] };
}

const RAD = Math.PI / 180;
/** Coxa e canela, em % da perna. */
const THIGH = 49;
const SHIN = 51;

/**
 * Sentar: os pés ficam no chão e a bacia vai para trás e para baixo até o banco, com o tronco inclinado para a frente
 * no meio do caminho (sem isso ninguém senta: cairia para trás). `flexion`: a da coxa no clipe, de 0 a 90°.
 */
export function sitBody(_t: number, pose: { legs: readonly [{ flexion: number }, unknown] }): BodyMove {
  const u = Math.min(1, Math.max(0, pose.legs[0].flexion / 90));
  const middle = Math.sin(Math.PI * u ** 0.75);
  const thigh = 90 * u * RAD;
  const shin = 14 * middle * RAD;
  const lean = (halfway: number, seated: number) => angles(0, halfway * middle + seated * u, 0);
  return {
    trunk: {
      pelvis: lean(-20, 3),
      waist: lean(-28, -3),
      chest: lean(-30, -6),
      neck: lean(-14, -3),
      head: lean(-6, 0),
      sway: { x: 0, y: THIGH * Math.cos(thigh) + SHIN * Math.cos(shin) - 100, z: -THIGH * Math.sin(thigh) + SHIN * Math.sin(shin) },
    },
    feet: planted(0),
  };
}

/** Deitar: no caminho o corpo se curva e o queixo vai ao peito, para a cabeça não bater; deitado, a coluna assenta reta no chão. */
export function lieBody(_t: number, pose: { root: { pitch: number } }): { trunk: TrunkPose } {
  const middle = Math.sin(Math.PI * Math.min(1, Math.max(0, pose.root.pitch / 90)));
  const curl = (deg: number) => angles(0, -deg * middle, 0);
  return { trunk: { pelvis: curl(0), waist: curl(8), chest: curl(14), neck: curl(22), head: curl(30), sway: { x: 0, y: 0, z: 0 } } };
}

