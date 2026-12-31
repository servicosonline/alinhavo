import { cutPieces, FABRIC_ROLE_PT, FABRIC_ROLES, totalCutArea, type FabricRole, type PatternDocument } from "@alinhavo/geometry";
import { flatSketch, type FlatSketch } from "./flat-sketch";
import { garmentChartOf, type GarmentChart, type PilotMeasurements } from "./garment-chart";

export * from "./garment-chart";

/**
 * Ficha técnica: os dados montados a partir do molde, do tecido e dos
 * aviamentos (formato 1, o que fica salvo em tech_packs.data). Pura: o app
 * busca os dados e grava; aqui só se calcula.
 *
 * Consumo de tecido: área das peças do tecido principal (com margem) ÷
 * aproveitamento ÷ largura. Forro, contraste e entretela são outro tecido: não
 * entram nos metros nem no custo, e a ficha diz que ficaram de fora (`otherRoles`).
 * Com um risco do tecido principal salvo no Encaixe para a mesma versão do
 * molde e a mesma largura do tecido (nunca o de forro, contraste, entretela
 * ou de tudo junto), o aproveitamento é o MEDIDO nesse risco (method
 * "nesting"); sem ele, vale o consumo medido no corte da piloto, que é do
 * tamanho-base e vai aos outros pela área das peças (method "pilot"); sem os
 * dois, é o ESTIMADO de 80% (method "area"), sempre marcado como estimativa.
 * A regra é uma só (`fabricConsumption`, Fase 13.11) e vale também para o
 * custo da peça na aba Materiais. Medidas em mm e mm², pesos em g, dinheiro em centavos.
 */

/** Aproveitamento estimado do tecido no corte (sem encaixe), de 0 a 1. */
export const ESTIMATED_EFFICIENCY = 0.8;
/** Limite de desperdício no encaixe (1 - aproveitamento) a partir do qual emitimos alerta (15%). */
export const HIGH_WASTE_THRESHOLD = 0.15;

export type TechPackStage = "desenvolvimento" | "piloto" | "definitiva";

export type TechPackReissuedFrom = {
  id: string;
  reference: string | null;
  name: string;
  fabricChanged: boolean;
};

export type TechPackConsumptionStages = {
  /** Consumo estimado pela área das peças no tamanho-base (aproveitamento de 80%), em m. */
  estimatedBaseMeters: number | null;
  /** Consumo medido no corte da peça-piloto (informado pela estilista/modelista), em m. */
  pilotMeters: number | null;
  /** Consumo medido no risco do encaixe no tamanho-base, em m. */
  nestingBaseMeters: number | null;
  /** Desperdício medido no risco do encaixe (1 - efficiency), em % (0 a 100); null sem encaixe. */
  nestingWastePct: number | null;
  /** True quando o risco fica abaixo do aproveitamento de referência da confecção ou, sem ela, o desperdício passa de 15%. */
  highWasteAlert: boolean;
  /** Aproveitamento de antes da confecção usado no alerta (0..1); ausente = regra dos 15% (e fichas antigas). */
  referenceEfficiency?: number;
};

export type TechPackSourcingMode = "propria" | "private_label";

/** No PDF e na planilha de quem não vê valores em reais (Fase 18.5). */
export const VALUES_HIDDEN_NOTE = "Valores em reais ocultos para o acesso de quem baixou esta ficha.";

export const SOURCING_MODE_PT: Record<TechPackSourcingMode, string> = {
  propria: "Produção própria",
  private_label: "Compra pronta (private label)",
};

export const SEWING_MACHINES = [
  "Reta 1 agulha",
  "Reta 2 agulhas",
  "Overloque 3 fios",
  "Overloque 4 fios (Ponto cadeia)",
  "Overloque 5 fios (Interloque)",
  "Galoneira / Cobertura",
  "Travete",
  "Caseadeira",
  "Botoneira",
  "Fechadeira de braço",
  "Elastiqueira",
  "Manual / Passadoria / Acabamento",
] as const;

export type OperationalStep = {
  order: number;
  operation: string;
  machine: string;
  timeMinutes: number;
  seamAllowanceCm?: number | null;
  notes?: string | null;
};

export type MinuteCostSummary = {
  totalMinutes: number;
  minuteCostCents: number | null;
  /** Custo de costura calculado pelo tempo padrão × custo-minuto (centavos/peça); null se faltar tempo ou custo-minuto. */
  calculatedSewingCents: number | null;
  /** True quando o valor pago/cobrado por peça (`rateCents`) está abaixo do custo calculado pelo minuto costurado. */
  belowMinuteCostAlert: boolean;
  /** Prejuízo estimado por peça em centavos quando `belowMinuteCostAlert` é true; 0 caso contrário. */
  deficitPerPieceCents: number;
};

