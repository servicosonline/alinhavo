import { ESTIMATED_EFFICIENCY, fabricConsumption, type FabricConsumption, type TechPackMarker } from "@alinhavo/export/tech-pack";

/**
 * Custo da peça no topo da aba Materiais (Fase 11.10): a mesma conta da ficha técnica
 * (tecido + aviamentos + perda de corte sobre o tecido + costura + lavanderia), feita com o que
 * está cadastrado agora, para o dono custear sem gerar a ficha.
 *
 * O consumo de tecido é o da ficha que sairia agora, pela mesma função (`fabricConsumption`,
 * Fase 13.11): o risco do encaixe; sem ele, a piloto; sem ela, a estimativa pela área das peças.
 * Sem molde legível ou sem largura do tecido, vale o consumo da última ficha. Sem nada disso, o
 * custo fica parcial e diz o que falta, nunca inventa metros.
 */

export type PieceCostInput = {
  /** Tecido ligado ao produto: largura (mm) e preço por metro (centavos). */
  fabric: { widthMm: number | null; priceCents: number | null } | null;
  /** Tamanho-base da versão atual do molde e a área das peças do tecido principal nele (mm²); null sem molde. */
  base: { size: string; areaMm2: number } | null;
  /** O risco que a ficha usaria (`techPackMarker`). */
  marker: TechPackMarker | null;
  /** Consumo medido no corte da piloto, em metros por peça. */
  pilotMeters: number | null;
  /** A última ficha: os metros e o custo dela no tamanho-base. */
  techPack: { number: number; size: string; meters: number | null; totalCents: number | null } | null;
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
  /** O total tem tudo o que se sabe que a peça leva: tecido com metros e preço, aviamentos com preço e costura. */
  complete: boolean;
  /** O que falta para o custo ficar completo, em frases curtas. */
  missing: string[];
  /** O outro consumo conhecido, só para conferir; não entra na conta. */
  check: string | null;
  /** A última ficha, quando o custo dela não é mais este (algo mudou depois dela). */
  outdatedPack: { number: number; totalCents: number } | null;
};

const ok = (n: number | null | undefined): n is number => n != null && Number.isFinite(n) && n >= 0;

function metersText(m: number): string {
  return `${String(Math.round(m * 1000) / 1000).replace(".", ",")} m`;
}

type Used = { meters: number; cents: number | null; note: string };

const centsOf = (meters: number, priceCents: number | null | undefined) => (ok(priceCents) ? Math.round(meters * priceCents) : null);

function liveNote(c: FabricConsumption, meters: number, size: string): string {
  if (c.method === "nesting" && c.marker)
    return `${metersText(meters)} pelo risco nº ${c.marker.number}${c.marker.orderNumber != null ? `, o da OP nº ${c.marker.orderNumber}` : ""} (tamanho ${size})`;
  if (c.method === "pilot") return `${metersText(meters)} medidos na piloto`;
  return `${metersText(meters)} estimados com ${Math.round(ESTIMATED_EFFICIENCY * 100)}% de aproveitamento, sem risco na largura do tecido nem consumo da piloto (tamanho ${size})`;
}

