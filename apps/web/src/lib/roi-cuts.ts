/**
 * Economia do encaixe pelo que foi cortado (Fase 13.11): o risco de cada OP, pesado pelos metros que saíram
 * dos rolos ou, sem baixa de rolo, pelos metros do enfesto. Risco salvo sem OP e OP cancelada não entram.
 * Puro e sempre estimativa: o aproveitamento de antes é o que a confecção informou.
 *
 * Preço (Fase 14.5, decisão 2): o do tecido do risco (senão o do tecido do produto), o mesmo que o encaixe mostra;
 * sem preço no tecido, o de "Como era antes". Pelo enfesto, a economia é a do encaixe, conta por conta
 * (`spreadSummary`: as pontas entram dos dois lados e se anulam); pelos rolos, os metros são os de verdade.
 */
import { pliesByColor, spreadMeters } from "@alinhavo/export/spread";
import { isMainFabricMarker } from "./encaixe/marker-role";
import { readSizeCounts } from "./production";

export interface RoiOrderRow {
  id: string;
  number: number;
  label: string;
  stage: string;
  quantities: unknown;
  marker: {
    number: number;
    length_mm: number | string;
    efficiency: number | string;
    demand: unknown;
    fabric_role: string | null;
    /** Tecido do risco (`markers.fabric_id`); null se o risco não guardou tecido. */
    fabrics?: { price_cents: number | null } | null;
  } | null;
  /** Preço do tecido do produto, em centavos por metro: vale quando o risco não guardou tecido. */
  productFabricPriceCents?: number | null;
  /** Entradas nas etapas, gravadas pelo banco. */
  events: readonly { stage: string; entered_at: string }[];
  /** Reservas de rolo; só as confirmadas têm metros. */
  rolls: readonly { used_m: number | string | null; confirmed_at: string | null }[];
}

export interface RoiOrder {
  id: string;
  number: number;
  label: string;
  /** Quando o tecido foi cortado; null = ainda no corte. */
  cutAt: string | null;
  /** Metros cortados (ou a cortar) e de onde saíram; null = não dá para contar. */
  fabricMm: number | null;
  source: "rolos" | "enfesto" | null;
  markerNumber: number | null;
  /** Comprimento do risco (mm) e folhas do enfesto pela grade da OP (0 sem risco). */
  markerLengthMm: number;
  plies: number;
  /** Preço do metro do tecido do risco (ou do produto), em centavos; null = sem preço cadastrado. */
  fabricPriceCents: number | null;
  /** Aproveitamento do risco (0..1); null = fora da conta. */
  efficiency: number | null;
  /** Por que a OP ficou fora da conta; null = entra. */
  skipped: string | null;
}

const BEFORE_CUT = new Set(["corte", "cancelada"]);

/**
 * Quando a OP saiu do corte: a primeira etapa seguinte depois da última vez em que ela esteve no corte
 * (voltar ao corte por engano não conta duas vezes). Metros confirmados antes disso já são tecido cortado.
 */
function cutDate(o: RoiOrderRow): string | null {
  const events = [...o.events].sort((a, b) => Date.parse(a.entered_at) - Date.parse(b.entered_at));
  const lastCut = events.findLastIndex((e) => e.stage === "corte");
  const left = BEFORE_CUT.has(o.stage) ? undefined : events.slice(lastCut + 1).find((e) => !BEFORE_CUT.has(e.stage))?.entered_at;
  const used = o.rolls.flatMap((r) => (r.confirmed_at ? [r.confirmed_at] : []));
  return [...used, ...(left ? [left] : [])].sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
}

/** As OPs com o que foi (ou vai ser) cortado em cada uma; as canceladas ficam de fora. */
export function roiOrders(rows: readonly RoiOrderRow[]): RoiOrder[] {
  return rows
    .filter((o) => o.stage !== "cancelada")
    .map((o) => {
      const m = o.marker;
      const usedM = o.rolls.reduce((s, r) => s + (r.confirmed_at ? Number(r.used_m) || 0 : 0), 0);
      const plies = m ? pliesByColor(readSizeCounts(m.demand), [readSizeCounts(o.quantities)]).plies : 0;
      const plannedM = m ? spreadMeters(plies, Number(m.length_mm)) : 0;
      const price = m?.fabrics ? m.fabrics.price_cents : o.productFabricPriceCents;
      const meters = usedM > 0 ? usedM : plannedM;
      const efficiency = m ? Number(m.efficiency) : 0;
      const skipped = !m
        ? "sem risco na OP"
        : !isMainFabricMarker(m)
          ? "o risco não é só do tecido principal"
          : !(efficiency > 0 && efficiency <= 1)
            ? "risco sem aproveitamento"
            : !(meters > 0)
              ? "o risco não tem os tamanhos da OP"
              : null;
      return {
        id: o.id,
        number: o.number,
        label: o.label,
        cutAt: cutDate(o),
        fabricMm: meters > 0 ? meters * 1000 : null,
        source: usedM > 0 ? ("rolos" as const) : plannedM > 0 ? ("enfesto" as const) : null,
        markerNumber: m?.number ?? null,
        markerLengthMm: m ? Number(m.length_mm) : 0,
        plies,
        fabricPriceCents: price != null && Number.isFinite(price) && price > 0 ? Math.trunc(price) : null,
        efficiency: skipped ? null : efficiency,
        skipped,
      };
    })
    .sort((a, b) => b.number - a.number);
}

/** Os números de "Como era antes" que a economia usa. */
export type RoiPriceBaseline = { efficiencyPct: number | null; pricePerMeterCents: number };

export interface OrderSaving {
  /** Tecido poupado (mm); negativo quando o risco foi pior que o de antes. */
  savedMm: number;
  cents: number;
  /** Preço usado, em centavos por metro, e de onde veio. */
  priceCents: number;
  priceSource: "tecido" | "antes";
}

