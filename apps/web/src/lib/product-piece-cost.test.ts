import { mainFabricArea } from "@alinhavo/export/tech-pack";
import { describe, expect, it } from "vitest";
import { exampleDocument } from "./examples";
import { pieceCost } from "./piece-cost";
import { productPackMarker, productPieceCost } from "./product-piece-cost";

const doc = exampleDocument("saia");
const area = mainFabricArea(doc, doc.baseSize);
const product = { pilot_consumption_m: null, sewing_cents: 1200, laundry_cents: null, waste_pct: "5", operational_sequence: null };
const fabric = { width_mm: 1500, price_cents: 3000 };
const marker = { id: "r", number: 7, fabric_role: null, pattern_version: 2, width_mm: 1500, length_mm: "4000", efficiency: "0.82" };
const base = { product, fabric, doc, packMarker: null, lastPack: null, trims: [{ quantity: "2", unit_price_cents: 150 }], minuteCostCents: null };

describe("Custo da peça a partir do banco (Fase 20.4)", () => {
  it("completo: a mesma conta da pieceCost, com os números em texto do banco", () => {
    const packMarker = productPackMarker({ current_version: 2 }, fabric, [marker], []);
    const c = productPieceCost({ ...base, packMarker });
    expect(c.complete).toBe(true);
    expect(c).toEqual(
      pieceCost({
        fabric: { widthMm: 1500, priceCents: 3000 },
        base: { size: doc.baseSize, areaMm2: area },
        marker: { number: 7, widthMm: 1500, lengthMm: 4000, efficiency: 0.82, orderNumber: undefined },
        pilotMeters: null,
        techPack: null,
        trims: [{ quantity: 2, unitPriceCents: 150 }],
        sewingCents: 1200,
        sequenceSewingCents: null,
        laundryCents: null,
        wastePct: 5,
      }),
    );
    expect(c.lines[0]!.note).toContain("risco nº 7");
  });

  it("sem tecido nem costura: parcial, e diz o que falta", () => {
    const c = productPieceCost({ ...base, fabric: null, product: { ...product, sewing_cents: null } });
    expect(c.complete).toBe(false);
    expect(c.missing).toEqual(expect.arrayContaining(["ligar o tecido", expect.stringContaining("costura")]));
  });

  it("sem molde, usa os metros da última ficha", () => {
    const data = { pattern: { baseSize: "M" }, consumption: { bySize: { M: { meters: 1.5 } } } } as never;
    expect(productPieceCost({ ...base, doc: null, lastPack: { number: 4, data } }).lines[0]).toMatchObject({ cents: 4500, note: expect.stringContaining("ficha nº 4") });
  });

  it("o risco do custo é o da ficha: versão atual, na largura do tecido ou de uma OP", () => {
    const wide = { ...marker, id: "w", number: 9, width_mm: 1470 };
    expect(productPackMarker({ current_version: 2 }, fabric, [marker, wide], [])?.marker.number).toBe(7);
    expect(productPackMarker({ current_version: 2 }, fabric, [marker, wide], [{ number: 3, stage: "corte", marker_id: "w" }])).toMatchObject({ marker: { number: 9 }, orderNumber: 3 });
    expect(productPackMarker({ current_version: 3 }, fabric, [marker], [])).toBeNull();
    expect(productPackMarker(null, fabric, [marker], [])).toBeNull();
  });
});
