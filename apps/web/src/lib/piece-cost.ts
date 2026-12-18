/**
 * Custo da peça no topo da aba Materiais (Fase 11.10): a mesma conta da ficha técnica
 * (tecido + aviamentos + perda de corte sobre o tecido + costura + lavanderia), feita com o que
 * está cadastrado agora, para o dono custear sem gerar a ficha.
 *
 * O consumo de tecido vem, nesta ordem: do medido no corte da piloto ou da última ficha técnica
 * (tamanho-base). Sem consumo, o custo fica parcial e diz o que falta, nunca inventa metros.
 */

export type PieceCostInput = {
  /** Preço do tecido ligado, em centavos por metro (null = sem tecido ou sem preço). */
  fabricPriceCents: number | null;
  /** Há tecido ligado ao produto. */
  hasFabric: boolean;
  /** Consumo medido no corte da piloto, em metros por peça. */
  pilotMeters: number | null;
  /** Consumo do tamanho-base da última ficha técnica, em metros por peça. */
  techPackMeters: { meters: number; packNumber: number; size: string } | null;
  trims: readonly { quantity: number; unitPriceCents: number | null }[];
  /** Costura/facção por peça informada à mão. */
  sewingCents: number | null;
  /** Costura pelo minuto costurado (sequência operacional × custo-minuto), usada só sem a informada. */
  sequenceSewingCents: number | null;
  laundryCents: number | null;
  wastePct: number | null;
};

export type PieceCostLine = { key: "tecido" | "perda" | "aviamentos" | "costura" | "lavanderia"; label: string; cents: number | null; note?: string };

export type PieceCost = {
  lines: PieceCostLine[];
  /** Soma das linhas com valor. */
  totalCents: number;
  /** O total tem todas as partes que faltavam para custear (tecido com metros e preço). */
  complete: boolean;
  /** O que falta para o custo ficar completo, em frases curtas. */
  missing: string[];
};

const ok = (n: number | null | undefined): n is number => n != null && Number.isFinite(n) && n >= 0;

function metersText(m: number): string {
  return `${String(Math.round(m * 1000) / 1000).replace(".", ",")} m`;
}

export function pieceCost(input: PieceCostInput): PieceCost {
  const missing: string[] = [];
  const lines: PieceCostLine[] = [];

  const consumption =
    ok(input.pilotMeters) && input.pilotMeters > 0
      ? { meters: input.pilotMeters, note: `${metersText(input.pilotMeters)} medidos na piloto` }
      : input.techPackMeters && ok(input.techPackMeters.meters) && input.techPackMeters.meters > 0
        ? {
            meters: input.techPackMeters.meters,
            note: `${metersText(input.techPackMeters.meters)} da ficha Nº ${input.techPackMeters.packNumber} (tamanho ${input.techPackMeters.size})`,
          }
        : null;

  let fabricCents: number | null = null;
  if (!input.hasFabric) missing.push("ligar o tecido");
  else if (!ok(input.fabricPriceCents)) missing.push("o preço do metro do tecido");
  if (!consumption) missing.push("o consumo: gere a ficha técnica ou informe o consumo da piloto (no grupo avançado)");
  if (consumption && input.hasFabric && ok(input.fabricPriceCents)) {
    fabricCents = Math.round(consumption.meters * input.fabricPriceCents);
  }
  lines.push({ key: "tecido", label: "Tecido", cents: fabricCents, note: consumption?.note });

  if (ok(input.wastePct) && input.wastePct > 0) {
    lines.push({
      key: "perda",
      label: `Perda de corte (${String(input.wastePct).replace(".", ",")}% do tecido)`,
      cents: fabricCents === null ? null : Math.round((fabricCents * input.wastePct) / 100),
    });
  }

  const priced = input.trims.filter((t) => ok(t.unitPriceCents));
  const unpriced = input.trims.length - priced.length;
  lines.push({
    key: "aviamentos",
    label: "Aviamentos",
    cents: priced.reduce((s, t) => s + Math.round(t.quantity * t.unitPriceCents!), 0),
    note:
      input.trims.length === 0
        ? "nenhum cadastrado"
        : unpriced > 0
          ? `${unpriced} sem preço, fora da conta`
          : undefined,
  });

  if (ok(input.sewingCents)) {
    lines.push({ key: "costura", label: "Costura / facção", cents: input.sewingCents, note: "informada" });
  } else if (ok(input.sequenceSewingCents)) {
    lines.push({ key: "costura", label: "Costura / facção", cents: input.sequenceSewingCents, note: "pelo minuto costurado" });
  } else {
    lines.push({ key: "costura", label: "Costura / facção", cents: null });
    missing.push("o valor da costura ou a sequência operacional com o custo-minuto");
  }

  if (ok(input.laundryCents) && input.laundryCents > 0) {
    lines.push({ key: "lavanderia", label: "Lavanderia / beneficiamento", cents: input.laundryCents });
  }

  const totalCents = lines.reduce((s, l) => s + (l.cents ?? 0), 0);
  return { lines, totalCents, complete: missing.length === 0, missing };
}

/** Margem sobre o preço-alvo: quanto do preço sobra depois do custo (null sem preço-alvo). */
export function marginOnTarget(costCents: number, targetPriceCents: number | null): { pct: number; markup: number } | null {
  if (!ok(targetPriceCents) || targetPriceCents <= 0 || costCents <= 0) return null;
  return {
    pct: Math.round(((targetPriceCents - costCents) / targetPriceCents) * 1000) / 10,
    markup: Math.round((targetPriceCents / costCents) * 100) / 100,
  };
}
