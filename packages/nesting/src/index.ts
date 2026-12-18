/**
 * Encaixe das peças no tecido. Funções puras, sem React nem navegador
 * (rodam no Web Worker do app). Medidas em milímetros.
 */
export {
  applyAffine,
  convexParts,
  nest,
  nestSearch,
  placedOutline,
  rotationsForMode,
  type Affine,
  type NestOptions,
  type NestPiece,
  type NestPlacement,
  type NestPlacementCriterion,
  type NestResult,
  type NestRotation,
  type NestRotationMode,
  type NestSearchOptions,
} from "./nest";
export * from "./pattern";
export * from "./layout";
export * from "./manual";
export { MATCH_TOLERANCE_MM, hasRepeat, type FabricRepeat, type MatchLink, type MatchPoint } from "./match";
