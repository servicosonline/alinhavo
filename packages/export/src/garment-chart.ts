import {
  GARMENT_MEASURE_KEYS,
  GARMENT_MEASURE_NAME,
  garmentMeasurements,
  isGarmentMeasureKey,
  washedPattern,
  type GarmentMeasureKey,
  type PatternDocument,
} from "@alinhavo/geometry";

/**
 * Tabela da peça pronta (Fase 12.11): as medidas do molde por tamanho, na
 * linha de costura, antes e depois da lavanderia, e o que a modelista mediu na
 * piloto. É o que a facção e o controle de qualidade conferem (Portão 2); a
 * tabela do corpo (`sizeChart`) continua à parte.
 */

/** O que foi medido na piloto: um tamanho, antes ou depois da lavanderia, em mm. */
export type PilotMeasurements = { size: string; washed: boolean; values: Partial<Record<GarmentMeasureKey, number>> };

export type GarmentChartRow = {
  key: GarmentMeasureKey;
  name: string;
  toleranceMm: number;
  /** Como sai da costura. */
  bySizeMm: Record<string, number>;
  /** Depois da lavanderia; sem o encolhimento do tecido, não existe ("a confirmar"). */
  washedBySizeMm?: Record<string, number>;
};

export type GarmentChart = {
  sizes: string[];
  rows: GarmentChartRow[];
  /** Encolhimento do tecido usado na conta (%); null = o tecido não tem os dois cadastrados. */
  washedBy: { warpPct: number; weftPct: number } | null;
  pilot?: PilotMeasurements;
  /** O que ficou de fora e por quê. */
  warnings: string[];
};

/**
 * Tolerância (± mm) de cada medida pronta, pelas zonas da 9.2: volta do corpo
 * 1,0 cm, decote 0,2 cm, o resto 0,5 cm. Pela chave, e não pelo nome, para a
 * regra da tabela do corpo não mudar junto.
 */
export const GARMENT_TOLERANCE_MM: Record<GarmentMeasureKey, number> = {
  cintura: 10,
  quadril: 10,
  barra: 10,
  decote: 2,
  gancho_frente: 5,
  gancho_costas: 5,
  coxa: 5,
  joelho: 5,
  boca: 5,
  entrepernas: 5,
  lateral: 5,
  ombro: 5,
  cava: 5,
  boca_manga: 5,
};

/** Lê as medidas da piloto vindas do banco; o que não serve fica de fora. */
export function readPilotMeasurements(raw: unknown): PilotMeasurements | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { size, washed, values } = raw as Record<string, unknown>;
  if (typeof size !== "string" || !size || typeof washed !== "boolean" || !values || typeof values !== "object") return null;
  const entries = Object.entries(values).filter(([k, v]) => isGarmentMeasureKey(k) && typeof v === "number" && Number.isFinite(v) && v > 0);
  return entries.length > 0 ? { size, washed, values: Object.fromEntries(entries) as PilotMeasurements["values"] } : null;
}

/** A tabela: cada tamanho com o documento que o tem (dois blocos, Fase 12.10). Null se nada foi medido. */
export function garmentChartOf(
  sizes: readonly { size: string; doc: PatternDocument }[],
  fabric: { shrinkageWarpPct?: number | null; shrinkageWeftPct?: number | null } | null,
  pilot?: PilotMeasurements | null,
): GarmentChart | null {
  const warp = fabric?.shrinkageWarpPct;
  const weft = fabric?.shrinkageWeftPct;
  const washedBy = warp != null && weft != null ? { warpPct: warp, weftPct: weft } : null;
  const washedDocs = new Map<PatternDocument, PatternDocument>();
  const warnings = new Set<string>();
  const measured = sizes.map(({ size, doc }) => {
    const before = garmentMeasurements(doc, size);
    before.warnings.forEach((w) => warnings.add(w));
    if (washedBy && !washedDocs.has(doc)) washedDocs.set(doc, washedPattern(doc, washedBy.warpPct, washedBy.weftPct));
    return { size, before: before.values, after: washedBy ? garmentMeasurements(washedDocs.get(doc)!, size).values : null };
  });
  const column = (key: GarmentMeasureKey, pick: (m: (typeof measured)[number]) => Partial<Record<GarmentMeasureKey, number>> | null) =>
    Object.fromEntries(measured.flatMap((m) => (pick(m)?.[key] !== undefined ? [[m.size, pick(m)![key]!]] : [])));
  const rows = GARMENT_MEASURE_KEYS.filter((k) => measured.some((m) => m.before[k] !== undefined)).map(
    (key): GarmentChartRow => ({
      key,
      name: GARMENT_MEASURE_NAME[key],
      toleranceMm: GARMENT_TOLERANCE_MM[key],
      bySizeMm: column(key, (m) => m.before),
      ...(washedBy ? { washedBySizeMm: column(key, (m) => m.after) } : {}),
    }),
  );
  if (rows.length === 0) return null;
  return { sizes: sizes.map((s) => s.size), rows, washedBy, ...(pilot ? { pilot } : {}), warnings: [...warnings] };
}

export type PilotComparison = {
  key: GarmentMeasureKey;
  name: string;
  /** A medida do molde na mesma condição (antes ou depois da lavanderia); null se não há. */
  patternMm: number | null;
  pilotMm: number;
  diffMm: number | null;
  /** Fora da tolerância da medida. */
  out: boolean;
};

/** A piloto ao lado do molde, no tamanho e na condição em que ela foi medida. */
export function pilotComparison(chart: GarmentChart): PilotComparison[] {
  const pilot = chart.pilot;
  if (!pilot) return [];
  return GARMENT_MEASURE_KEYS.flatMap((key) => {
    const pilotMm = pilot.values[key];
    if (pilotMm === undefined) return [];
    const row = chart.rows.find((r) => r.key === key);
    const patternMm = (pilot.washed ? row?.washedBySizeMm : row?.bySizeMm)?.[pilot.size] ?? null;
    const diffMm = patternMm === null ? null : Math.round((pilotMm - patternMm) * 10) / 10;
    return [{ key, name: GARMENT_MEASURE_NAME[key], patternMm, pilotMm, diffMm, out: diffMm !== null && Math.abs(diffMm) > GARMENT_TOLERANCE_MM[key] }];
  });
}

/** As medidas que a tela deixa preencher: as da tabela e as já medidas na piloto, para salvar de novo não perder nenhuma. */
export function pilotFields(chart: GarmentChart): { key: GarmentMeasureKey; name: string }[] {
  return GARMENT_MEASURE_KEYS.filter((k) => chart.rows.some((r) => r.key === k) || chart.pilot?.values[k] !== undefined).map((key) => ({
    key,
    name: GARMENT_MEASURE_NAME[key],
  }));
}

const pct = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

/** De onde sai a coluna "depois da lavanderia". */
export function washedNote(chart: GarmentChart): string {
  return chart.washedBy
    ? `Depois da lavanderia: molde reduzido pelo encolhimento do tecido (urdume ${pct.format(chart.washedBy.warpPct)}%, trama ${pct.format(chart.washedBy.weftPct)}%).`
    : "Depois da lavanderia: a confirmar. Cadastre o encolhimento do tecido (urdume e trama).";
}

/** "Piloto tamanho 40, medida depois da lavanderia". */
export function pilotTitle(pilot: PilotMeasurements): string {
  return `Piloto tamanho ${pilot.size}, medida ${pilot.washed ? "depois" : "antes"} da lavanderia`;
}