/**
 * A economia de uma OP. Pelo enfesto, a mesma conta do encaixe (`computeMarkerSavings` × folhas, com o mesmo
 * arredondamento por folha), então o mesmo risco dá os mesmos reais nas duas telas. Pelos rolos, os metros
 * confirmados × (agora ÷ antes − 1). Fora da conta ou sem o aproveitamento de antes, null.
 */
export function orderSaving(o: RoiOrder, b: RoiPriceBaseline): OrderSaving | null {
  if (o.efficiency === null || o.fabricMm === null || !b.efficiencyPct || b.efficiencyPct <= 0) return null;
  const ref = b.efficiencyPct / 100;
  const savedMm =
    o.source === "enfesto" ? (Math.round(o.markerLengthMm * (o.efficiency / ref)) - o.markerLengthMm) * o.plies : savedFabricMm(o.fabricMm, o.efficiency, b.efficiencyPct);
  const priceCents = o.fabricPriceCents ?? b.pricePerMeterCents;
  return { savedMm, cents: Math.round((savedMm / 1000) * priceCents), priceCents, priceSource: o.fabricPriceCents !== null ? "tecido" : "antes" };
}

export interface CutSummary {
  /** Metros das OPs que entram na conta, em mm. */
  fabricMm: number;
  /** Aproveitamento médio, pesado pelos metros (0..1); null sem OP na conta. */
  avgEfficiency: number | null;
}

export interface CutSavings extends CutSummary {
  /** Soma do tecido poupado de cada OP (mm) e dos reais, cada OP pelo seu preço; podem ser negativos. */
  savedMm: number;
  savedCents: number;
  /** Metros cortados (mm) que foram para a conta pelo preço de antes, por falta de preço no tecido. */
  oldPriceFabricMm: number;
}

export function cutSummary(orders: readonly RoiOrder[]): CutSummary;
export function cutSummary(orders: readonly RoiOrder[], b: RoiPriceBaseline): CutSavings;
export function cutSummary(orders: readonly RoiOrder[], b?: RoiPriceBaseline): CutSummary | CutSavings {
  let fabricMm = 0;
  let weighted = 0;
  let savedMm = 0;
  let savedCents = 0;
  let oldPriceFabricMm = 0;
  for (const o of orders) {
    if (o.efficiency === null || o.fabricMm === null) continue;
    fabricMm += o.fabricMm;
    weighted += o.fabricMm * o.efficiency;
    const saving = b ? orderSaving(o, b) : null;
    if (!saving) continue;
    savedMm += saving.savedMm;
    savedCents += saving.cents;
    if (saving.priceSource === "antes") oldPriceFabricMm += o.fabricMm;
  }
  const summary = { fabricMm, avgEfficiency: fabricMm > 0 ? weighted / fabricMm : null };
  return b ? { ...summary, savedMm, savedCents, oldPriceFabricMm } : summary;
}

/**
 * Tecido poupado (mm) num corte de `fabricMm` com o aproveitamento `efficiency`: as mesmas peças, com o de
 * antes, gastariam fabricMm × agora ÷ antes. Negativo quando o risco foi pior que o de antes.
 */
export function savedFabricMm(fabricMm: number, efficiency: number, beforePct: number | null): number {
  return beforePct && beforePct > 0 ? fabricMm * (efficiency / (beforePct / 100) - 1) : 0;
}

export interface RoiForecast {
  fabricMm: number;
  cents: number;
  /** "ops": as OPs que ainda estão no corte. "riscos": sem OP nenhuma, os riscos salvos aplicados ao tecido de um mês. */
  basis: "ops" | "riscos";
  count: number;
}

/**
 * Economia prevista, ainda não cortada: aparece à parte, fora do total. Vem das OPs no corte; para quem ainda
 * não usa OP (o teste grátis), dos riscos do mês, o mais novo de cada produto, no tecido que a confecção diz
 * gastar por mês. Sem economia a prever, null.
 */
export function roiForecast(
  b: { efficiencyPct: number | null; pricePerMeterCents: number; monthlyFabricMm: number },
  orders: readonly RoiOrder[],
  markers: readonly { product_id: string; number: number; efficiency: number | string; fabric_role: string | null }[],
): RoiForecast | null {
  const waiting = orders.filter((o) => o.cutAt === null && o.skipped === null);
  if (waiting.length > 0) {
    // Cada OP pelo preço do seu tecido, como no que já foi cortado.
    const s = cutSummary(waiting, b);
    return s.savedMm > 0 ? { fabricMm: s.savedMm, cents: s.savedCents, basis: "ops", count: waiting.length } : null;
  }
  if (orders.some((o) => o.skipped === null) || !b.efficiencyPct) return null;
  const latest = new Map<string, { number: number; efficiency: number }>();
  for (const m of markers) {
    if (!isMainFabricMarker(m) || !(Number(m.efficiency) > 0) || m.number < (latest.get(m.product_id)?.number ?? 0)) continue;
    latest.set(m.product_id, { number: m.number, efficiency: Number(m.efficiency) });
  }
  if (latest.size === 0) return null;
  const avg = [...latest.values()].reduce((s, m) => s + m.efficiency, 0) / latest.size;
  // Aqui o tecido do mês é o de antes: a mesma área, com o risco de agora, cabe em menos metros. Sem OP não
  // há tecido de uma OP: o preço é o de "Como era antes" (a tela diz).
  const fabricMm = b.monthlyFabricMm * (1 - b.efficiencyPct / 100 / avg);
  return fabricMm > 0 ? { fabricMm, cents: Math.round((fabricMm / 1000) * b.pricePerMeterCents), basis: "riscos", count: latest.size } : null;
}
