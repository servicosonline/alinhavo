/**
 * O custo da peça de um produto a partir das linhas do banco (Fase 20.4): uma montagem só para a aba Materiais e
 * para a Nova OP, senão as duas telas dariam custos diferentes. A conta é a `pieceCost`. Puro.
 */
import type { PatternDocument } from "@alinhavo/geometry";
import { mainFabricArea, readOperationalSequence, summarizeOperationalCost, type TechPackData } from "@alinhavo/export/tech-pack";
import { techPackMarker, type MarkerRoleRow, type OrderMarkerLink } from "./encaixe/marker-role";
import { pieceConsumption, pieceCost, type PieceCost } from "./piece-cost";

type CostMarkerRow = MarkerRoleRow & {
  id: string;
  number: number;
  pattern_version: number;
  width_mm: number;
  length_mm: number | string;
  efficiency: number | string;
};

/** O risco que a ficha usaria (generateTechPack): tecido principal, versão atual do molde, na largura do tecido ou de uma OP. */
export function productPackMarker<T extends CostMarkerRow>(
  pattern: { current_version: number } | null,
  fabric: { width_mm: number | null } | null,
  markers: readonly T[],
  orders: readonly OrderMarkerLink[],
): { marker: T; orderNumber?: number } | null {
  return pattern && pattern.current_version > 0 && fabric?.width_mm
    ? techPackMarker(markers, orders, { version: pattern.current_version, widthMm: fabric.width_mm })
    : null;
}

/** O que se usa da ficha guardada. */
export type CostPackData = Partial<Pick<TechPackData, "pattern" | "consumption" | "operations" | "materialCentsBySize">>;

type ConsumptionSource = {
  product: { pilot_consumption_m: number | string | null };
  fabric: { width_mm: number | null } | null;
  /** A versão atual do molde (null sem ela). */
  doc: PatternDocument | null;
  packMarker: { marker: CostMarkerRow; orderNumber?: number } | null;
  /** A última ficha. */
  lastPack: { number: number; data: CostPackData | null } | null;
};

/** O que a conta usa e não é valor em reais (o custo da última ficha fica com quem o vê). */
function consumptionInput(i: ConsumptionSource) {
  const { doc, packMarker } = i;
  const pack = i.lastPack?.data;
  const size = pack?.pattern?.baseSize;
  return {
    base: doc ? { size: doc.baseSize, areaMm2: mainFabricArea(doc, doc.baseSize) } : null,
    marker: packMarker
      ? {
          number: packMarker.marker.number,
          widthMm: packMarker.marker.width_mm,
          lengthMm: Number(packMarker.marker.length_mm),
          efficiency: Number(packMarker.marker.efficiency),
          orderNumber: packMarker.orderNumber,
        }
      : null,
    pilotMeters: i.product.pilot_consumption_m != null ? Number(i.product.pilot_consumption_m) : null,
    techPack: size ? { number: i.lastPack!.number, size, meters: pack.consumption?.bySize?.[size]?.meters ?? null, totalCents: null } : null,
  };
}

/** Os metros da peça para quem não vê valores: a mesma escolha do custo (risco, piloto, estimativa ou ficha). */
export const productConsumption = (i: ConsumptionSource) => pieceConsumption({ ...consumptionInput(i), fabricWidthMm: i.fabric?.width_mm ?? null });

export function productPieceCost(
  i: ConsumptionSource & {
    product: {
      sewing_cents: number | null;
      laundry_cents: number | null;
      waste_pct: number | string | null;
      operational_sequence: unknown;
    };
    fabric: { price_cents: number | null } | null;
    trims: readonly { quantity: number | string; unit_price_cents: number | null }[];
    minuteCostCents: number | null;
  },
): PieceCost {
  const { product: p, fabric } = i;
  const { techPack, ...consumption } = consumptionInput(i);
  const pack = i.lastPack?.data;
  return pieceCost({
    ...consumption,
    fabric: fabric ? { widthMm: fabric.width_mm, priceCents: fabric.price_cents } : null,
    techPack: techPack && {
      ...techPack,
      totalCents: pack?.operations?.totalCentsBySize?.[techPack.size] ?? pack?.materialCentsBySize?.[techPack.size] ?? null,
    },
    trims: i.trims.map((t) => ({ quantity: Number(t.quantity), unitPriceCents: t.unit_price_cents })),
    sewingCents: p.sewing_cents,
    sequenceSewingCents: summarizeOperationalCost(readOperationalSequence(p.operational_sequence), i.minuteCostCents, p.sewing_cents).calculatedSewingCents,
    laundryCents: p.laundry_cents,
    wastePct: p.waste_pct != null ? Number(p.waste_pct) : null,
  });
}