/** Normaliza e valida um array de etapas da sequência operacional (vindo do banco ou formulário). */
export function readOperationalSequence(raw: unknown): OperationalStep[] {
  if (!Array.isArray(raw)) return [];
  const out: OperationalStep[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const rec = item as Record<string, unknown>;
    const operation = typeof rec.operation === "string" ? rec.operation.trim().slice(0, 160) : "";
    if (!operation) continue;
    const machine = typeof rec.machine === "string" && rec.machine.trim() ? rec.machine.trim().slice(0, 80) : "Reta 1 agulha";
    const rawTime = Number(rec.timeMinutes);
    const timeMinutes = Number.isFinite(rawTime) && rawTime >= 0 && rawTime <= 600 ? Math.round(rawTime * 100) / 100 : 0;
    const rawSeam = rec.seamAllowanceCm == null || rec.seamAllowanceCm === "" ? null : Number(rec.seamAllowanceCm);
    const seamAllowanceCm =
      rawSeam !== null && Number.isFinite(rawSeam) && rawSeam >= 0 && rawSeam <= 20 ? Math.round(rawSeam * 100) / 100 : null;
    const notes = typeof rec.notes === "string" && rec.notes.trim() ? rec.notes.trim().slice(0, 240) : null;
    out.push({
      order: out.length + 1,
      operation,
      machine,
      timeMinutes,
      ...(seamAllowanceCm !== null ? { seamAllowanceCm } : {}),
      ...(notes ? { notes } : {}),
    });
    if (out.length >= 60) break;
  }
  return out;
}

/**
 * Calcula o tempo padrão total (min), o custo de mão de obra pelo minuto costurado
 * e o alerta Poka-Yoke caso o valor pago/cobrado por peça esteja abaixo do custo-minuto.
 */
export function summarizeOperationalCost(
  steps: OperationalStep[],
  minuteCostCents: number | null | undefined,
  rateCents?: number | null,
): MinuteCostSummary {
  const totalMinutes = Math.round(steps.reduce((s, st) => s + (Number.isFinite(st.timeMinutes) && st.timeMinutes > 0 ? st.timeMinutes : 0), 0) * 100) / 100;
  const validMinuteCost =
    minuteCostCents != null && Number.isFinite(minuteCostCents) && minuteCostCents > 0 ? Math.trunc(minuteCostCents) : null;
  const calculatedSewingCents =
    totalMinutes > 0 && validMinuteCost !== null ? Math.round((totalMinutes * validMinuteCost)) : null;
  const validRate = rateCents != null && Number.isFinite(rateCents) && rateCents >= 0 ? Math.trunc(rateCents) : null;
  const deficitPerPieceCents =
    calculatedSewingCents !== null && validRate !== null && validRate < calculatedSewingCents
      ? calculatedSewingCents - validRate
      : 0;
  return {
    totalMinutes,
    minuteCostCents: validMinuteCost,
    calculatedSewingCents,
    belowMinuteCostAlert: deficitPerPieceCents > 0,
    deficitPerPieceCents,
  };
}

export type TechPackInput = {
  generatedAt: string;
  product: {
    reference: string | null;
    name: string;
    status: string;
    collection: string | null;
    mixTier?: "basico" | "elaborado" | "fashion" | null;
    targetPriceCents?: number | null;
    costCeilingCents?: number | null;
    sealedAt?: string | null;
    reissuedFrom?: TechPackReissuedFrom | null;
    pilotConsumptionM?: number | null;
    sourcingMode?: TechPackSourcingMode | null;
    surfaceBriefing?: string | null;
    laundryBriefing?: string | null;
  };
  pattern: { name: string; version: number; document: PatternDocument };
  /**
   * O outro bloco do modelo (Fase 12.10: o molde separado em regular e plus).
   * A ficha junta as duas grades: os tamanhos dele saem deste documento.
   */
  block?: TechPackBlockInput | null;
  fabric: {
    /** Id do tecido cadastrado (confere o tecido do encolhimento aplicado ao molde). */
    id?: string | null;
    name: string;
    composition: string | null;
    widthMm: number | null;
    weightGsm: number | null;
    priceCents: number | null;
    pricePerKgCents?: number | null;
    shrinkageWarpPct?: number | null;
    shrinkageWeftPct?: number | null;
  } | null;
  trims: { name: string; quantity: number; unit: string; unitPriceCents: number | null }[];
  /** Custos operacionais por peça (costura/facção, lavanderia e perda de corte sobre o tecido). */
  operations?: {
    sewingCents?: number | null;
    laundryCents?: number | null;
    wastePct?: number | null;
  } | null;
  /** Tabela de medidas de referência ligada ao produto ou ao molde (medidas em mm por tamanho e tolerância opcional ± mm). */
  sizeChart?: {
    name: string;
    sizes: string[];
    /** `estimatedSizes`: tamanhos em que o valor é estimativa da tabela estendida, não medida (Fase 12.15; opcional). */
    rows: { name: string; toleranceMm?: number | null; bySizeMm: Record<string, number>; estimatedSizes?: string[] }[];
  } | null;
  /** Medidas tiradas na peça-piloto (Fase 12.11): saem ao lado das do molde. */
  pilotMeasurements?: PilotMeasurements | null;
  /** Último risco do tecido principal nesta versão do molde (o app escolhe; aqui só se confere a largura). */
  marker?: TechPackMarker | null;
  /** Texto técnico do produto (escrito pela equipe, com sugestão da IA); vazio fica de fora. */
  technicalDescription?: string | null;
  /** Rodadas do diário de provas de caimento registradas até a emissão da ficha. */
  fittings?: {
    number: number;
    fittedOn: string;
    size: string | null;
    result: "aprovada" | "ajustar" | "descartar";
    notes: { label: string; text: string }[];
    note: string | null;
  }[];
  /** Histórico de revisões do lacre da peça-piloto. */
  seals?: {
    revision: number;
    action: "lacre" | "destrave";
    reason: string | null;
    createdAt: string;
  }[];
  /** Variantes de cor (colorways) com insumos por cor, avisos em destaque e grade de corte. */
  colorways?: TechPackColorway[];
  /** Sequência operacional de costura (etapas, máquinas, tempos padrão e margens) e custo-minuto da fábrica. */
  operationalSequence?: OperationalStep[];
  minuteCostCents?: number | null;
  /**
   * Aproveitamento de antes da confecção, em % (Resultados › Como era antes). Com ele, o alerta de desperdício
   * vale quando o risco fica abaixo dessa referência; sem ele, quando o desperdício passa de 15%.
   */
  referenceEfficiencyPct?: number | null;
};

