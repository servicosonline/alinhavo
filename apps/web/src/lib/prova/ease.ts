import type { EaseReading, EaseRegion } from "@alinhavo/cloth";
import { EASE_REGIONS } from "@alinhavo/cloth";
import { parseCmToMm } from "../units";

/**
 * Folga por região na Prova (Fase 10.2): a folga desejada que a estilista
 * digita e a sugestão de ajuste que leva a folga até ela.
 *
 * A folga desejada começa vazia: nenhum número entra sem vir de quem usa
 * (mesma regra das tabelas de medidas). Fica guardada no navegador, por molde.
 */
export type EaseTargets = Partial<Record<EaseRegion, number>>;

const PREFIX = "alinhavo:folga-alvo:";

export function targetsStorageKey(key: string): string {
  return `${PREFIX}${key}`;
}

/** Lê o que ficou guardado; qualquer coisa fora do formato é ignorada. */
export function readTargets(raw: string | null): EaseTargets {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== "object") return {};
    const out: EaseTargets = {};
    for (const region of EASE_REGIONS) {
      const v = (data as Record<string, unknown>)[region];
      if (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1000) out[region] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/** Ajuste sugerido para levar a folga da região até a desejada. */
export type EaseSuggestion = {
  /** Índices em `ReadyMessage.edges.list`. */
  edges: number[];
  /** Quanto mover cada borda, em mm (positivo = para fora, alarga). */
  mmPerEdge: number;
  /** Quantas vezes as bordas atravessam a volta (metade espelhada e par contam). */
  crossings: number;
  /** Diferença de folga pedida, em mm. */
  delta: number;
};

/** Menor diferença que vale sugerir (abaixo disso, a simulação varia mais que isso). */
export const EASE_TOLERANCE_MM = 3;

/**
 * Mover uma borda `d` mm para fora alarga a volta em cerca de `d` em cada
 * lugar em que a borda atravessa a volta: então a diferença se divide pelos
 * cruzamentos. Arredonda a 0,5 mm. Sem borda que atravesse, ou com a folga já
 * perto da desejada, não sugere.
 */
export function easeSuggestion(reading: EaseReading, target: number | undefined): EaseSuggestion | null {
  // A roupa desceu da cintura: a folga ali sai perto de zero porque ela para onde agarra; não há conta certa a sugerir.
  if (target === undefined || reading.below !== undefined) return null;
  const delta = target - reading.ease;
  if (Math.abs(delta) < EASE_TOLERANCE_MM) return null;
  const crossings = reading.crossings.reduce((s, c) => s + c.count, 0);
  if (crossings === 0) return null;
  const mmPerEdge = Math.round((delta / crossings) * 2) / 2;
  if (mmPerEdge === 0) return null;
  return { edges: reading.crossings.map((c) => c.edge), mmPerEdge, crossings, delta };
}

/** Aceita "3", "3,5", "-1" (cm) e devolve mm; vazio = sem folga desejada (`null`); fora disso, "erro". */
export function parseTargetCm(text: string): number | null | "erro" {
  if (text.trim() === "") return null;
  const mm = parseCmToMm(text);
  if (mm === null || Math.abs(mm) > 1000) return "erro";
  return mm;
}

/** Uma região que mudou com o ajuste: folga antes e depois, em mm. */
export type EaseChange = { region: EaseRegion; before: number; after: number };

/**
 * O que o ajuste fez na folga de cada região (mudou pelo menos
 * `EASE_TOLERANCE_MM`), na ordem das regiões. Mostra também o que muda sem
 * querer: estreitar o joelho pela lateral move a ponta do quadril junto.
 */
export function easeChanges(before: readonly EaseReading[], after: readonly EaseReading[]): EaseChange[] {
  const out: EaseChange[] = [];
  for (const a of after) {
    const b = before.find((r) => r.region === a.region);
    if (b && Math.abs(a.ease - b.ease) >= EASE_TOLERANCE_MM) out.push({ region: a.region, before: b.ease, after: a.ease });
  }
  return out;
}
