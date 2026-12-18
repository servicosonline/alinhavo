import { GARMENT_MEASURE_KEYS, GARMENT_MEASURE_NAME } from "@alinhavo/geometry";
import type { PilotMeasurements } from "@alinhavo/export/tech-pack";
import { parseCmToMm } from "./units";

/** Maior medida aceita, em mm (igual à trava do banco). */
export const PILOT_MAX_MM = 5000;

/** Lê o formulário das medidas da piloto (cm na tela, mm no banco). Nada medido = null (apaga). */
export function readPilotForm(get: (name: string) => unknown): { pilot: PilotMeasurements | null } | { error: string } {
  const values: PilotMeasurements["values"] = {};
  for (const key of GARMENT_MEASURE_KEYS) {
    const raw = String(get(`pilot_${key}`) ?? "").trim();
    if (raw === "") continue;
    const mm = parseCmToMm(raw);
    if (mm === null || mm < 1 || mm > PILOT_MAX_MM) {
      return { error: `${GARMENT_MEASURE_NAME[key]}: use centímetros entre 0,1 e ${PILOT_MAX_MM / 10}, como 84,5.` };
    }
    values[key] = mm;
  }
  if (Object.keys(values).length === 0) return { pilot: null };
  const size = String(get("pilot_size") ?? "").trim();
  if (size === "" || size.length > 40) return { error: "Escolha o tamanho da piloto." };
  return { pilot: { size, washed: get("pilot_washed") === "1", values } };
}