export type TechPackHomologationStatus = "pendente" | "aprovado" | "reprovado" | "dispensado";

export const HOMOLOGATION_STATUS_PT: Record<TechPackHomologationStatus, string> = {
  pendente: "Pendente",
  aprovado: "Aprovado",
  reprovado: "Reprovado",
  dispensado: "Dispensado",
};

export type TechPackColorway = {
  name: string;
  colorHex: string | null;
  mainFabric: string | null;
  lining: string | null;
  zipper: string | null;
  biasTape: string | null;
  thread: string | null;
  careWarnings: string | null;
  quantities: Record<string, number>;
  labDipStatus?: TechPackHomologationStatus;
  strikeOffStatus?: TechPackHomologationStatus;
  homologationNotes?: string | null;
};

export type TechPackMarker = {
  number: number;
  widthMm: number;
  lengthMm: number;
  efficiency: number;
  /** O risco de uma OP, feito noutra largura que a do cadastro do tecido (a do rolo): o número da OP (Fase 13.5). */
  orderNumber?: number;
  /** Peças a 90° ou 270° no risco, no contrafio (Fase 14.8; `markers.cross_grain_pieces`). Ausente = nenhuma. */
  crossGrainPieces?: number;
};

/** A marca do risco com peça no contrafio, na ficha e na Ordem de Corte (Fase 14.8); null sem nenhuma. */
export function crossGrainNote(marker: Pick<TechPackMarker, "crossGrainPieces"> | null | undefined): string | null {
  const n = marker?.crossGrainPieces ?? 0;
  if (!(n > 0)) return null;
  return `Risco com ${n === 1 ? "1 peça" : `${n} peças`} no contrafio: em tecido plano, cai e encolhe diferente.`;
}

export type TechPackPiece = {
  name: string;
  fabricRole?: FabricRole;
  quantity: number;
  onFold: boolean;
  bySize: Record<string, { widthMm: number; lengthMm: number; cutAreaMm2: number }>;
};

export type ConsumptionMethod = "area" | "nesting" | "pilot";

export type TechPackConsumption = {
  /** Área de corte somada das peças do tecido principal (× quantidade), mm². Fichas antigas somavam todas as matérias-primas. */
  areaMm2: number;
  /** Metros lineares do tecido (com o aproveitamento); null sem largura ou sem peça do tecido principal. */
  meters: number | null;
  /** Peso do tecido gasto, g; null sem largura ou gramatura. */
  weightG: number | null;
  /** Custo do tecido, centavos; null sem metros ou preço. */
  fabricCents: number | null;
};

export type TechPackData = {
  schema: 1;
  generatedAt: string;
  product: TechPackInput["product"];
  pattern: { name: string; version: number; sizes: string[]; baseSize: string; blocks?: TechPackBlock[] };
  pieces: TechPackPiece[];
  fabric: TechPackInput["fabric"];
  /**
   * "area": aproveitamento estimado. "nesting": aproveitamento medido no
   * risco `marker`. "pilot": metros medidos no corte da piloto (Fase 13.11);
   * aí `efficiency` é o que esses metros dão na largura do tecido, ou null sem largura.
   * Fichas antigas só têm "area" ou "nesting", e as mais antigas, só "area".
   * `otherRoles`: matérias-primas do molde que não entram no consumo.
   */
  consumption: { method: ConsumptionMethod; efficiency: number | null; marker?: TechPackMarker; otherRoles?: FabricRole[]; bySize: Record<string, TechPackConsumption> };
  trims: (TechPackInput["trims"][number] & { totalCents: number | null })[];
  /** Soma dos aviamentos com preço, centavos. */
  trimsCents: number;
  /** Custo de material por peça pronta (tecido + aviamentos), centavos; null sem custo do tecido. */
  materialCentsBySize: Record<string, number | null>;
  /** Custos operacionais/industriais (costura, lavanderia e perda de corte) e custo industrial total por tamanho. */
  operations?: {
    sewingCents: number | null;
    /** A costura saiu do minuto costurado, porque nenhum valor foi informado (Fase 13.11; opcional). */
    sewingFromMinutes?: true;
    laundryCents: number | null;
    wastePct: number | null;
    totalCentsBySize: Record<string, number | null>;
  };
  /** Tabela de medidas de referência vinculada ao produto/molde (com tolerância de auditoria ± em mm). */
  sizeChart?: {
    name: string;
    sizes: string[];
    /** `estimatedSizes`: tamanhos em que o valor é estimativa da tabela estendida, não medida (Fase 12.15; opcional). */
    rows: { name: string; toleranceMm?: number | null; bySizeMm: Record<string, number>; estimatedSizes?: string[] }[];
  };
  /** Texto técnico do produto (opcional: fichas antigas não têm). */
  technicalDescription?: string;
  /** Desenho técnico plano do molde (opcional: fichas antigas não têm). */
  sketch?: FlatSketch;
  /** Diário de provas de caimento (opcional: fichas antigas não têm). */
  fittings?: TechPackInput["fittings"];
  /** Histórico do lacre da piloto (opcional: fichas antigas não têm). */
  seals?: TechPackInput["seals"];
  /** Variantes de cor e grade por variante (opcional: fichas antigas não têm). */
  colorways?: TechPackColorway[];
  /** Estágio da ficha (Desenvolvimento, Piloto ou Definitiva): definitiva só com piloto lacrada, risco e grade de corte. */
  stage?: TechPackStage;
  /** O que faltava para a ficha ser definitiva quando foi gerada (opcional: fichas antigas não têm). */
  stageMissing?: string[];
  /** Em Piloto sem prova física nem lacre, só pelo status (opcional, Fase 14.9). */
  stageUnfitted?: true;
  /** Comparativo de consumo linear no tamanho-base nos 3 estágios (estimado, piloto e encaixe) com alerta de desperdício > 15%. */
  consumptionStages?: TechPackConsumptionStages;
  /** Sequência operacional de costura com tempo padrão total e custo calculado pelo minuto costurado (opcional). */
  operationalSequence?: OperationalStep[];
  minuteCostSummary?: MinuteCostSummary;
  /** Medidas da peça pronta por tamanho, antes e depois da lavanderia (Fase 12.11; opcional). */
  garmentChart?: GarmentChart;
  /** Encolhimento aplicado ao molde (Fase 12.9; opcional: fichas antigas não têm). */
  patternShrinkage?: TechPackShrinkage;
};

