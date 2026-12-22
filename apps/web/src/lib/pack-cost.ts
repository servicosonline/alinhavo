import type { TechPackData } from "@alinhavo/export/tech-pack";

/** Custo da peça gravado na última ficha, no tamanho-base (Fase 15.1). */
export type PackCost = {
  /** O que a ficha soma; null sem ficha ou sem o custo do tecido. Incompleto, é só um piso: o custo ainda pode subir. */
  cents: number | null;
  /** Tem tecido, costura e preço em todos os aviamentos cadastrados. Só assim entra em média ou "dentro do teto". */
  complete: boolean;
  /** O que falta, em frases curtas ("sem costura"). */
  missing: string[];
};

export const NO_PACK_COST: PackCost = { cents: null, complete: false, missing: ["sem ficha"] };

/** "1 aviamento sem preço" / "2 aviamentos sem preço". */
export function unpricedTrimsText(count: number): string {
  return `${count} ${count === 1 ? "aviamento" : "aviamentos"} sem preço`;
}

/**
 * O custo da ficha e se ele está completo. Ter um total não basta: sem costura, a ficha ainda soma tecido e
 * aviamentos (e lavanderia ou perda, se houver), e esse número não é o custo da peça. Lê também fichas antigas.
 */
export function packCost(data: TechPackData | null | undefined): PackCost {
  const size = data?.pattern?.baseSize;
  if (!data || !size) return NO_PACK_COST;
  const cents = data.operations?.totalCentsBySize?.[size] ?? data.materialCentsBySize?.[size] ?? null;
  const missing: string[] = [];
  if (cents === null) missing.push("sem o custo do tecido");
  if (data.operations?.sewingCents == null) missing.push("sem costura");
  const unpriced = (data.trims ?? []).filter((t) => t.unitPriceCents == null).length;
  if (unpriced > 0) missing.push(unpricedTrimsText(unpriced));
  return { cents, complete: missing.length === 0, missing };
}
