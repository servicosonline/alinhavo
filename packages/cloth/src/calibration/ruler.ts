/**
 * Teste da régua no cadastro do tecido (fase E de
 * `docs/10-calibracao-tecidos.md`): a confecção mede quanto a ponta de uma
 * tira cai na borda da mesa, no fio e na trama, e daqui sai o comprimento de
 * flexão daquele tecido. É o mesmo ajuste da calibração (`cantileverDrop` e
 * `logBisect`): procura o tecido cuja tira simulada cai o que foi medido.
 * Leva alguns segundos; no app, roda num Web Worker.
 */
import { FABRIC_TUNING_RANGE, type Fabric } from "../fabrics";
import { cantileverDrop } from "./bench";
import { logBisect } from "./fit";

/** Pedaço para fora da mesa, em mm (a mesma faixa das amostras em `measurements.ts`). */
export const RULER_OVERHANG_RANGE: readonly [number, number] = [40, 300];
/**
 * Queda ÷ pedaço para fora em que a régua ainda diz algo. Medido contra a
 * curva exata de uma tira pesada: até 0,90 o ajuste erra até ~10%; dali em
 * diante a ponta está quase na vertical e qualquer tecido fluido cai igual (a
 * 0,955, 14 mm voltava 18). Abaixo de 0,08, 1 mm de leitura muda tudo.
 */
export const RULER_DROP_RATIO = { min: 0.08, warn: 0.9, max: 0.94 } as const;
/** Fio e trama com rigidez mais diferente que isso (vezes) não cabem na flexão única da Prova. */
export const RULER_MAX_ANISOTROPY = 2;

export type RulerMeasure = { overhangMm: number; warpDropMm: number; weftDropMm: number };

/** Por que a medida não serve. `side` diz qual das tiras. */
export type RulerProblem =
  | { reason: "fora" } // pedaço para fora da mesa além da faixa
  | { reason: "queda"; side: "warp" | "weft" } // queda ausente, negativa ou maior que o pedaço
  | { reason: "reta"; side: "warp" | "weft" } // pende quase na vertical
  | { reason: "firme"; side: "warp" | "weft" } // quase não caiu
  | { reason: "armado" }; // mais armado do que a Prova simula

export type RulerFit = {
  /** Comprimento de flexão pela queda média, em mm (uma casa). */
  bendingLengthMm: number;
  /** Quantas vezes a direção mais firme é mais rígida que a outra (≥ 1). */
  anisotropy: number;
  /** Fio e trama diferem mais do que uma flexão só representa. */
  uneven: boolean;
  /** A ponta caiu muito: a medida vale, com menos precisão. */
  coarse: boolean;
};

/** Confere a medida sem simular nada (a tela e o servidor usam a mesma regra). */
export function rulerProblem(m: RulerMeasure): RulerProblem | null {
  const [lo, hi] = RULER_OVERHANG_RANGE;
  if (!(m.overhangMm >= lo && m.overhangMm <= hi)) return { reason: "fora" };
  for (const side of ["warp", "weft"] as const) {
    const drop = side === "warp" ? m.warpDropMm : m.weftDropMm;
    const ratio = drop / m.overhangMm;
    if (!(ratio > 0 && ratio <= 1)) return { reason: "queda", side };
    if (ratio > RULER_DROP_RATIO.max) return { reason: "reta", side };
    if (ratio < RULER_DROP_RATIO.min) return { reason: "firme", side };
  }
  return null;
}

/** Passos da bissecção: a faixa de 5 a 80 mm dividida por 2⁸ dá ~0,5% do valor para cada lado. */
const STEPS = 8;

/**
 * Comprimento de flexão do tecido medido. O valor sai da queda **média** de
 * fio e trama, como na calibração (a simulação tem uma flexão só); as duas
 * direções sozinhas dizem só o quanto diferem. O tecido `base` quase não
 * importa: na régua, a queda depende do comprimento de flexão, não da
 * gramatura nem da elasticidade (o resultado vale se elas mudarem depois).
 * `onStep` é chamado a cada tira simulada (o Worker avisa que está vivo).
 */
export function fitRuler(base: Fabric, m: RulerMeasure, onStep?: () => void): { fit: RulerFit } | { problem: RulerProblem } {
  const problem = rulerProblem(m);
  if (problem) return { problem };
  const range = FABRIC_TUNING_RANGE.bendingLengthMm;
  // Os três ajustes andam pela mesma curva: cada comprimento é simulado uma vez.
  const seen = new Map<number, number>();
  const drop = (bendingLength: number) => {
    let d = seen.get(bendingLength);
    if (d === undefined) {
      d = cantileverDrop({ ...base, bendingLength }, m.overhangMm).dropMm;
      seen.set(bendingLength, d);
      onStep?.();
    }
    return d;
  };
  const lengthFor = (dropMm: number) => logBisect(drop, dropMm, range, STEPS);
  const mean = lengthFor((m.warpDropMm + m.weftDropMm) / 2);
  if (mean.atBound && mean.value === range[1]) return { problem: { reason: "armado" } };
  const same = m.warpDropMm === m.weftDropMm;
  const warp = same ? mean : lengthFor(m.warpDropMm);
  const weft = same ? mean : lengthFor(m.weftDropMm);
  // A rigidez vai com o cubo do comprimento de flexão.
  const anisotropy = (Math.max(warp.value, weft.value) / Math.min(warp.value, weft.value)) ** 3;
  return {
    fit: {
      bendingLengthMm: Math.round(mean.value * 10) / 10,
      anisotropy,
      uneven: anisotropy > RULER_MAX_ANISOTROPY,
      coarse: Math.max(m.warpDropMm, m.weftDropMm) / m.overhangMm > RULER_DROP_RATIO.warn,
    },
  };
}
