/**
 * Economia do encaixe pelo que foi cortado (Fase 13.11): o risco de cada OP, pesado pelos metros que saíram
 * dos rolos ou, sem baixa de rolo, pelos metros do enfesto. Risco salvo sem OP e OP cancelada não entram.
 * Puro e sempre estimativa: o aproveitamento de antes é o que a confecção informou.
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
  marker: { number: number; length_mm: number | string; efficiency: number | string; demand: unknown; fabric_role: string | null } | null;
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
      const plannedM = m ? spreadMeters(pliesByColor(readSizeCounts(m.demand), [readSizeCounts(o.quantities)]).plies, Number(m.length_mm)) : 0;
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
        efficiency: skipped ? null : efficiency,
        skipped,
      };
    })
    .sort((a, b) => b.number - a.number);
}

export interface CutSummary {
  /** Metros das OPs que entram na conta, em mm. */
  fabricMm: number;
  /** Aproveitamento médio, pesado pelos metros (0..1); null sem OP na conta. */
  avgEfficiency: number | null;
}

export function cutSummary(orders: readonly RoiOrder[]): CutSummary {
  let fabricMm = 0;
  let weighted = 0;
  for (const o of orders) {
    if (o.efficiency === null || o.fabricMm === null) continue;
    fabricMm += o.fabricMm;
    weighted += o.fabricMm * o.efficiency;
  }
  return { fabricMm, avgEfficiency: fabricMm > 0 ? weighted / fabricMm : null };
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
  const result = (fabricMm: number, basis: RoiForecast["basis"], count: number): RoiForecast | null =>
    fabricMm > 0 ? { fabricMm, cents: Math.round((fabricMm / 1000) * b.pricePerMeterCents), basis, count } : null;
  const waiting = orders.filter((o) => o.cutAt === null && o.skipped === null);
  if (waiting.length > 0) {
    const s = cutSummary(waiting);
    return result(savedFabricMm(s.fabricMm, s.avgEfficiency!, b.efficiencyPct), "ops", waiting.length);
  }
  if (orders.some((o) => o.skipped === null) || !b.efficiencyPct) return null;
  const latest = new Map<string, { number: number; efficiency: number }>();
  for (const m of markers) {
    if (!isMainFabricMarker(m) || !(Number(m.efficiency) > 0) || m.number < (latest.get(m.product_id)?.number ?? 0)) continue;
    latest.set(m.product_id, { number: m.number, efficiency: Number(m.efficiency) });
  }
  if (latest.size === 0) return null;
  const avg = [...latest.values()].reduce((s, m) => s + m.efficiency, 0) / latest.size;
  // Aqui o tecido do mês é o de antes: a mesma área, com o risco de agora, cabe em menos metros.
  return result(b.monthlyFabricMm * (1 - b.efficiencyPct / 100 / avg), "riscos", latest.size);
}