export type TechPackBlockInput = { label: "regular" | "plus"; name: string; version: number; document: PatternDocument };
/** Um dos dois blocos da grade (Fase 12.10): o molde, a versão e a faixa de tamanhos dele. */
export type TechPackBlock = { label: "regular" | "plus"; name: string; version: number; sizes: string[]; baseSize: string };

/** "Bloco regular 36–44 (Calça, v3) · Bloco plus 46–50 (Calça plus, v1)". */
export function techPackBlocksText(blocks: readonly TechPackBlock[] | undefined): string | null {
  if (!blocks || blocks.length < 2) return null;
  const range = (s: string[]) => (s.length > 1 ? `${s[0]}–${s[s.length - 1]}` : (s[0] ?? ""));
  return blocks.map((b) => `Bloco ${b.label} ${range(b.sizes)} (${b.name}, v${b.version}, base ${b.baseSize})`).join(" · ");
}

/**
 * Se o molde está compensado pelo encolhimento (o registro do documento) e se
 * o % bate com o tecido do produto: `null` quando não dá para conferir (sem
 * tecido ou tecido sem os dois %).
 */
export type TechPackShrinkage = {
  applied: { warpPct: number; weftPct: number; appliedAt: string } | null;
  matchesFabric: boolean | null;
};

const samePct = (a: number, b: number) => Math.abs(a - b) < 0.005;

/** O encolhimento do molde contra o tecido do produto (Fase 12.9). */
export function patternShrinkageOf(doc: PatternDocument, fabric: TechPackInput["fabric"]): TechPackShrinkage {
  const s = doc.shrinkage;
  const fw = fabric?.shrinkageWarpPct ?? null;
  const ft = fabric?.shrinkageWeftPct ?? null;
  const known = fabric !== null && fw !== null && ft !== null;
  if (!s) {
    // Sem compensação: bate só se o tecido não encolhe.
    return { applied: null, matchesFabric: known ? fw === 0 && ft === 0 : null };
  }
  const applied = { warpPct: s.warpPct, weftPct: s.weftPct, appliedAt: s.appliedAt };
  if (!known) return { applied, matchesFabric: null };
  const otherFabric = !!s.fabricId && !!fabric?.id && s.fabricId !== fabric.id;
  return { applied, matchesFabric: !otherFabric && samePct(s.warpPct, fw) && samePct(s.weftPct, ft) };
}

const pctText = (v: number) => String(Math.round(v * 100) / 100).replace(".", ",");