/** O consumo que vale e, para conferir, o outro que se conhece. */
function consumptionOf(i: PieceCostInput): { used: Used | null; check: string | null } {
  const price = i.fabric?.priceCents;
  const pilot = ok(i.pilotMeters) && i.pilotMeters > 0 ? i.pilotMeters : null;
  const live = (extra: Pick<PieceCostInput, "marker" | "pilotMeters">) =>
    i.base ? fabricConsumption({ areaMm2: i.base.areaMm2, baseAreaMm2: i.base.areaMm2, fabric: i.fabric, ...extra }) : null;
  const now = live(i);
  if (i.base && now && now.meters !== null) {
    let check: string | null = null;
    if (now.method === "nesting" && pilot !== null) {
      const diff = Math.round((pilot / now.meters - 1) * 1000) / 10;
      const than = Math.abs(diff) < 0.1 ? "igual ao risco" : `${String(Math.abs(diff)).replace(".", ",")}% ${diff > 0 ? "a mais" : "a menos"} que o risco`;
      check = `a piloto gastou ${metersText(pilot)}, ${than}`;
    } else if (now.method === "pilot") {
      const area = live({ marker: null, pilotMeters: null });
      if (area?.meters != null) check = `pela área das peças, com ${Math.round(ESTIMATED_EFFICIENCY * 100)}% de aproveitamento, seriam ${metersText(area.meters)}`;
    }
    return { used: { meters: now.meters, cents: now.fabricCents, note: liveNote(now, now.meters, i.base.size) }, check };
  }
  if (pilot !== null) return { used: { meters: pilot, cents: centsOf(pilot, price), note: `${metersText(pilot)} medidos na piloto` }, check: null };
  const t = i.techPack;
  if (t && ok(t.meters) && t.meters > 0)
    return { used: { meters: t.meters, cents: centsOf(t.meters, price), note: `${metersText(t.meters)} da ficha nº ${t.number} (tamanho ${t.size})` }, check: null };
  return { used: null, check: null };
}

/** Só os metros, sem valor nenhum: o que vê quem não tem "Ver valores" (Fase 18.5). */
export function pieceConsumption(i: Pick<PieceCostInput, "base" | "marker" | "pilotMeters" | "techPack"> & { fabricWidthMm: number | null }): { note: string | null; check: string | null } {
  const { used, check } = consumptionOf({
    ...i,
    fabric: { widthMm: i.fabricWidthMm, priceCents: null },
    trims: [],
    sewingCents: null,
    sequenceSewingCents: null,
    laundryCents: null,
    wastePct: null,
  });
  return { note: used?.note ?? null, check };
}

export function pieceCost(input: PieceCostInput): PieceCost {
  const missing: string[] = [];
  const lines: PieceCostLine[] = [];

  const { used, check } = consumptionOf(input);
  const fabricCents = used?.cents ?? null;
  if (!input.fabric) missing.push("ligar o tecido");
  else if (!ok(input.fabric.priceCents)) missing.push("o preço do metro do tecido");
  if (!used) {
    if (!input.base) missing.push("o consumo: ligue um molde com versão salva ou informe o consumo da piloto (no grupo avançado)");
    else if (input.fabric && !input.fabric.widthMm) missing.push("o consumo: cadastre a largura do tecido ou informe o consumo da piloto (no grupo avançado)");
    else if (input.fabric) missing.push("o consumo: o molde não tem peça do tecido principal");
  }
  lines.push({ key: "tecido", label: "Tecido", cents: fabricCents, note: used?.note });

  if (ok(input.wastePct) && input.wastePct > 0) {
    lines.push({
      key: "perda",
      label: `Perda de corte (${String(input.wastePct).replace(".", ",")}% do tecido)`,
      cents: fabricCents === null ? null : Math.round((fabricCents * input.wastePct) / 100),
    });
  }

  const priced = input.trims.filter((t) => ok(t.unitPriceCents));
  const unpriced = input.trims.length - priced.length;
  // Aviamento cadastrado sem preço falta na conta (Fase 15.1); nenhum cadastrado pode estar certo.
  if (unpriced > 0) missing.push(unpriced === 1 ? "o preço de 1 aviamento" : `o preço de ${unpriced} aviamentos`);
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
  const pack = input.techPack;
  const outdatedPack = fabricCents !== null && pack?.totalCents != null && pack.totalCents !== totalCents ? { number: pack.number, totalCents: pack.totalCents } : null;
  return { lines, totalCents, complete: missing.length === 0, missing, check, outdatedPack };
}

/** Margem sobre o preço-alvo: quanto do preço sobra depois do custo (null sem preço-alvo). */
export function marginOnTarget(costCents: number, targetPriceCents: number | null): { pct: number; markup: number } | null {
  if (!ok(targetPriceCents) || targetPriceCents <= 0 || costCents <= 0) return null;
  return {
    pct: Math.round(((targetPriceCents - costCents) / targetPriceCents) * 1000) / 10,
    markup: Math.round((targetPriceCents / costCents) * 100) / 100,
  };
}
