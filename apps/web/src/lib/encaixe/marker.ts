import { buildMarkerLayout, isNestFabricFilter, type MarkerLayout, type NestFabricFilter, type NestResult, type NestRotationMode, type PatternNestPiece, type SizeDemand } from "@alinhavo/nesting";
import { parseCmToMm } from "../units";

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
  { value: "one_way", label: "Tecido com sentido/pé (só 0°)" },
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
 * alguma peça não coube e confere as posições (`buildMarkerLayout`).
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
    return { layout: buildMarkerLayout(pieces, result.placements, input) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro no encaixe." };
  }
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
  /** Comprimento estimado na mesa convencional com 80% de aproveitamento (mm). */
  baseline80LengthMm: number;
  /** Metros economizados (positivo) ou excedentes (negativo) frente à referência de 80% de aproveitamento. */
  savedMeters: number;
  /** Economia financeira estimada neste risco (em centavos) quando o tecido tem preço/metro; null sem preço. */
  savedCents: number | null;
  /** Economia financeira estimada por peça pronta (em centavos); null sem preço. */
  savedPerGarmentCents: number | null;
};

/**
 * Calcula o ganho (ou perda) de tecido em metros e reais do risco calculado
 * frente à estimativa de corte manual/convencional (80% de aproveitamento).
 */
export function computeMarkerSavings(
  layout: Pick<MarkerLayout, "lengthMm" | "efficiency" | "demand">,
  fabricPriceCentsPerMeter?: number | null,
): MarkerSavingsSummary {
  const eff = Number.isFinite(layout.efficiency) && layout.efficiency > 0 ? layout.efficiency : 0.8;
  const baseline80LengthMm = Math.round(layout.lengthMm * (eff / 0.8));
  const savedMm = baseline80LengthMm - layout.lengthMm;
  const savedMeters = Math.round((savedMm / 1000) * 100) / 100;
  const validPrice =
    fabricPriceCentsPerMeter != null && Number.isFinite(fabricPriceCentsPerMeter) && fabricPriceCentsPerMeter > 0
      ? Math.trunc(fabricPriceCentsPerMeter)
      : null;
  const savedCents = validPrice !== null ? Math.round((savedMm / 1000) * validPrice) : null;
  const garments = Math.max(1, garmentCount(layout.demand));
  const savedPerGarmentCents = savedCents !== null ? Math.round(savedCents / garments) : null;
  return {
    baseline80LengthMm,
    savedMeters,
    savedCents,
    savedPerGarmentCents,
  };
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
