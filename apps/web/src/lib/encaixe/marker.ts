import { buildMarkerLayout, isNestFabricFilter, type MarkerConflicts, type MarkerLayout, type NestFabricFilter, type NestResult, type NestRotationMode, type PatternNestPiece, type SizeDemand } from "@alinhavo/nesting";
import { formatCm, parseCmToMm } from "../units";

/**
 * Regras da tela do Encaixe (as mesmas na tela e na Server Action): leitura
 * dos campos, limites e formatação. Medidas em mm; a tela mostra cm e m.
 */

/** Peças prontas por tamanho num risco. */
export const DEMAND_MAX = 200;
/** Cópias de peça num risco (todas as partes × demanda): acima disso o encaixe fica lento demais no navegador. */
export const PIECES_MAX = 400;
/** Largura do tecido aceita, mm (a mesma trava do banco). */
export const WIDTH_MIN = 100;
export const WIDTH_MAX = 5000;
/** Folga entre peças, mm. */
export const GAP_MAX = 50;
/** Largura usada quando o produto não tem tecido com largura. */
export const DEFAULT_WIDTH_MM = 1500;

export const ROTATION_MODES: readonly { value: NestRotationMode; label: string }[] = [
  { value: "two_way", label: "Fio nos dois sentidos (0° e 180°)" },
  { value: "one_way", label: "Tecido com sentido/pé (só 0°, não gira peças)" },
  { value: "cross_grain", label: "Permitir 90° na contrafita (0°, 90°, 180° e 270°)" },
];

export function isRotationMode(v: unknown): v is NestRotationMode {
  return v === "two_way" || v === "one_way" || v === "cross_grain";
}

export type MarkerInput = {
  demand: SizeDemand;
  widthMm: number;
  gapMm: number;
  oneWay: boolean;
  rotationMode?: NestRotationMode;
  fabricRole?: NestFabricFilter;
};

/**
 * Confere demanda e medidas digitadas. `piecesPerGarment` = cópias de
 * peça por peça pronta (partes, contando o par duas vezes).
 */
export function readMarkerInput(
  sizes: readonly string[],
  raw: {
    demand: Record<string, string>;
    width: string;
    gap: string;
    oneWay?: boolean;
    rotationMode?: NestRotationMode;
    fabricRole?: NestFabricFilter;
  },
  piecesPerGarment: number,
): { input: MarkerInput } | { error: string } {
  const demand: SizeDemand = {};
  for (const size of sizes) {
    const text = (raw.demand[size] ?? "").trim();
    if (text === "") continue;
    if (!/^\d+$/.test(text) || Number(text) > DEMAND_MAX) return { error: `Quantidade do tamanho ${size}: use um número inteiro de 0 a ${DEMAND_MAX}.` };
    if (Number(text) > 0) demand[size] = Number(text);
  }
  const garments = garmentCount(demand);
  if (garments === 0) return { error: "Peça pelo menos uma peça em algum tamanho." };
  if (garments * piecesPerGarment > PIECES_MAX) return { error: `Risco grande demais para o navegador (até ${PIECES_MAX} peças cortadas). Divida a demanda em mais de um risco.` };

  const widthMm = parseCmToMm(raw.width);
  if (widthMm === null || widthMm < WIDTH_MIN || widthMm > WIDTH_MAX)
    return { error: `Largura do tecido: de ${WIDTH_MIN / 10} a ${WIDTH_MAX / 10} cm.` };
  const gapMm = raw.gap.trim() === "" ? 0 : parseCmToMm(raw.gap);
  if (gapMm === null || gapMm < 0 || gapMm > GAP_MAX) return { error: `Folga entre peças: de 0 a ${GAP_MAX / 10} cm.` };
  const mode: NestRotationMode = raw.rotationMode ?? (raw.oneWay ? "one_way" : "two_way");
  const role: NestFabricFilter = raw.fabricRole && isNestFabricFilter(raw.fabricRole) ? raw.fabricRole : "principal";
  return {
    input: {
      demand,
      widthMm: Math.round(widthMm),
      gapMm,
      oneWay: mode === "one_way",
      ...(raw.rotationMode !== undefined ? { rotationMode: mode } : {}),
      ...(role !== "principal" ? { fabricRole: role } : {}),
    },
  };
}

