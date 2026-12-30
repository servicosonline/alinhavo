import { FABRIC_TUNING_RANGE, RULER_OVERHANG_RANGE, rulerProblem, type Fabric, type RulerMeasure, type RulerProblem } from "@alinhavo/cloth";
import { formatCm, parseCmToMm } from "./units";

/**
 * Teste da régua no cadastro do tecido: leitura dos campos e textos. Puro. A
 * conta mora em `packages/cloth/src/calibration/ruler.ts` e roda no Worker
 * (`lib/prova/ruler.worker.ts`).
 */

/** Os três campos como a pessoa digitou, em cm. */
export type RulerInput = { overhang: string; warp: string; weft: string };

const SIDE = { warp: "no fio", weft: "na trama" } as const;
const cm = (mm: number) => `${formatCm(mm)} cm`;

/** O que a pessoa lê quando a medida não serve, com o que fazer. */
export function rulerProblemText(p: RulerProblem): string {
  const [lo, hi] = RULER_OVERHANG_RANGE;
  switch (p.reason) {
    case "fora":
      return `Deixe de ${formatCm(lo)} a ${cm(hi)} de tira para fora da mesa.`;
    case "queda":
      return `Confira a queda ${SIDE[p.side]}: ela precisa ser maior que zero e não passar do pedaço que ficou para fora da mesa.`;
    case "reta":
      return `A tira ${SIDE[p.side]} pendeu quase reta, e assim todo tecido fluido cai igual. Deixe menos para fora da mesa e meça as duas tiras de novo. Se já são 4 cm, apague a medida e use o caimento 5 (fluido).`;
    case "firme":
      return `A tira ${SIDE[p.side]} quase não caiu. Deixe mais para fora da mesa e meça as duas tiras de novo.`;
    case "armado":
      return "Este tecido é mais armado do que a Prova consegue simular. Confira a medida; se estiver certa, use o caimento 1 (armado).";
  }
}

/** Lê os campos: `null` = tudo em branco (sem medida); ou a medida em mm; ou o que está errado. */
export function readRuler(input: RulerInput): null | { measure: RulerMeasure } | { error: string } {
  const texts = [input.overhang, input.warp, input.weft].map((t) => t.trim());
  if (texts.every((t) => !t)) return null;
  if (texts.some((t) => !t)) return { error: "No teste da régua, preencha as três medidas: o pedaço para fora da mesa e a queda no fio e na trama." };
  const [overhangMm, warpDropMm, weftDropMm] = texts.map((t) => parseCmToMm(t) ?? Number.NaN) as [number, number, number];
  if (![overhangMm, warpDropMm, weftDropMm].every(Number.isFinite)) return { error: "No teste da régua, use medidas em cm, por exemplo 6,5." };
  const measure = { overhangMm, warpDropMm, weftDropMm };
  const problem = rulerProblem(measure);
  return problem ? { error: rulerProblemText(problem) } : { measure };
}

/** A mesma medida, escrita de outro jeito ("6" e "6,0"), dá a mesma chave: diz se o resultado na tela ainda é o dos campos. */
export const rulerKey = (m: RulerMeasure) => `${m.overhangMm}|${m.warpDropMm}|${m.weftDropMm}`;

export const isBendingLength = (v: unknown): v is number => {
  const [lo, hi] = FABRIC_TUNING_RANGE.bendingLengthMm;
  return typeof v === "number" && v >= lo && v <= hi;
};

/** Diferença de comprimento de flexão que a régua não garante (a conta erra até ~10%, mais a leitura). */
const ALIKE = 1.15;

/** O resultado em linguagem de confecção: comparado com o comportamento escolhido. */
export function rulerResultText(bendingLengthMm: number, preset: Fabric): string {
  const ratio = bendingLengthMm / preset.bendingLength;
  if (ratio > ALIKE) return `Mais armado que ${preset.name}, o comportamento de partida.`;
  if (ratio < 1 / ALIKE) return `Mais fluido que ${preset.name}, o comportamento de partida.`;
  return `Cai como ${preset.name}, o comportamento de partida.`;
}

/** Avisos do cálculo: a medida vale, com ressalva. No mínimo de tira para fora não se pede "deixe menos". */
export function rulerWarnings(fit: { uneven: boolean; anisotropy: number; coarse: boolean }, overhangMm: number): string[] {
  const out: string[] = [];
  if (fit.uneven) {
    const times = fit.anisotropy >= 10 ? "mais de 10" : fit.anisotropy.toFixed(1).replace(".", ",");
    out.push(`O fio e a trama são bem diferentes: um é ${times} vezes mais firme que o outro. A Prova usa um caimento só, o do meio, então ela erra mais neste tecido.`);
  }
  if (fit.coarse) {
    const [lo] = RULER_OVERHANG_RANGE;
    const tip = overhangMm > lo ? `Para medir melhor, deixe menos tira para fora da mesa (o mínimo é ${cm(lo)}).` : `Com ${cm(lo)} para fora, que é o mínimo, a medida pode ser usada assim.`;
    out.push(`A ponta caiu quase na vertical, e assim a régua é menos precisa. ${tip}`);
  }
  return out;
}
