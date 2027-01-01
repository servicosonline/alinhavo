import { walkFeet, walkHipHeight, type FootPath } from "./gait";
import { RUN_SECONDS, RUN_TRUNK, WALK_TRUNK } from "./trunk-data";
import { TRUNK_PARTS, type TrunkPose } from "./trunk";
import { WALK_SECONDS, WALK_SERIES } from "./walk-data";

/**
 * O ciclo do "andar": uma passada (dois passos) da captura da CMU, em série de
 * Fourier (`walk-data.ts`, gerado por `scripts/cmu-convert.mts`). A série é
 * periódica: o fim da passada é o começo dela, sem emenda. O lado esquerdo é o
 * direito meia passada depois. Fase 0 = a coxa direita mais à frente. Graus.
 * No corpo realista, as pernas seguem os pés (`gait.ts`); as da série ficam para o manequim.
 */

export const WALK_HZ = 30;
/** A passada em quadros a `WALK_HZ`, arredondada: quadros inteiros da Prova. */
export const WALK_FRAMES = Math.round(WALK_SECONDS * WALK_HZ);

/** Com menos abertura que isto a mão entra no quadril (o mesmo limite dos outros clipes capturados). */
const ARM_CLEARANCE = 10;

/** Com os pés mais juntos, o corpo balança menos para o lado do que nesta captura: quanto fica do deslocamento e da inclinação da bacia. */
const SIDE_SWAY = 0.55;
const PELVIS_ROLL = 0.7;
/** Quanto fica da abertura das pernas da captura, no manequim (o corpo realista segue os pés): inteira, o pé saía até 20 cm do centro. */
const LEG_OPENING = 0.3;

function at(series: readonly number[], phase: number): number {
  let v = series[0]!;
  for (let h = 1; 2 * h < series.length; h++) {
    const w = 2 * Math.PI * h * phase;
    v += series[2 * h - 1]! * Math.cos(w) + series[2 * h]! * Math.sin(w);
  }
  return v;
}

export type WalkSide = { arm: { abduction: number; flexion: number; elbow: number }; leg: { abduction: number; flexion: number; knee: number } };

function side(phase: number): WalkSide {
  const s = WALK_SERIES;
  return {
    arm: { abduction: Math.max(ARM_CLEARANCE, at(s.armAbduction, phase)), flexion: at(s.shoulder, phase), elbow: Math.max(0, at(s.elbow, phase)) },
    leg: { abduction: at(s.legAbduction, phase) * LEG_OPENING, flexion: at(s.thigh, phase), knee: Math.max(0, at(s.knee, phase)) },
  };
}

/** A coluna numa fase da passada, pelas séries de `trunk-data.ts`. */
function trunk(series: typeof WALK_TRUNK | typeof RUN_TRUNK, phase: number): TrunkPose {
  const turns = TRUNK_PARTS.map((part) => [part, { yaw: at(series[`${part}Yaw`], phase), pitch: at(series[`${part}Pitch`], phase), roll: at(series[`${part}Roll`], phase) }]);
  return { ...Object.fromEntries(turns), sway: { x: at(series.swayX, phase), y: at(series.swayY, phase), z: at(series.swayZ, phase) } } as TrunkPose;
}

/** A pose no quadro `frame` da passada (volta sozinho: `frame + WALK_FRAMES` é a mesma pose). */
export function walkPose(frame: number): { left: WalkSide; right: WalkSide; trunk: TrunkPose; feet: [FootPath, FootPath] } {
  const phase = (((frame % WALK_FRAMES) + WALK_FRAMES) % WALK_FRAMES) / WALK_FRAMES;
  const spine = trunk(WALK_TRUNK, phase);
  const { pelvis, sway } = spine;
  return {
    left: side((phase + 0.5) % 1),
    right: side(phase),
    trunk: { ...spine, pelvis: { ...pelvis, roll: pelvis.roll * PELVIS_ROLL }, sway: { x: sway.x * SIDE_SWAY, y: walkHipHeight(phase), z: sway.z } },
    feet: walkFeet(phase),
  };
}

/** A coluna do "correr", `seconds` depois do primeiro quadro capturado. */
export const runTrunk = (seconds: number): TrunkPose => trunk(RUN_TRUNK, (seconds / RUN_SECONDS) % 1);