/** Texto do encolhimento do molde, o mesmo na tela, no PDF e no .xlsx. */
export function patternShrinkageText(d: Pick<TechPackData, "patternShrinkage" | "fabric">): string | null {
  const s = d.patternShrinkage;
  if (!s) return null;
  const f = d.fabric;
  const fabricPct = f && f.shrinkageWarpPct != null && f.shrinkageWeftPct != null ? `urdume ${pctText(f.shrinkageWarpPct)}%, trama ${pctText(f.shrinkageWeftPct)}%` : null;
  if (s.applied) {
    const ap = `urdume ${pctText(s.applied.warpPct)}%, trama ${pctText(s.applied.weftPct)}%`;
    if (s.matchesFabric === false) {
      return `Molde compensado com ${ap}, diferente do tecido${fabricPct ? ` (${fabricPct})` : ""}. Confira antes do corte.`;
    }
    return `Molde compensado pelo encolhimento: ${ap}${s.matchesFabric ? " (o do tecido)" : ""}.`;
  }
  if (s.matchesFabric === false && fabricPct) {
    return `Molde sem compensação de encolhimento; o tecido encolhe ${fabricPct}. Aplique no editor do molde antes do corte.`;
  }
  return "Molde sem compensação de encolhimento.";
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/**
 * O risco só vale para a ficha se foi encaixado na largura do tecido do
 * produto (outra largura, outro aproveitamento) ou se é o de uma OP, que é o
 * que vai ser cortado (Fase 13.5: o rolo real é mais estreito que o cadastro),
 * e tem números possíveis. A conta usa a largura do risco.
 */
export function usableMarker(marker: TechPackMarker | null | undefined, fabricWidthMm: number | null): TechPackMarker | null {
  if (!marker || fabricWidthMm === null || (marker.widthMm !== fabricWidthMm && marker.orderNumber == null)) return null;
  if (!(marker.efficiency > 0 && marker.efficiency <= 1) || !(marker.lengthMm > 0)) return null;
  return {
    number: marker.number,
    widthMm: marker.widthMm,
    lengthMm: marker.lengthMm,
    efficiency: marker.efficiency,
    ...(marker.widthMm !== fabricWidthMm ? { orderNumber: marker.orderNumber } : {}),
    ...(marker.crossGrainPieces && marker.crossGrainPieces > 0 ? { crossGrainPieces: marker.crossGrainPieces } : {}),
  };
}

/** O consumo da piloto que serve: metros positivos, em mm inteiros. */
function pilotMetersOf(m: number | null | undefined): number | null {
  return m != null && Number.isFinite(m) && m > 0 ? Math.round(m * 1000) / 1000 : null;
}

export type FabricConsumptionInput = {
  /** Área das peças do tecido principal no tamanho pedido e no tamanho-base (× quantidade), mm². */
  areaMm2: number;
  baseAreaMm2: number;
  fabric: { widthMm: number | null; priceCents: number | null } | null;
  marker?: TechPackMarker | null;
  /** Metros medidos no corte da piloto (tamanho-base). */
  pilotMeters?: number | null;
};

export type FabricConsumption = {
  method: ConsumptionMethod;
  efficiency: number | null;
  marker: TechPackMarker | null;
  /** Largura em que os metros valem (a do risco ou a do tecido). */
  widthMm: number | null;
  /** Metros sem arredondar (o custo sai deles); null quando não dá para calcular. */
  meters: number | null;
  fabricCents: number | null;
};

/**
 * De onde sai o consumo de tecido de um tamanho, e quanto custa (Fase 13.11):
 * o risco do Encaixe; sem ele, a piloto; sem ela, a estimativa de 80%. É a única
 * conta: a ficha técnica e o custo da peça em Materiais passam por aqui.
 */
export function fabricConsumption(i: FabricConsumptionInput): FabricConsumption {
  const fabricWidth = i.fabric?.widthMm ?? null;
  const marker = usableMarker(i.marker, fabricWidth);
  const pilot = marker || !(i.baseAreaMm2 > 0) ? null : pilotMetersOf(i.pilotMeters);
  const widthMm = marker?.widthMm ?? fabricWidth;
  let method: ConsumptionMethod;
  let efficiency: number | null;
  let meters: number | null;
  if (pilot !== null) {
    method = "pilot";
    efficiency = widthMm ? Math.round((i.baseAreaMm2 / (pilot * 1000) / widthMm) * 10000) / 10000 : null;
    meters = i.areaMm2 > 0 ? (pilot * i.areaMm2) / i.baseAreaMm2 : null;
  } else {
    method = marker ? "nesting" : "area";
    efficiency = marker ? marker.efficiency : ESTIMATED_EFFICIENCY;
    meters = widthMm && i.areaMm2 > 0 ? i.areaMm2 / efficiency / widthMm / 1000 : null;
  }
  const price = i.fabric?.priceCents ?? null;
  return { method, efficiency, marker, widthMm, meters, fabricCents: meters !== null && price !== null ? Math.round(meters * price) : null };
}

/** Área das peças do tecido principal num tamanho (× quantidade), mm². */
export function mainFabricArea(doc: PatternDocument, size: string): number {
  return totalCutArea(cutPieces(doc, size).filter((c) => c.fabricRole === "principal"));
}

/** O que se sabe do produto para decidir o estágio da ficha. */
export type TechPackStageFacts = {
  status: string;
  sealedAt?: string | null;
  /** Há risco do encaixe na largura do tecido do produto, ou o de uma OP (`usableMarker`). */
  markerUsable?: boolean;
  /** Há grade de corte: uma variante de cor com quantidade. */
  cutGrade?: boolean;
  /** Há prova física no diário. A prova virtual não conta, como no lacre. */
  fitted?: boolean;
};

export type TechPackStageInfo = {
  stage: TechPackStage;
  /** O que falta para a ficha virar definitiva (vazio em Desenvolvimento e em Definitiva). */
  missing: string[];
  /** Em Piloto só pelo status (aprovado ou em produção), sem prova física nem lacre (Fase 14.9). */
  unfitted?: boolean;
};

const STAGE_REQUIREMENTS = {
  seal: "o lacre da piloto",
  marker: "o risco do encaixe na largura do tecido (ou o risco de uma OP)",
  grade: "a grade de corte (uma variante de cor com quantidades)",
} as const;

/** A grade de corte existe quando alguma variante de cor tem quantidade. */
export function hasCutGrade(colorways: readonly Pick<TechPackColorway, "quantities">[] | null | undefined): boolean {
  return (colorways ?? []).some((c) => Object.values(c.quantities ?? {}).some((q) => Number(q) > 0));
}

/**
 * Estágio da ficha pelos fatos, não só pelo status:
 * - Definitiva: piloto lacrada, risco do encaixe e grade de corte, os três;
 * - Piloto: o produto chegou à prova (pelo status, por uma prova física registrada ou pelo lacre), mas falta algo da definitiva;
 * - Desenvolvimento: antes da prova.
 */
export function techPackStageInfo(f: TechPackStageFacts): TechPackStageInfo {
  const sealed = Boolean(f.sealedAt);
  const missing: string[] = [];
  if (!sealed) missing.push(STAGE_REQUIREMENTS.seal);
  if (!f.markerUsable) missing.push(STAGE_REQUIREMENTS.marker);
  if (!f.cutGrade) missing.push(STAGE_REQUIREMENTS.grade);
  if (missing.length === 0) return { stage: "definitiva", missing: [] };
  if (sealed || f.fitted || f.status === "prova") return { stage: "piloto", missing };
  if (f.status === "aprovado" || f.status === "producao") return { stage: "piloto", missing, unfitted: true };
  return { stage: "desenvolvimento", missing: [] };
}

export function techPackStage(f: TechPackStageFacts): TechPackStage {
  return techPackStageInfo(f).stage;
}

/** "Para virar definitiva, falta o risco do encaixe e a grade de corte." */
export function stageMissingText(missing: readonly string[]): string | null {
  if (missing.length === 0) return null;
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} e ${missing[missing.length - 1]}`;
  return `Para virar definitiva, falta ${list}.`;
}

export const TECH_PACK_STAGE_PT: Record<TechPackStage, string> = {
  desenvolvimento: "Estágio 1 · Desenvolvimento",
  piloto: "Estágio 2 · Piloto",
  definitiva: "Estágio 3 · Definitiva",
};

/** O estágio na tela, no PDF e no `.xlsx`: "Estágio 2 · Piloto (sem prova registrada)" quando chegou à Piloto só pelo status. */
export function techPackStageLabel(stage: TechPackStage, unfitted?: boolean): string {
  return TECH_PACK_STAGE_PT[stage] + (stage === "piloto" && unfitted ? " (sem prova registrada)" : "");
}

export function buildTechPack(input: TechPackInput): TechPackData {
  const doc = input.pattern.document;
  const fabric = input.fabric;
  const toPiece = (p: PatternDocument["pieces"][number]): TechPackPiece => ({
    name: p.name,
    ...(p.fabricRole && p.fabricRole !== "principal" ? { fabricRole: p.fabricRole } : {}),
    quantity: p.cutPair ? 2 : 1,
    onFold: p.fold !== undefined,
    bySize: {},
  });
  const pieces: TechPackPiece[] = doc.pieces.map(toPiece);
  // Fase 12.10: com o outro bloco, cada tamanho sai do bloco que o tem; as partes casam pelo id
  // (o bloco nasceu da cópia), e uma parte que só o outro bloco tem entra no fim.
  const block = input.block && !input.block.document.sizes.some((s) => doc.sizes.includes(s)) ? input.block : null;
  const blockFirst = block?.label === "regular";
  const sizes = !block ? doc.sizes : blockFirst ? [...block.document.sizes, ...doc.sizes] : [...doc.sizes, ...block.document.sizes];
  const pieceIndex = new Map(doc.pieces.map((p, i) => [p.id, i]));
  if (block) {
    for (const p of block.document.pieces) {
      if (!pieceIndex.has(p.id)) {
        pieceIndex.set(p.id, pieces.length);
        pieces.push(toPiece(p));
      }
    }
  }
  const otherRoles = FABRIC_ROLES.filter((r) => r !== "principal" && pieces.some((p) => p.fabricRole === r));
  const consumption: Record<string, TechPackConsumption> = {};
  const baseAreaMm2 = mainFabricArea(doc, doc.baseSize);
  const consumptionOf = (areaMm2: number) =>
    fabricConsumption({ areaMm2, baseAreaMm2, fabric, marker: input.marker, pilotMeters: input.product.pilotConsumptionM });
  const { method, efficiency, marker } = consumptionOf(baseAreaMm2);

  for (const size of sizes) {
    const source = block && block.document.sizes.includes(size) ? block.document : doc;
    const cut = cutPieces(source, size);
    cut.forEach((c, j) => {
      const i = pieceIndex.get(source.pieces[j]!.id)!;
      pieces[i]!.bySize[size] = { widthMm: round1(c.width), lengthMm: round1(c.length), cutAreaMm2: Math.round(c.cutArea) };
    });
    const area = totalCutArea(cut.filter((c) => c.fabricRole === "principal"));
    const { meters, widthMm: width, fabricCents } = consumptionOf(area);
    const weightG = meters !== null && width && fabric?.weightGsm ? meters * (width / 1000) * fabric.weightGsm : null;
    consumption[size] = {
      areaMm2: Math.round(area),
      meters: meters === null ? null : Math.round(meters * 1000) / 1000,
      weightG: weightG === null ? null : Math.round(weightG),
      fabricCents,
    };
  }

  const garmentChart = garmentChartOf(
    sizes.map((size) => ({ size, doc: block && block.document.sizes.includes(size) ? block.document : doc })),
    fabric,
    input.pilotMeasurements,
  );

  const trims = input.trims.map((t) => ({
    ...t,
    totalCents: t.unitPriceCents == null ? null : Math.round(t.quantity * t.unitPriceCents),
  }));
  const trimsCents = trims.reduce((s, t) => s + (t.totalCents ?? 0), 0);
  const materialCentsBySize = Object.fromEntries(
    sizes.map((s) => [s, consumption[s]!.fabricCents === null ? null : consumption[s]!.fabricCents! + trimsCents]),
  );
  const ops = input.operations;
  const informedSewingCents = ops?.sewingCents ?? null;
  const opSeq = input.operationalSequence ? readOperationalSequence(input.operationalSequence) : [];
  const minSummary =
    opSeq.length > 0 || (input.minuteCostCents != null && input.minuteCostCents > 0)
      ? summarizeOperationalCost(opSeq, input.minuteCostCents ?? null, informedSewingCents)
      : undefined;
  // Sem valor de costura informado, vale o do minuto costurado, como no custo da peça em Materiais (Fase 13.11).
  const sewingCents = informedSewingCents ?? minSummary?.calculatedSewingCents ?? null;
  const hasOps = sewingCents != null || ops?.laundryCents != null || ops?.wastePct != null;
  const laundryCents = ops?.laundryCents ?? null;
  const wastePct = ops?.wastePct ?? null;
  const operations = hasOps
    ? {
        sewingCents,
        ...(informedSewingCents === null && sewingCents !== null ? { sewingFromMinutes: true as const } : {}),
        laundryCents,
        wastePct,
        totalCentsBySize: Object.fromEntries(
          sizes.map((s) => {
            const mat = materialCentsBySize[s] ?? null;
            const fab = consumption[s]!.fabricCents;
            if (mat === null || fab === null) return [s, null];
            const wasteCents = wastePct != null ? Math.round((fab * wastePct) / 100) : 0;
            return [s, mat + wasteCents + (sewingCents ?? 0) + (laundryCents ?? 0)];
          }),
        ),
      }
    : undefined;

  const baseArea = consumption[doc.baseSize]?.areaMm2 ?? 0;
  const fWidth = fabric?.widthMm ?? null;
  const estimatedBaseMeters =
    fWidth && baseArea > 0 ? Math.round((baseArea / ESTIMATED_EFFICIENCY / fWidth / 1000) * 1000) / 1000 : null;
  const pilotMeters = pilotMetersOf(input.product.pilotConsumptionM);
  const nestingBaseMeters =
    marker && baseArea > 0 ? Math.round((baseArea / marker.efficiency / marker.widthMm / 1000) * 1000) / 1000 : null;
  const nestingWastePct = marker ? Math.round((1 - marker.efficiency) * 1000) / 10 : null;
  const refPct = input.referenceEfficiencyPct;
  const referenceEfficiency = refPct != null && refPct > 0 && refPct <= 100 ? refPct / 100 : null;
  const highWasteAlert = marker
    ? referenceEfficiency !== null
      ? marker.efficiency < referenceEfficiency
      : 1 - marker.efficiency > HIGH_WASTE_THRESHOLD
    : false;
  const consumptionStages: TechPackConsumptionStages = {
    estimatedBaseMeters,
    pilotMeters,
    nestingBaseMeters,
    nestingWastePct,
    highWasteAlert,
    ...(referenceEfficiency !== null ? { referenceEfficiency } : {}),
  };
  const { stage, missing: stageMissing, unfitted: stageUnfitted } = techPackStageInfo({
    status: input.product.status,
    sealedAt: input.product.sealedAt,
    markerUsable: marker !== null,
    cutGrade: hasCutGrade(input.colorways),
    fitted: (input.fittings?.length ?? 0) > 0,
  });

  return {
    schema: 1,
    generatedAt: input.generatedAt,
    product: input.product,
    pattern: {
      name: input.pattern.name,
      version: input.pattern.version,
      sizes: [...sizes],
      baseSize: doc.baseSize,
      ...(block
        ? {
            blocks: (() => {
              const me: TechPackBlock = { label: block.label === "plus" ? "regular" : "plus", name: input.pattern.name, version: input.pattern.version, sizes: [...doc.sizes], baseSize: doc.baseSize };
              const other: TechPackBlock = { label: block.label, name: block.name, version: block.version, sizes: [...block.document.sizes], baseSize: block.document.baseSize };
              return blockFirst ? [other, me] : [me, other];
            })(),
          }
        : {}),
    },
    pieces,
    fabric,
    consumption: {
      method,
      efficiency,
      ...(marker ? { marker } : {}),
      ...(otherRoles.length > 0 ? { otherRoles } : {}),
      bySize: consumption,
    },
    trims,
    trimsCents,
    materialCentsBySize,
    ...(operations ? { operations } : {}),
    ...(input.sizeChart && input.sizeChart.rows.length > 0 ? { sizeChart: input.sizeChart } : {}),
    ...(input.technicalDescription?.trim() ? { technicalDescription: input.technicalDescription.trim() } : {}),
    ...(input.fittings && input.fittings.length > 0 ? { fittings: input.fittings } : {}),
    ...(input.seals && input.seals.length > 0 ? { seals: input.seals } : {}),
    ...(input.colorways && input.colorways.length > 0 ? { colorways: input.colorways } : {}),
    ...(opSeq.length > 0 ? { operationalSequence: opSeq } : {}),
    ...(minSummary ? { minuteCostSummary: minSummary } : {}),
    stage,
    ...(stageMissing.length > 0 ? { stageMissing } : {}),
    ...(stageUnfitted ? { stageUnfitted: true as const } : {}),
    consumptionStages,
    patternShrinkage: patternShrinkageOf(doc, fabric),
    ...(garmentChart ? { garmentChart } : {}),
    sketch: flatSketch(doc),
  };
}

// ---------------------------------------------------------------------------
// Formatação em português (a mesma na tela e no PDF)
// ---------------------------------------------------------------------------

const dec = (min: number, max: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: min, maximumFractionDigits: max });
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** 1234 mm → "123,4 cm" */
export const cm = (mm: number) => `${dec(0, 1).format(mm / 10)} cm`;
/** 1.234 m → "1,23 m" */
export const meters = (m: number | null) => (m === null ? "—" : `${dec(2, 2).format(m)} m`);
/** mm² → "0,52 m²" */
export const squareMeters = (mm2: number) => `${dec(2, 2).format(mm2 / 1e6)} m²`;
/** g → "312 g" */
export const grams = (g: number | null) => (g === null ? "—" : `${dec(0, 0).format(g)} g`);
/** centavos → "R$ 12,34" */
export const money = (cents: number | null) => (cents === null ? "—" : brl.format(cents / 100));

const pct = dec(1, 1);

/**
 * O alerta de desperdício por extenso (tela, PDF e .xlsx); null sem alerta. Com a referência da confecção:
 * "o risco aproveitou 79,2% do tecido, abaixo dos 82% de antes"; sem ela, a regra dos 15%.
 */
export function wasteAlertText(cs: TechPackConsumptionStages | undefined): string | null {
  if (!cs?.highWasteAlert || cs.nestingWastePct == null) return null;
  const used = 100 - cs.nestingWastePct;
  if (cs.referenceEfficiency != null)
    return `o risco aproveitou ${pct.format(used)}% do tecido, abaixo dos ${pct.format(cs.referenceEfficiency * 100)}% de antes da confecção (Resultados)`;
  return `o encaixe teve ${pct.format(cs.nestingWastePct)}% de perda, acima do limite de 15%`;
}

/** De onde veio o consumo, para a tela e o PDF: "pelo encaixe nº 3", "medido na piloto" ou "estimativa". */
export function consumptionSource(c: Pick<TechPackData["consumption"], "method" | "marker">): string {
  if (c.method === "nesting" && c.marker) return `pelo encaixe nº ${c.marker.number}`;
  return c.method === "pilot" ? "medido na piloto" : "estimativa";
}

/** "Não inclui forro e entretela (…)"; null quando o molde só tem o tecido principal (ou na ficha antiga). */
export function otherRolesNote(c: Pick<TechPackData["consumption"], "otherRoles">): string | null {
  const roles = c.otherRoles ?? [];
  if (roles.length === 0) return null;
  const list = roles.length === 1 ? roles[0] : `${roles.slice(0, -1).join(", ")} e ${roles[roles.length - 1]}`;
  return `Só o tecido principal: não inclui ${list}. Para entrar no custo, lance como aviamento.`;
}

/** A nota de rodapé do consumo. */
export function consumptionNote(c: Pick<TechPackData["consumption"], "method" | "marker" | "efficiency" | "otherRoles">): string {
  return [methodNote(c), c.method === "nesting" ? crossGrainNote(c.marker) : null, otherRolesNote(c)].filter(Boolean).join(" ");
}

function methodNote(c: Pick<TechPackData["consumption"], "method" | "marker" | "efficiency">): string {
  if (c.method === "nesting" && c.marker)
    return `Pelo risco nº ${c.marker.number} do Encaixe: aproveitamento medido de ${pct.format((c.efficiency ?? 0) * 100)}% em ${cm(c.marker.widthMm)} de largura${c.marker.orderNumber != null ? ` (o da OP nº ${c.marker.orderNumber})` : ""}, aplicado à área das peças com margem de cada tamanho.`;
  if (c.method === "pilot")
    return "Pelo consumo medido no corte da piloto, no tamanho-base; os outros tamanhos seguem a área das peças com margem. Com o risco do Encaixe na largura do tecido, vale o do risco.";
  return `Estimativa pela área das peças com margem, com aproveitamento de ${Math.round((c.efficiency ?? ESTIMATED_EFFICIENCY) * 100)}%. O consumo real vem do Encaixe (encaixe o produto na largura do tecido e gere a ficha de novo).`;
}

/**
 * Tolerância padrão de auditoria de qualidade (Portão 2 / ABNT) por zona anatômica, em mm:
 * - Gola, colarinho, decote, punho, cós (alta precisão): ± 2 mm (± 0,2 cm)
 * - Contornos totais (busto, tórax, cintura, quadril, barra): ± 10 mm (± 1,0 cm)
 * - Ombro, cava, manga, gancho, entrepernas e comprimentos gerais: ± 5 mm (± 0,5 cm)
 */
export function defaultMeasurementToleranceMm(name: string, explicitToleranceMm?: number | null): number {
  if (explicitToleranceMm != null && explicitToleranceMm > 0) return explicitToleranceMm;
  const n = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  if (/\b(gola|colarinho|decote|pescoco|punho|abertura de punho)\b/.test(n)) return 2;
  if (/\b(busto|torax|peito|cintura|quadril|barra|roda|circunferencia|contorno)\b/.test(n)) return 10;
  return 5;
}

/** Valores da tabela de medidas que são estimativa (tabela estendida), em texto; null quando todos foram medidos. */
export function sizeChartEstimateNote(chart: NonNullable<TechPackData["sizeChart"]>): string | null {
  const parts = chart.rows
    .map((r) => ({ name: r.name, sizes: chart.sizes.filter((s) => r.bySizeMm[s] != null && r.estimatedSizes?.includes(s)) }))
    .filter((r) => r.sizes.length > 0)
    .map((r) => `${r.name} (${r.sizes.join(", ")})`);
  return parts.length > 0 ? `Estimativa pelo passo dos tamanhos, não medida em corpo: ${parts.join("; ")}. Confira antes de cortar.` : null;
}

/** Formata tolerância em mm como "± 0,5 cm" */
export const toleranceCm = (mm: number) => `± ${dec(1, 1).format(mm / 10)} cm`;

export const PRODUCT_STATUS_PT: Record<string, string> = {
  ideia: "Ideia",
  modelagem: "Modelagem",
  prova: "Prova",
  aprovado: "Aprovado",
  producao: "Produção",
};
