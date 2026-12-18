import { scalePieceByGrain } from "./edit";
import { SHRINKAGE_MAX_PCT, type PatternDocument, type ShrinkageRecord } from "./pattern";

/**
 * Encolhimento com memória (Fase 12.9). Vale sempre para o molde inteiro: o
 * registro (`doc.shrinkage`) é do documento, então ampliar uma parte só
 * deixaria o registro mentindo e o desfazer encolheria partes nunca ampliadas.
 */

export type ShrinkageInput = { warpPct: number; weftPct: number; fabricId?: string };
export type ShrinkageResult = { doc: PatternDocument; error?: string };

/** Fator de ampliação para um encolhimento de `pct`%: a peça lavada volta à medida. */
export function shrinkageFactor(pct: number): number {
  return 1 / (1 - pct / 100);
}

/** Confere um % de encolhimento (0 a SHRINKAGE_MAX_PCT). */
export function validShrinkagePct(pct: number): boolean {
  return Number.isFinite(pct) && pct >= 0 && pct <= SHRINKAGE_MAX_PCT;
}

/**
 * Amplia o molde inteiro pelo encolhimento (urdume no fio de cada parte, trama
 * na perpendicular) e grava o registro. Recusa um molde já compensado
 * (decisão 4 da Fase 12: desfaça antes e aplique de novo). `appliedAt` vem de
 * fora para a função continuar pura.
 */
export function applyShrinkage(doc: PatternDocument, input: ShrinkageInput, appliedAt: string): ShrinkageResult {
  if (doc.shrinkage) {
    return { doc, error: "O encolhimento já foi aplicado neste molde. Desfaça o encolhimento antes de aplicar outro." };
  }
  const { warpPct, weftPct, fabricId } = input;
  if (!validShrinkagePct(warpPct) || !validShrinkagePct(weftPct)) {
    return { doc, error: `Informe o encolhimento entre 0 e ${SHRINKAGE_MAX_PCT}%.` };
  }
  if (warpPct === 0 && weftPct === 0) return { doc, error: "Informe o encolhimento em pelo menos um dos sentidos." };
  if (Number.isNaN(Date.parse(appliedAt))) return { doc, error: "Data inválida." };
  const kWarp = shrinkageFactor(warpPct);
  const kWeft = shrinkageFactor(weftPct);
  const record: ShrinkageRecord = { warpPct, weftPct, appliedAt };
  if (fabricId) record.fabricId = fabricId;
  return {
    doc: { ...doc, pieces: doc.pieces.map((p) => scalePieceByGrain(p, kWarp, kWeft)), shrinkage: record },
  };
}

/**
 * Desfaz o encolhimento gravado: a conta inversa (mesmos fios, mesmo centro
 * de cada parte) e tira o registro. A volta é exata a menos do arredondamento
 * ao décimo de mm. Edições feitas depois de aplicar encolhem junto, como o
 * tecido faria.
 */
export function undoShrinkage(doc: PatternDocument): ShrinkageResult {
  const s = doc.shrinkage;
  if (!s) return { doc, error: "Este molde não tem encolhimento aplicado." };
  const kWarp = 1 / shrinkageFactor(s.warpPct);
  const kWeft = 1 / shrinkageFactor(s.weftPct);
  const next: PatternDocument = { ...doc, pieces: doc.pieces.map((p) => scalePieceByGrain(p, kWarp, kWeft)) };
  delete next.shrinkage;
  return { doc: next };
}
