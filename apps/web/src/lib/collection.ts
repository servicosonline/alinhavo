import type { ProductMixTier, ProductStatus, SketchBoardDecision } from "./supabase/database.types";

export type { ProductMixTier, ProductStatus };

export const PRODUCT_MIX_TIERS: readonly ProductMixTier[] = ["basico", "elaborado", "fashion"];

export const PRODUCT_MIX_LABEL: Record<ProductMixTier, string> = {
  basico: "Básico",
  elaborado: "Elaborado",
  fashion: "Fashion",
};

export function isProductMixTier(v: unknown): v is ProductMixTier {
  return typeof v === "string" && (PRODUCT_MIX_TIERS as readonly string[]).includes(v);
}

/** Regras da Coleção usadas nas telas. Puras, para testar sem banco. */

export const PRODUCT_STATUSES: readonly ProductStatus[] = ["ideia", "modelagem", "prova", "aprovado", "producao"];

export const PRODUCT_STATUS_LABEL: Record<ProductStatus, string> = {
  ideia: "Ideia",
  modelagem: "Modelagem",
  prova: "Prova",
  aprovado: "Aprovado",
  producao: "Produção",
};

export function isProductStatus(v: unknown): v is ProductStatus {
  return typeof v === "string" && (PRODUCT_STATUSES as readonly string[]).includes(v);
}

/** O produto foi descartado na banca de croquis (Gate 3). */
export function isDiscarded(p: { sketch_board_decision: SketchBoardDecision }): boolean {
  return p.sketch_board_decision === "descartado";
}

/**
 * Os produtos que contam na coleção (Fase 13.10): o descartado na banca fica fora do mix, do andamento,
 * dos atrasos, do teto de custo, da fase da coleção e do Dossiê. Toda conta da coleção começa por aqui.
 */
export function activeProducts<T extends { sketch_board_decision: SketchBoardDecision }>(products: readonly T[]): T[] {
  return products.filter((p) => !isDiscarded(p));
}

/** Quantos dias antes do prazo uma etapa aberta conta como "próxima". */
export const SOON_DAYS = 7;

export type MilestoneState = "concluida" | "atrasada" | "proxima" | "futura";

/** Dia AAAA-MM-DD → número de dias (UTC), para comparar só a data. */
function dayNumber(isoDate: string): number {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!) / 86_400_000;
}

/**
 * Situação de uma etapa do cronograma no dia `today` (AAAA-MM-DD, no fuso da
 * confecção). Atrasada: o prazo passou e não foi concluída. Próxima: vence
 * em até SOON_DAYS dias (o próprio dia do prazo ainda não é atraso).
 */
export function milestoneState(dueOn: string, doneAt: string | null, today: string): MilestoneState {
  if (doneAt) return "concluida";
  const left = dayNumber(dueOn) - dayNumber(today);
  if (left < 0) return "atrasada";
  if (left <= SOON_DAYS) return "proxima";
  return "futura";
}

/** Dias de atraso (0 se não está atrasada). */
export function daysLate(dueOn: string, doneAt: string | null, today: string): number {
  if (doneAt) return 0;
  return Math.max(0, dayNumber(today) - dayNumber(dueOn));
}

/** Hoje em AAAA-MM-DD no fuso de São Paulo (a confecção trabalha nele). */
export function todayInBrazil(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
}

/**
 * O próximo estágio a sugerir quando a cliente aprovou o molde no 3D. Sem a piloto lacrada, o passo é a
 * prova (Fase 13.4): a aprovação no 3D não aprova a peça. Com a piloto lacrada, ou no produto comprado
 * pronto, é "aprovado". A mudança é da equipe, nunca automática.
 */
export function suggestedStatus(
  status: ProductStatus,
  latestApproval: "pendente" | "aprovado" | "ajustes" | null,
  pilotMissing: boolean,
): "prova" | "aprovado" | null {
  if (latestApproval !== "aprovado") return null;
  const next = pilotMissing ? "prova" : "aprovado";
  return PRODUCT_STATUSES.indexOf(status) < PRODUCT_STATUSES.indexOf(next) ? next : null;
}

/**
 * A prova física já aconteceu, mas o produto ainda está antes da prova (Fase 13.6): sugere "prova".
 * Como em `suggestedStatus`, quem muda é a equipe.
 */
