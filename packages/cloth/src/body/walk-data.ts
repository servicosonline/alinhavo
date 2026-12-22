// GERADO por scripts/cmu-convert.mts: não edite.
// Andar: CMU Graphics Lab Motion Capture Database, 141_19 (Walk), quadros 540 a 712 a 60 Hz.
// Mesma regra de uso de motion-data.ts (docs/06): dentro do app, nunca como arquivo para baixar.
// Uma passada em série de Fourier: a média e, por harmônico, cosseno e seno (graus).
// Fase 0 = a coxa direita mais à frente; o lado esquerdo é o mesmo meia passada depois.

/** Duração da passada na captura, em s. */
export const WALK_SECONDS = 1.342;

export const WALK_SERIES = {
  armAbduction: [11.43, -4.59, -2.13, 2.69, 0.05, -0.31, 0.46, -0.62, 0.53, 0.27, 0.24],
  shoulder: [-4.89, -2.92, -8.85, 2.74, 0.21, 0.51, -0.98, 0.48, -0.48, -0.09, 0.63],
  elbow: [29.14, -0.14, -4.5, 2.28, -0.77, 1.66, 1.19, -1.63, 0.96, 0.01, -0.62],
  legAbduction: [2, 5.86, -2.33, 0.5, -1.98, -0.78, -0.83, -0.5, -0.21, -0.03, 0.02],
  thigh: [2.35, 20.21, 16.62, 6.28, -1.95, -0.4, -2.09, 0.21, -1.04, 0.83, -0.14],
  knee: [16.9, 19.42, -9.47, -0.55, -14.68, -3.87, -6.38, -0.92, -2.51, 1.2, -0.54],
} as const;
