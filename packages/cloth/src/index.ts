/**
 * Simulação do tecido da Prova 3D. Funções puras, sem React nem navegador,
 * para rodar também dentro de um Web Worker. Medidas em milímetros.
 */
export * from "./mesh";
export * from "./uv";
export * from "./fabrics";
export * from "./collider";
export * from "./air";
export * from "./simulation";
export * from "./seam-links";
export * from "./firm-edges";
export * from "./refine";
export * from "./trim";
export * from "./solver";
export * from "./layers";
export * from "./art";
export * from "./decals";
export * from "./place";
export * from "./maps";
export * from "./ease";
export * from "./crotch";
export * from "./sit";
export * from "./body/types";
export * from "./body/measurements";
export {
  BELLY_RANGE,
  createMannequin,
  HEEL_RANGE,
  LIMB_IDS,
  LIMB_WHOLE,
  poseAngles,
  type ArmPose,
  type BodyConditions,
  type BodyOverrides,
  type LegPose,
  type PoseAngles,
  type LimbId,
} from "./body/mannequin";
export * from "./calibration/ruler";
export { CALIBRATION_ITERATIONS, CALIBRATION_SPACING } from "./calibration/settings";
export * from "./body/motion";
export {
  BODY_SEXES,
  decodeMakeHuman,
  fitRealistic,
  PARAM_LIMIT,
  type BodySex,
  type MakeHumanAsset,
  type RealisticFit,
} from "./body/makehuman";
export { buildRealistic, createRealisticBody, realisticBuilder, realisticModel, type RealisticModel, type RealisticOptions } from "./body/realistic";
export * from "./motion-run";