export function isStatusBehindFitting(status: ProductStatus, physicalFittings: number): boolean {
  return physicalFittings > 0 && PRODUCT_STATUSES.indexOf(status) < PRODUCT_STATUSES.indexOf("prova");
}

/** "2026-12-01" → "01/12/2026" (sem fuso: é só a data). */
export function formatDay(isoDate: string | null): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** Lê uma data AAAA-MM-DD de formulário; vazio vira null; inválida, undefined. */
export function readDay(raw: unknown): string | null | undefined {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== v ? undefined : v;
}

/**
 * Prazo de entrega do produto (products.due_on). Entregue = já aprovado ou em produção: aí não há atraso.
 * Sem prazo: null. Usa as mesmas faixas das etapas (atrasada, vence em breve, no prazo, concluída).
 */
export function productDueState(dueOn: string | null, status: ProductStatus, today: string): MilestoneState | null {
  if (!dueOn) return null;
  const delivered = PRODUCT_STATUSES.indexOf(status) >= PRODUCT_STATUSES.indexOf("aprovado");
  return milestoneState(dueOn, delivered ? dueOn : null, today);
}

// ---------------------------------------------------------------------------
// Abas e filtros das telas de coleção
// ---------------------------------------------------------------------------

export type CollectionPhase = "andamento" | "entregues" | "arquivadas";

export const COLLECTION_PHASES: { id: CollectionPhase; label: string }[] = [
  { id: "andamento", label: "Em andamento" },
  { id: "entregues", label: "Entregues" },
  { id: "arquivadas", label: "Arquivadas" },
];

/** Aba da coleção, pelos produtos ativos (`activeProducts`): arquivada; entregue (todos, ao menos um, em produção); ou em andamento. */
export function collectionPhase(archivedAt: string | null, statuses: readonly ProductStatus[]): CollectionPhase {
  if (archivedAt) return "arquivadas";
  return statuses.length > 0 && statuses.every((s) => s === "producao") ? "entregues" : "andamento";
}

export function readCollectionPhase(raw: unknown): CollectionPhase {
  return COLLECTION_PHASES.some((p) => p.id === raw) ? (raw as CollectionPhase) : "andamento";
}

/** Filtro da lista de produtos da coleção: todos, um estágio, os atrasados ou os descartados na banca (que só aparecem no filtro deles). */
export type ProductFilter = "todos" | "atrasados" | "descartados" | ProductStatus;

export function readProductFilter(raw: unknown): ProductFilter {
  return raw === "atrasados" || raw === "descartados" || isProductStatus(raw) ? raw : "todos";
}

export function matchesProductFilter(
  p: { status: ProductStatus; due_on: string | null; sketch_board_decision: SketchBoardDecision },
  filter: ProductFilter,
  today: string,
): boolean {
  if (filter === "descartados") return isDiscarded(p);
  if (isDiscarded(p)) return false;
  if (filter === "todos") return true;
  if (filter === "atrasados") return productDueState(p.due_on, p.status, today) === "atrasada";
  return p.status === filter;
}

// ---------------------------------------------------------------------------
// Fase 8.2 · Pirâmide de mix (básico / elaborado / fashion), preço-alvo e teto de custo
// ---------------------------------------------------------------------------

export type CollectionMixTarget = {
  basicPct: number | null;
  elaboratePct: number | null;
  fashionPct: number | null;
};

/**
 * Lê os 3 percentuais da pirâmide de mix do formulário.
 * Se todos estiverem vazios, devolve os 3 como null (sem meta).
 * Se algum estiver preenchido, exige 3 inteiros de 0 a 100 que somem 100; senão devolve undefined.
 */
export function parseMixTarget(basicRaw: unknown, elaborateRaw: unknown, fashionRaw: unknown): CollectionMixTarget | undefined {
  const b = String(basicRaw ?? "").trim();
  const e = String(elaborateRaw ?? "").trim();
  const f = String(fashionRaw ?? "").trim();
  if (!b && !e && !f) return { basicPct: null, elaboratePct: null, fashionPct: null };
  if (!/^\d{1,3}$/.test(b) || !/^\d{1,3}$/.test(e) || !/^\d{1,3}$/.test(f)) return undefined;
  const bn = Number(b);
  const en = Number(e);
  const fn = Number(f);
  if (bn > 100 || en > 100 || fn > 100 || bn + en + fn !== 100) return undefined;
  return { basicPct: bn, elaboratePct: en, fashionPct: fn };
}

