// GERADO por scripts/trunk-convert.mts: não edite.
// A coluna no andar (141_19, média de 4 passadas retas) e no correr (141_03, 1,05 a 1,75 s) da CMU Graphics
// Lab Motion Capture Database (http://mocap.cs.cmu.edu), na mesma fase das pernas.
// Mesma regra de uso de motion-data.ts (docs/06): dentro do app, nunca como arquivo para baixar.
// Séries de Fourier: a média e, por harmônico, cosseno e seno. Giros em graus contra o corpo em pé;
// `sway` em % do comprimento da perna (x para a esquerda, y para cima, z para a frente).

/** Fase 0 = a coxa direita mais à frente, como WALK_SERIES. */
export const WALK_TRUNK = {
  pelvisYaw: [0, -2.57, 2.64, 0, 0, -0.85, 0.23, 0, 0],
  pelvisPitch: [-0.32, 0, 0, -0.33, -1.53, 0, 0, 0.14, 0.08],
  pelvisRoll: [0, 7.1, 1.99, 0, 0, -1.24, -0.11, 0, 0],
  waistYaw: [0, -1.8, 1.44, 0, 0, -0.96, 0.3, 0, 0],
  waistPitch: [-7.66, 0, 0, -1.79, -1.15, 0, 0, 0.18, 0.04],
  waistRoll: [0, 1.63, -1.31, 0, 0, -0.23, -0.06, 0, 0],
  chestYaw: [0, -3.38, -2.52, 0, 0, -0.63, 0.17, 0, 0],
  chestPitch: [2.46, 0, 0, -1.91, -1.08, 0, 0, 0.16, 0.09],
  chestRoll: [0, 1.61, 1.68, 0, 0, -0.32, -0.09, 0, 0],
  neckYaw: [0, 0.13, -1.31, 0, 0, -0.17, -0.04, 0, 0],
  neckPitch: [-0.7, 0, 0, -0.61, -0.19, 0, 0, 0.01, -0.01],
  neckRoll: [0, 0.58, 2.11, 0, 0, -0.01, -0.05, 0, 0],
  headYaw: [0, 0.36, -0.73, 0, 0, -0.08, -0.04, 0, 0],
  headPitch: [-0.43, 0, 0, -0.29, -0.03, 0, 0, 0.02, 0],
  headRoll: [0, 0.22, 1.12, 0, 0, 0.07, -0.02, 0, 0],
  swayX: [0, 4.81, -2.08, 0, 0, -0.06, -0.02, 0, 0],
  swayY: [-0.5, 0, 0, 0.63, -1.23, 0, 0, 0.39, 0.62],
  swayZ: [0, 0, 0, -2.38, -1.59, 0, 0, 0.18, 0.04],
} as const;

/** Duração da passada do correr no clipe, em s. */
export const RUN_SECONDS = 0.35;

/** Fase 0 = o primeiro quadro capturado do clipe. O rumo da bacia fica no giro do corpo inteiro (`root.yaw`). */
export const RUN_TRUNK = {
  pelvisYaw: [0, 0, 0, 0, 0, 0, 0],
  pelvisPitch: [-7.17, 0, 0, 0.48, -0.27, 0, 0],
  pelvisRoll: [0, 0.69, 1.5, 0, 0, 0.98, -0.27],
  waistYaw: [0, 0.26, -0.29, 0, 0, 0.12, -0.11],
  waistPitch: [-14.27, 0, 0, -0.62, -0.49, 0, 0],
  waistRoll: [0, -0.81, -0.34, 0, 0, 0.15, 0.17],
  chestYaw: [0, -0.5, -2.22, 0, 0, -0.12, -0.08],
  chestPitch: [-11.02, 0, 0, -0.35, -0.33, 0, 0],
  chestRoll: [0, -1.01, -0.27, 0, 0, -0.11, -0.05],
  neckYaw: [0, -0.68, 0.18, 0, 0, -0.13, -0.02],
  neckPitch: [3.24, 0, 0, -0.02, 0.05, 0, 0],
  neckRoll: [0, 0.53, 0.21, 0, 0, 0.02, -0.08],
  headYaw: [0, -0.4, 0.27, 0, 0, -0.08, -0.01],
  headPitch: [2.8, 0, 0, 0.03, 0.08, 0, 0],
  headRoll: [0, 0.38, 0.06, 0, 0, 0.02, -0.05],
  swayX: [0, 0.3, 0.07, 0, 0, -0.01, 0.01],
  swayY: [0.6, 0, 0, 0, 0, 0, 0],
  swayZ: [0, 0, 0, -0.43, -0.25, 0, 0],
} as const;
