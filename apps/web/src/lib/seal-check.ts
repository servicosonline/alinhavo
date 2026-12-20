import { GARMENT_MEASURE_KEYS, GARMENT_MEASURE_NAME, isGarmentMeasureKey, type GarmentMeasureKey } from "@alinhavo/geometry";
import { GARMENT_TOLERANCE_MM, pilotComparison, toleranceCm, type GarmentChart, type PilotMeasurements } from "@alinhavo/export/tech-pack";
import { formatCm } from "./units";

/**
 * O que o lacre confere nas medidas da piloto (Fase 13.3). Puro: a tela usa
 * para avisar antes e o servidor refaz a conta na hora de lacrar.
 */

/** Motivo do registro de exceções (a mesma faixa do banco). */
export const OVERRIDE_REASON_MIN = 3;
export const OVERRIDE_REASON_MAX = 500;

export type SealDeviation = { key: GarmentMeasureKey; patternMm: number; pilotMm: number; diffMm: number; toleranceMm: number };

export type SealCheck = {
  /** Há medida da piloto cadastrada? Sem ela o lacre não confere nada (só avisa). */
  measured: boolean;
  /** Fora da tolerância: lacrar pede o motivo. */
  out: SealDeviation[];
  /** Medidas sem par no molde (tamanho fora da grade, lavada sem o encolhimento do tecido, molde ilegível). */
  notCompared: string[];
};

export function sealCheck(chart: GarmentChart | null, pilot: PilotMeasurements | null): SealCheck {
  if (!pilot) return { measured: false, out: [], notCompared: [] };
  const rows = chart ? pilotComparison({ ...chart, pilot }) : [];
  return {
    measured: true,
    out: rows.flatMap((r) =>
      r.out && r.patternMm !== null && r.diffMm !== null
        ? [{ key: r.key, patternMm: r.patternMm, pilotMm: r.pilotMm, diffMm: r.diffMm, toleranceMm: GARMENT_TOLERANCE_MM[r.key] }]
        : [],
    ),
    notCompared: GARMENT_MEASURE_KEYS.filter((k) => pilot.values[k] !== undefined && (rows.find((r) => r.key === k)?.diffMm ?? null) === null).map(
      (k) => GARMENT_MEASURE_NAME[k],
    ),
  };
}

const round = (mm: number) => Math.round(mm * 10) / 10;

/** O que vai para `seal_product` (formato conferido pelo banco); null quando tudo está na tolerância. */
export function sealDeviations(check: SealCheck, pilot: PilotMeasurements | null) {
  if (!pilot || check.out.length === 0) return null;
  return {
    tamanho: pilot.size,
    lavada: pilot.washed,
    medidas: check.out.map((d) => ({
      chave: d.key,
      molde_mm: round(d.patternMm),
      piloto_mm: round(d.pilotMm),
      diferenca_mm: d.diffMm,
      tolerancia_mm: d.toleranceMm,
    })),
  };
}

/** "Quadril +1,6 cm (tolerância ± 1,0 cm)". */
export function deviationText(d: Pick<SealDeviation, "key" | "diffMm" | "toleranceMm">): string {
  return `${GARMENT_MEASURE_NAME[d.key]} ${d.diffMm > 0 ? "+" : ""}${formatCm(d.diffMm)} cm (tolerância ${toleranceCm(d.toleranceMm)})`;
}

/** Lê os detalhes de uma exceção do lacre: a revisão e o texto de cada medida. O que não serve fica de fora. */
export function readSealOverride(details: unknown): { revision: number | null; measures: string[] } {
  const d = details && typeof details === "object" && !Array.isArray(details) ? (details as Record<string, unknown>) : {};
  const list = Array.isArray(d.medidas) ? (d.medidas as unknown[]) : [];
  return {
    revision: typeof d.revisao === "number" ? d.revisao : null,
    measures: list.flatMap((raw) => {
      const m = (raw ?? {}) as Record<string, unknown>;
      const key = m.chave;
      return typeof key === "string" && isGarmentMeasureKey(key) && typeof m.diferenca_mm === "number" && typeof m.tolerancia_mm === "number"
        ? [deviationText({ key, diffMm: m.diferenca_mm, toleranceMm: m.tolerancia_mm })]
        : [];
    }),
  };
}