export type MixSummary = {
  totalClassified: number;
  unclassified: number;
  byTier: Record<ProductMixTier, { count: number; actualPct: number; targetPct: number | null }>;
};

/** Calcula o mix realizado dos produtos da coleção frente à meta definida pela estilista. */
export function summarizeCollectionMix(
  tiers: readonly (ProductMixTier | null)[],
  target: CollectionMixTarget,
): MixSummary {
  const counts: Record<ProductMixTier, number> = { basico: 0, elaborado: 0, fashion: 0 };
  let unclassified = 0;
  for (const t of tiers) {
    if (t && t in counts) counts[t] += 1;
    else unclassified += 1;
  }
  const totalClassified = counts.basico + counts.elaborado + counts.fashion;
  const pct = (n: number) => (totalClassified > 0 ? Math.round((n / totalClassified) * 100) : 0);
  return {
    totalClassified,
    unclassified,
    byTier: {
      basico: { count: counts.basico, actualPct: pct(counts.basico), targetPct: target.basicPct },
      elaborado: { count: counts.elaborado, actualPct: pct(counts.elaborado), targetPct: target.elaboratePct },
      fashion: { count: counts.fashion, actualPct: pct(counts.fashion), targetPct: target.fashionPct },
    },
  };
}

/**
 * Teto de custo aplicável ao produto: vale o teto do próprio produto; se nulo, o da coleção.
 * Devolve o excesso em centavos quando o custo industrial calculado ultrapassa o teto (senão null).
 */
export function costCeilingExcessCents(
  industrialCostCents: number | null | undefined,
  productCeilingCents: number | null | undefined,
  collectionCeilingCents: number | null | undefined,
): { ceilingCents: number; excessCents: number } | null {
  if (industrialCostCents == null) return null;
  const ceiling = productCeilingCents ?? collectionCeilingCents ?? null;
  if (ceiling == null || industrialCostCents <= ceiling) return null;
  return { ceilingCents: ceiling, excessCents: industrialCostCents - ceiling };
}

// ---------------------------------------------------------------------------
// Fase 8.5 · Cartela de cores e tecidos, moodboard (Gate 2) e banca de croquis (Gate 3)
// ---------------------------------------------------------------------------

export const SOURCING_MODES = ["propria", "private_label"] as const;
export type ProductSourcingMode = (typeof SOURCING_MODES)[number];

export const SOURCING_MODE_LABEL: Record<ProductSourcingMode, string> = {
  propria: "Produção própria",
  private_label: "Compra pronta (private label)",
};

export function isSourcingMode(v: unknown): v is ProductSourcingMode {
  return typeof v === "string" && (SOURCING_MODES as readonly string[]).includes(v);
}

export const SKETCH_BOARD_DECISIONS: readonly SketchBoardDecision[] = ["pendente", "aprovado", "descartado"];
export type { SketchBoardDecision };

export const SKETCH_BOARD_DECISION_LABEL: Record<SketchBoardDecision, string> = {
  pendente: "Pendente na banca",
  aprovado: "Aprovado na banca",
  descartado: "Descartado na banca",
};

export function isSketchBoardDecision(v: unknown): v is SketchBoardDecision {
  return typeof v === "string" && (SKETCH_BOARD_DECISIONS as readonly string[]).includes(v);
}

export const HOMOLOGATION_STATUSES = ["pendente", "aprovado", "reprovado", "dispensado"] as const;
export type HomologationStatus = (typeof HOMOLOGATION_STATUSES)[number];

export const HOMOLOGATION_STATUS_LABEL: Record<HomologationStatus, string> = {
  pendente: "Pendente",
  aprovado: "Aprovado",
  reprovado: "Reprovado",
  dispensado: "Dispensado",
};

export function isHomologationStatus(v: unknown): v is HomologationStatus {
  return typeof v === "string" && (HOMOLOGATION_STATUSES as readonly string[]).includes(v);
}

export type CollectionPaletteColor = {
  name: string;
  hex: string;
  pantone: string | null;
};

export function normalizeColorPalette(raw: unknown): CollectionPaletteColor[] {
  if (!Array.isArray(raw)) return [];
  const out: CollectionPaletteColor[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 60) : "";
    const hexRaw = typeof r.hex === "string" ? r.hex.trim().toUpperCase() : "";
    const hex = /^#[0-9A-F]{6}$/.test(hexRaw) ? hexRaw : "#1B2A4A";
    const pantoneRaw = typeof r.pantone === "string" ? r.pantone.trim().slice(0, 40) : "";
    if (!name) continue;
    out.push({ name, hex, pantone: pantoneRaw || null });
  }
  return out.slice(0, 30);
}