/** Confere uma entrada que chegou do navegador (Server Action). */
export function checkMarkerInput(sizes: readonly string[], input: unknown): MarkerInput | null {
  if (typeof input !== "object" || input === null) return null;
  const i = input as Record<string, unknown>;
  if (typeof i.demand !== "object" || i.demand === null || Array.isArray(i.demand)) return null;
  const demand: SizeDemand = {};
  for (const [size, q] of Object.entries(i.demand as Record<string, unknown>)) {
    if (!sizes.includes(size) || !Number.isInteger(q) || (q as number) < 1 || (q as number) > DEMAND_MAX) return null;
    demand[size] = q as number;
  }
  if (garmentCount(demand) === 0) return null;
  const { widthMm, gapMm, oneWay, rotationMode, fabricRole } = i;
  if (!Number.isInteger(widthMm) || (widthMm as number) < WIDTH_MIN || (widthMm as number) > WIDTH_MAX) return null;
  if (typeof gapMm !== "number" || !(gapMm >= 0 && gapMm <= GAP_MAX)) return null;
  if (typeof oneWay !== "boolean") return null;
  if (rotationMode !== undefined && !isRotationMode(rotationMode)) return null;
  if (fabricRole !== undefined && !isNestFabricFilter(fabricRole)) return null;
  return {
    demand,
    widthMm: widthMm as number,
    gapMm,
    oneWay: rotationMode ? rotationMode === "one_way" : oneWay,
    ...(rotationMode !== undefined ? { rotationMode } : {}),
    ...(fabricRole !== undefined && fabricRole !== "principal" ? { fabricRole } : {}),
  };
}

/**
 * O risco de um encaixe terminado (na tela ou na fila): recusa quando
 * alguma peça não coube e confere as posições (`buildMarkerLayout`). Sobreposição
 * não recusa aqui: a tela mostra em vermelho e não deixa salvar, e o servidor confere.
 */
