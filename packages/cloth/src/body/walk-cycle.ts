import { WALK_SECONDS, WALK_SERIES } from "./walk-data";

/**
 * O ciclo do "andar": uma passada (dois passos) da captura da CMU, em série de
 * Fourier (`walk-data.ts`, gerado por `scripts/cmu-convert.mts`). A série é
 * periódica: o fim da passada é o começo dela, sem emenda. O lado esquerdo é o
 * direito meia passada depois. Fase 0 = a coxa direita mais à frente. Graus.
 */

export const WALK_HZ = 30;
/** A passada em quadros a `WALK_HZ`, arredondada: quadros inteiros da Prova. */
export const WALK_FRAMES = Math.round(WALK_SECONDS * WALK_HZ);

/** Com menos abertura que isto a mão entra no quadril (o mesmo limite dos outros clipes capturados). */
const ARM_CLEARANCE = 10;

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
    leg: { abduction: at(s.legAbduction, phase), flexion: at(s.thigh, phase), knee: Math.max(0, at(s.knee, phase)) },
  };
}

/** A pose no quadro `frame` da passada (volta sozinho: `frame + WALK_FRAMES` é a mesma pose). */
export function walkPose(frame: number): { left: WalkSide; right: WalkSide } {
  const phase = (((frame % WALK_FRAMES) + WALK_FRAMES) % WALK_FRAMES) / WALK_FRAMES;
  return { left: side((phase + 0.5) % 1), right: side(phase) };
}