// ---------------------------------------------------------------------------
// Fase 8.6 · Dossiê da Coleção (Etapa 10 / Gate 5)
// ---------------------------------------------------------------------------

export type CollectionDossierProductInput = {
  id: string;
  reference: string | null;
  name: string;
  status: ProductStatus;
  mix_tier: ProductMixTier | null;
  sourcing_mode: ProductSourcingMode;
  sketch_board_decision: SketchBoardDecision;
  sealed_at: string | null;
  reissued_from_product_id: string | null;
  target_price_cents: number | null;
  cost_ceiling_cents: number | null;
  industrial_cost_cents: number | null;
};

export type CollectionDossier = {
  totalProducts: number;
  /** Não descartados na banca. Fora o total e o funil da banca, todos os números abaixo são só deles. */
  activeProducts: number;
  sketchBoard: Record<SketchBoardDecision, number>;
  sourcing: Record<ProductSourcingMode, number>;
  statusCounts: Record<ProductStatus, number>;
  sealedCount: number;
  carryoverCount: number;
  overCeilingCount: number;
  /** Médias só dos produtos ativos com custo e alvo (Fase 14.6): os dois números falam das mesmas peças. */
  avgTargetPriceCents: number | null;
  avgIndustrialCostCents: number | null;
  /** Quantos ativos entram nas médias, de quantos, e os que ficaram de fora (o que falta em cada um). */
  priced: { count: number; of: number; missing: DossierMissingPrice[] };
  mix: MixSummary;
};

export type DossierMissingPrice = {
  id: string;
  reference: string | null;
  name: string;
  /** O que falta para entrar na comparação. */
  lacks: "custo" | "alvo" | "custo e alvo";
};

export function buildCollectionDossier(
  products: readonly CollectionDossierProductInput[],
  mixTarget: CollectionMixTarget,
  collectionCeilingCents: number | null,
): CollectionDossier {
  const sketchBoard: Record<SketchBoardDecision, number> = { pendente: 0, aprovado: 0, descartado: 0 };
  const sourcing: Record<ProductSourcingMode, number> = { propria: 0, private_label: 0 };
  const statusCounts: Record<ProductStatus, number> = { ideia: 0, modelagem: 0, prova: 0, aprovado: 0, producao: 0 };
  let sealedCount = 0;
  let carryoverCount = 0;
  let overCeilingCount = 0;
  const prices: number[] = [];
  const costs: number[] = [];
  const missing: DossierMissingPrice[] = [];

  for (const p of products) sketchBoard[p.sketch_board_decision] = (sketchBoard[p.sketch_board_decision] ?? 0) + 1;

  const active = activeProducts(products);
  for (const p of active) {
    sourcing[p.sourcing_mode] = (sourcing[p.sourcing_mode] ?? 0) + 1;
    statusCounts[p.status] = (statusCounts[p.status] ?? 0) + 1;
    if (p.sealed_at) sealedCount += 1;
    if (p.reissued_from_product_id) carryoverCount += 1;
    if (costCeilingExcessCents(p.industrial_cost_cents, p.cost_ceiling_cents, collectionCeilingCents) !== null) {
      overCeilingCount += 1;
    }
    const hasTarget = p.target_price_cents != null;
    const hasCost = p.industrial_cost_cents != null;
    if (hasTarget && hasCost) {
      prices.push(p.target_price_cents as number);
      costs.push(p.industrial_cost_cents as number);
    } else {
      const lacks = !hasTarget && !hasCost ? "custo e alvo" : hasCost ? "alvo" : "custo";
      missing.push({ id: p.id, reference: p.reference, name: p.name, lacks });
    }
  }

  const avg = (arr: number[]) => (arr.length > 0 ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null);

  return {
    totalProducts: products.length,
    activeProducts: active.length,
    sketchBoard,
    sourcing,
    statusCounts,
    sealedCount,
    carryoverCount,
    overCeilingCount,
    avgTargetPriceCents: avg(prices),
    avgIndustrialCostCents: avg(costs),
    priced: { count: prices.length, of: active.length, missing },
    mix: summarizeCollectionMix(
      active.map((p) => p.mix_tier),
      mixTarget,
    ),
  };
}