export function layoutFromRun(
  pieces: readonly PatternNestPiece[],
  result: Pick<NestResult, "placements" | "unplaced">,
  input: MarkerInput,
): { layout: MarkerLayout } | { error: string } {
  if (result.unplaced.length > 0) {
    const names = [...new Set(result.unplaced.map((u) => pieces.find((p) => p.id === u.pieceId)?.name ?? u.pieceId))];
    return { error: `Não couberam na largura do tecido: ${names.join(", ")}.` };
  }
  try {
    return { layout: buildMarkerLayout(pieces, result.placements, input, { allowOverlap: true }) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro no encaixe." };
  }
}

/** Os campos com que um risco salvo foi feito, para salvar de novo depois de mexer à mão. */
export function layoutInput(layout: MarkerLayout): MarkerInput {
  return {
    demand: { ...layout.demand },
    widthMm: layout.widthMm,
    gapMm: layout.gapMm,
    oneWay: layout.oneWay,
    ...(layout.rotationMode ? { rotationMode: layout.rotationMode } : {}),
    ...(layout.fabricRole ? { fabricRole: layout.fabricRole } : {}),
  };
}

/** "Frente (M)"; a segunda peça de um par diz "par". */
export function placementLabel(layout: Pick<MarkerLayout, "pieces" | "placements">, index: number): string {
  const id = layout.placements[index]?.pieceId;
  const piece = layout.pieces.find((p) => p.id === id);
  return piece ? `${piece.name}${piece.pairCopy ? ", par" : ""} (${piece.size})` : "Peça";
}

/** Quais peças se sobrepõem e o que fazer (padrão: por que o risco ainda não pode ser salvo). */
export function conflictText(layout: MarkerLayout, conflicts: MarkerConflicts, advice = "Separe as peças em vermelho para salvar."): string {
  const first = conflicts[0];
  if (!first) return "";
  const pair = `${placementLabel(layout, first[0])} e ${placementLabel(layout, first[1])}`;
  const more = conflicts.length > 1 ? `, e mais ${conflicts.length - 1} ${conflicts.length === 2 ? "par" : "pares"} de peças` : "";
  const what = layout.gapMm > 0 ? `se sobrepõem ou estão mais perto que a folga de ${formatCm(layout.gapMm)} cm` : "se sobrepõem";
  return `${pair}${more} ${what}. ${advice}`;
}

export function garmentCount(demand: SizeDemand): number {
  return Object.values(demand).reduce((s, q) => s + q, 0);
}

const pct = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const m2 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 0.8123 → "81,2%" */
export const formatEfficiency = (e: number) => `${pct.format(e * 100)}%`;
/** 3148.6 mm → "3,15 m" */
export const formatMeters = (mm: number) => `${m2.format(mm / 1000)} m`;
/** Tecido por peça pronta (comprimento do risco ÷ peças), "0,45 m". */
export const formatPerGarment = (lengthMm: number, demand: SizeDemand) => {
  const n = garmentCount(demand);
  return n > 0 ? formatMeters(lengthMm / n) : "—";
};
/** { P: 2, M: 3 } → "P 2 · M 3", na ordem da grade. */
export const formatDemand = (sizes: readonly string[], demand: Record<string, number>) =>
  sizes
    .filter((s) => demand[s])
    .map((s) => `${s} ${demand[s]}`)
    .join(" · ");

/** Larguras úteis de rolo mais comuns nas confecções brasileiras (cm). */
export const COMMON_FABRIC_WIDTHS_CM: readonly { cm: string; label: string }[] = [
  { cm: "120", label: "120 cm (Renda / Tule)" },
  { cm: "140", label: "140 cm (Plano / Viscose)" },
  { cm: "150", label: "150 cm (Sarja / Crepe / Tricoline)" },
  { cm: "160", label: "160 cm (Jeans / Moletom)" },
  { cm: "180", label: "180 cm (Malha aberta / Suplex)" },
];

/**
 * Curvas comerciais para preencher a grade em 1 clique. A curva é um formato
 * (quanto vai nas pontas e quanto no meio), não uma lista fixa: ela se adapta
 * ao número de tamanhos da grade (1-2-1 em 3, 1-2-2-1 em 4, 1-2-2-2-2-1 em 6).
 */
export type GradeCurve = {
  id: string;
  /** Peças no menor e no maior tamanho. */
  ends: number;
  /** Peças em cada tamanho do meio. */
  middle: number;
};

export const COMMON_GRADE_CURVES: readonly GradeCurve[] = [
  { id: "um-por-tamanho", ends: 1, middle: 1 },
  { id: "curva-1-2", ends: 1, middle: 2 },
  { id: "curva-2-4", ends: 2, middle: 4 },
];

/** Aproveitamento de referência quando a confecção não informou o dela (Resultados › Como era antes). */
export const DEFAULT_REFERENCE_EFFICIENCY = 0.8;

/** Ponta de enfesto por folha (3 cm), a mesma de `SPREAD_END_ALLOWANCE_MM` na Ordem de Corte. */
export const SPREAD_END_MM = 30;

/** A referência da comparação: a medida da confecção (em %) ou os 80% gerais. */
export type MarkerReference = { efficiency: number; source: "org" | "default" };

export function markerReference(orgEfficiencyPct: number | null | undefined): MarkerReference {
  const pct = orgEfficiencyPct == null ? NaN : Number(orgEfficiencyPct);
  return pct > 0 && pct <= 100 ? { efficiency: pct / 100, source: "org" } : { efficiency: DEFAULT_REFERENCE_EFFICIENCY, source: "default" };
}

/**
 * O risco frente à referência (Fase 11.6): a frase da busca de um risco melhor. `above` diz se o risco
 * passa da referência; o texto nomeia de onde ela vem (a mesa da confecção, em Resultados, ou os 80% comuns).
 */
export function referenceVerdict(efficiency: number, reference: MarkerReference): { above: boolean; text: string } {
  const name = reference.source === "org" ? `da mesa da confecção (${formatEfficiency(reference.efficiency)})` : `de referência (${formatEfficiency(reference.efficiency)}, a média comum de mesa manual)`;
  const diff = (efficiency - reference.efficiency) * 100;
  if (diff >= 0) return { above: true, text: `Acima do aproveitamento ${name}.` };
  return { above: false, text: `${pct.format(-diff)} ponto${-diff >= 1.95 ? "s" : ""} abaixo do aproveitamento ${name}.` };
}

export type GradeCurveResult =
  | { ok: true; label: string; demand: Record<string, number>; summary: string }
  | { ok: false; label: string; reason: string };

/**
 * A curva aplicada à grade. Toda a grade recebe peça (nenhum tamanho fica de
 * fora); a curva com pontas e meio diferentes só vale com 3 tamanhos ou mais.
 */
export function gradeCurveFor(curve: GradeCurve, sizes: readonly string[]): GradeCurveResult {
  const n = sizes.length;
  const flat = curve.ends === curve.middle;
  if (flat) {
    const demand = Object.fromEntries(sizes.map((s) => [s, curve.ends]));
    return { ok: true, label: `${curve.ends} por tam.`, demand, summary: formatDemand(sizes, demand) };
  }
  if (n < 3) {
    return {
      ok: false,
      label: `Curva ${curve.ends}-${curve.middle}-${curve.ends}`,
      reason: `A curva precisa de pelo menos 3 tamanhos (pontas e meio); esta grade tem ${n}.`,
    };
  }
  const values = sizes.map((_, i) => (i === 0 || i === n - 1 ? curve.ends : curve.middle));
  const demand = Object.fromEntries(sizes.map((s, i) => [s, values[i]!]));
  return { ok: true, label: `Curva ${values.join("-")}`, demand, summary: formatDemand(sizes, demand) };
}

export type MarkerSavingsSummary = {
  /** Aproveitamento de referência usado (0..1). */
  referenceEfficiency: number;
  /** Comprimento que a mesma área pediria com o aproveitamento de referência (mm). */
  baselineLengthMm: number;
  /** Metros economizados (positivo) ou excedentes (negativo) por folha, frente à referência. */
  savedMeters: number;
  /** Economia financeira estimada por folha (em centavos) quando o tecido tem preço/metro; null sem preço. */
  savedCents: number | null;
  /** Economia financeira estimada por peça pronta (em centavos); null sem preço. */
  savedPerGarmentCents: number | null;
};

const validPriceCents = (v: number | null | undefined) => (v != null && Number.isFinite(v) && v > 0 ? Math.trunc(v) : null);

/**
 * Ganho (ou perda) de tecido em metros e reais do risco calculado frente ao
 * aproveitamento de referência: a mesma área de peças, cortada com o
 * aproveitamento de antes, pediria `comprimento × aproveitamento ÷ referência`.
 */
export function computeMarkerSavings(
  layout: Pick<MarkerLayout, "lengthMm" | "efficiency" | "demand">,
  fabricPriceCentsPerMeter?: number | null,
  referenceEfficiency: number = DEFAULT_REFERENCE_EFFICIENCY,
): MarkerSavingsSummary {
  const ref = referenceEfficiency > 0 && referenceEfficiency <= 1 ? referenceEfficiency : DEFAULT_REFERENCE_EFFICIENCY;
  const eff = Number.isFinite(layout.efficiency) && layout.efficiency > 0 ? layout.efficiency : ref;
  const baselineLengthMm = Math.round(layout.lengthMm * (eff / ref));
  const savedMm = baselineLengthMm - layout.lengthMm;
  const savedMeters = Math.round((savedMm / 1000) * 100) / 100;
  const price = validPriceCents(fabricPriceCentsPerMeter);
  const savedCents = price !== null ? Math.round((savedMm / 1000) * price) : null;
  const garments = Math.max(1, garmentCount(layout.demand));
  const savedPerGarmentCents = savedCents !== null ? Math.round(savedCents / garments) : null;
  return { referenceEfficiency: ref, baselineLengthMm, savedMeters, savedCents, savedPerGarmentCents };
}

/** Folhas para cortar ao menos `targets` de cada tamanho com o risco de `demand` peças por folha. */
export function pliesForTargets(demand: SizeDemand, targets: SizeDemand): { plies: number; impossible: string[] } {
  let plies = 0;
  const impossible: string[] = [];
  for (const [size, want] of Object.entries(targets)) {
    if (!(want > 0)) continue;
    const per = demand[size] ?? 0;
    if (per <= 0) {
      impossible.push(size);
      continue;
    }
    plies = Math.max(plies, Math.ceil(want / per));
  }
  return { plies, impossible };
}

export type SpreadSummary = {
  plies: number;
  /** Comprimento de uma folha na mesa: o risco + as pontas (mm). */
  sheetLengthMm: number;
  totalMeters: number;
  /** Peso (kg) com gramatura e largura; null sem eles. */
  totalKg: number | null;
  /** Peças prontas por tamanho no enfesto inteiro. */
  produced: SizeDemand;
  garments: number;
  /** Economia do enfesto inteiro frente à referência (m e centavos; negativo = gasta mais). */
  savedMeters: number;
  savedCents: number | null;
  /** O risco gasta mais que a referência. */
  worseThanReference: boolean;
};

/**
 * Plano de enfesto do risco: folhas × (comprimento + pontas), peso, peças por
 * tamanho e a economia do enfesto inteiro frente à referência. As pontas
 * entram nos dois lados da comparação, então não mudam a economia.
 */
export function spreadSummary(
  layout: Pick<MarkerLayout, "lengthMm" | "efficiency" | "demand" | "widthMm">,
  opts: { plies: number; priceCentsPerMeter?: number | null; weightGsm?: number | null; referenceEfficiency?: number },
): SpreadSummary {
  const plies = Math.max(0, Math.trunc(opts.plies));
  const sheetLengthMm = layout.lengthMm + SPREAD_END_MM;
  const totalMeters = Math.round(((plies * sheetLengthMm) / 1000) * 100) / 100;
  const gsm = opts.weightGsm != null && opts.weightGsm > 0 ? opts.weightGsm : null;
  const totalKg = gsm && layout.widthMm > 0 ? Math.round(((totalMeters * (layout.widthMm / 1000) * gsm) / 1000) * 100) / 100 : null;
  const produced = Object.fromEntries(Object.entries(layout.demand).map(([s, q]) => [s, q * plies]));
  const one = computeMarkerSavings(layout, opts.priceCentsPerMeter, opts.referenceEfficiency);
  const savedMm = (one.baselineLengthMm - layout.lengthMm) * plies;
  const price = validPriceCents(opts.priceCentsPerMeter);
  return {
    plies,
    sheetLengthMm,
    totalMeters,
    totalKg,
    produced,
    garments: garmentCount(layout.demand) * plies,
    savedMeters: Math.round((savedMm / 1000) * 100) / 100,
    savedCents: price !== null ? Math.round((savedMm / 1000) * price) : null,
    worseThanReference: layout.efficiency < one.referenceEfficiency,
  };
}

/** O que tentar quando o risco sai pior que a referência. */
export function worseMarkerTips(opts: { rotationMode: NestRotationMode | null; garmentsPerPly: number; sizesInMarker: number }): string[] {
  const tips: string[] = [];
  if (opts.rotationMode !== "cross_grain" && opts.rotationMode !== "one_way")
    tips.push("Se o tecido não tem sentido nem listra, tente permitir 90° na contrafita.");
  if (opts.rotationMode === "one_way") tips.push("Se o tecido aceita, tente o fio nos dois sentidos (0° e 180°).");
  if (opts.garmentsPerPly < 4 || opts.sizesInMarker < 3)
    tips.push("Junte mais tamanhos no mesmo risco (uma curva maior): peças grandes e pequenas juntas deixam menos buraco.");
  tips.push("Confira a largura útil: ela é medida de ourela a ourela, sem a ourela.");
  return tips;
}

/**
 * Poka-Yoke de sala de corte: identifica peças tipicamente simétricas/pares
 * (manga, perna, frente/costas de calça, punho, bolso lateral) que estão
 * configuradas como 1x sem dobra (`fold`) e sem `cutPair` (cortar par espelhado).
 */
export function findUnpairedSymmetricPieces(
  pieces: readonly { id: string; name: string; fold?: number; cutPair?: true; placement?: { leg?: string; arm?: string } }[],
): string[] {
  const out: string[] = [];
  for (const p of pieces) {
    if (p.fold !== undefined || p.cutPair) continue;
    const norm = p.name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase();
    const looksPaired =
      Boolean(p.placement?.arm || p.placement?.leg) ||
      /\b(manga|punho|perna|gancho|bolso\s+lateral|frente\s+calca|costas\s+calca|recorte\s+lateral)\b/.test(norm);
    if (looksPaired) out.push(p.name);
  }
  return out;
}

/** Cor de cada tamanho no risco (pela posição na grade). */
const SIZE_COLORS = ["#c9d8e8", "#f1d7b8", "#cfe3c7", "#e8cde0", "#f3e6a8", "#d5d0ec", "#bfe1df", "#efc9c3"];
export const sizeColor = (sizes: readonly string[], size: string) => SIZE_COLORS[Math.max(0, sizes.indexOf(size)) % SIZE_COLORS.length]!;
