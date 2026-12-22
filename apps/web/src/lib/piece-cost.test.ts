import { buildTechPack, mainFabricArea, type TechPackInput, type TechPackMarker } from "@alinhavo/export/tech-pack";
import { describe, expect, it } from "vitest";
import { exampleDocument } from "./examples";
import { marginOnTarget, pieceCost, type PieceCostInput } from "./piece-cost";

const doc = exampleDocument("calca");
const area = mainFabricArea(doc, doc.baseSize);
const marker: TechPackMarker = { number: 3, widthMm: 1500, lengthMm: 2400, efficiency: 0.86 };

/** Sem molde: os metros saem da última ficha, o caminho mais simples para conferir as outras linhas. */
const base: PieceCostInput = {
  fabric: { widthMm: 1500, priceCents: 3000 },
  base: null,
  marker: null,
  pilotMeters: null,
  techPack: { number: 3, size: "M", meters: 1.2, totalCents: null },
  trims: [
    { quantity: 1, unitPriceCents: 250 },
    { quantity: 4, unitPriceCents: 15 },
  ],
  sewingCents: 1200,
  sequenceSewingCents: null,
  laundryCents: null,
  wastePct: 10,
};
const live: PieceCostInput = { ...base, base: { size: doc.baseSize, areaMm2: area } };
const line = (c: ReturnType<typeof pieceCost>, key: string) => c.lines.find((l) => l.key === key);

describe("pieceCost", () => {
  it("soma como a ficha técnica: tecido + perda + aviamentos + costura + lavanderia", () => {
    const c = pieceCost({ ...base, laundryCents: 500 });
    // tecido 1,2 × 30 = 36,00; perda 3,60; aviamentos 2,50 + 0,60; costura 12,00; lavanderia 5,00
    expect(c.totalCents).toBe(3600 + 360 + 310 + 1200 + 500);
    expect(c.complete).toBe(true);
    expect(c.missing).toEqual([]);
    expect(line(c, "tecido")?.note).toContain("ficha nº 3");
  });

  it("sem consumo não inventa metros: custo parcial e diz o que falta", () => {
    const c = pieceCost({ ...base, techPack: null });
    expect(line(c, "tecido")?.cents).toBeNull();
    expect(line(c, "perda")?.cents).toBeNull();
    expect(c.complete).toBe(false);
    expect(c.missing.join(" ")).toContain("ligue um molde");
    expect(c.totalCents).toBe(310 + 1200);
    const semLargura = pieceCost({ ...live, techPack: null, fabric: { widthMm: null, priceCents: 3000 } });
    expect(semLargura.missing.join(" ")).toContain("largura do tecido");
  });

  it("sem tecido ou sem preço, avisa", () => {
    expect(pieceCost({ ...base, fabric: null }).missing[0]).toBe("ligar o tecido");
    expect(pieceCost({ ...base, fabric: { widthMm: 1500, priceCents: null } }).missing[0]).toContain("preço do metro");
  });

  it("costura informada vence a do minuto costurado; sem nenhuma, falta", () => {
    expect(line(pieceCost({ ...base, sequenceSewingCents: 900 }), "costura")?.cents).toBe(1200);
    expect(line(pieceCost({ ...base, sewingCents: null, sequenceSewingCents: 900 }), "costura")).toMatchObject({ cents: 900, note: "pelo minuto costurado" });
    expect(pieceCost({ ...base, sewingCents: null }).complete).toBe(false);
  });

  it("aviamento sem preço fica fora da conta e é avisado", () => {
    const c = pieceCost({ ...base, trims: [{ quantity: 2, unitPriceCents: null }, { quantity: 1, unitPriceCents: 100 }] });
    expect(line(c, "aviamentos")).toMatchObject({ cents: 100, note: "1 sem preço, fora da conta" });
    // Fase 15.1: o custo não está completo; sem nenhum aviamento cadastrado, pode estar.
    expect(c.complete).toBe(false);
    expect(c.missing).toEqual(["o preço de 1 aviamento"]);
    expect(pieceCost({ ...base, trims: [] }).complete).toBe(true);
  });
});

describe("um custo só, em Materiais e na ficha (Fase 13.11)", () => {
  const trims = [{ name: "Botão", quantity: 1, unit: "un", unitPriceCents: 250 }];
  const operationalSequence = [{ order: 1, operation: "Fechar", machine: "Reta 1 agulha", timeMinutes: 12.5 }];

  /** A ficha e o cartão com os mesmos dados; devolve o cartão e o total da ficha no tamanho-base. */
  function both(extra: { marker?: TechPackMarker; pilot?: number; widthMm?: number; sewingCents?: number | null }) {
    const fabric = { widthMm: extra.widthMm ?? 1500, priceCents: 3790 };
    const sewingCents = extra.sewingCents === undefined ? 1800 : extra.sewingCents;
    const input: TechPackInput = {
      generatedAt: "2026-12-20T12:00:00.000Z",
      product: { reference: null, name: "Calça", status: "aprovado", collection: null, pilotConsumptionM: extra.pilot ?? null },
      pattern: { name: "Calça", version: 1, document: doc },
      fabric: { name: "Jeans", composition: null, weightGsm: 380, ...fabric },
      trims,
      operations: { sewingCents, laundryCents: 650, wastePct: 3 },
      marker: extra.marker ?? null,
      operationalSequence,
      minuteCostCents: 90,
    };
    const pack = buildTechPack(input);
    const packTotal = pack.operations!.totalCentsBySize[doc.baseSize]!;
    const card = pieceCost({
      fabric,
      base: { size: doc.baseSize, areaMm2: area },
      marker: extra.marker ?? null,
      pilotMeters: extra.pilot ?? null,
      techPack: { number: 1, size: doc.baseSize, meters: pack.consumption.bySize[doc.baseSize]!.meters, totalCents: packTotal },
      trims,
      sewingCents,
      sequenceSewingCents: 1125,
      laundryCents: 650,
      wastePct: 3,
    });
    return { card, packTotal, method: pack.consumption.method };
  }

  it.each([
    ["risco e piloto: vale o risco", { marker, pilot: 1.5 }, "nesting", "risco nº 3"],
    ["só o risco", { marker }, "nesting", "risco nº 3"],
    ["só a piloto", { pilot: 1.5 }, "pilot", "medidos na piloto"],
    ["nenhum dos dois: a estimativa", {}, "area", "80% de aproveitamento"],
    ["risco de outra largura, sem OP: não serve", { marker, widthMm: 1600 }, "area", "80% de aproveitamento"],
    ["risco de outra largura, de uma OP", { marker: { ...marker, orderNumber: 7 }, widthMm: 1600 }, "nesting", "o da OP nº 7"],
    ["costura só pelo minuto costurado", { marker, sewingCents: null }, "nesting", "risco nº 3"],
  ] as const)("%s", (_name, extra, method, note) => {
    const { card, packTotal, method: packMethod } = both(extra);
    expect(packMethod).toBe(method);
    expect(line(card, "tecido")?.note).toContain(note);
    expect(card.complete).toBe(true);
    expect(card.totalCents).toBe(packTotal);
    expect(card.outdatedPack).toBeNull();
  });

  it("o outro consumo aparece só para conferir", () => {
    expect(both({ marker, pilot: 5 }).card.check).toMatch(/a piloto gastou 5 m, .*% a mais que o risco/);
    expect(both({ pilot: 1.5 }).card.check).toMatch(/pela área das peças, com 80%/);
    expect(both({ marker }).card.check).toBeNull();
  });

  it("ficha de antes do risco: o cartão diz que o custo dela mudou", () => {
    const old = both({}).packTotal;
    const c = pieceCost({ ...live, marker, techPack: { number: 2, size: "M", meters: 1.1, totalCents: old } });
    expect(c.outdatedPack).toEqual({ number: 2, totalCents: old });
  });
});

describe("marginOnTarget", () => {
  it("margem e markup sobre o preço-alvo", () => {
    expect(marginOnTarget(5000, 15000)).toEqual({ pct: 66.7, markup: 3 });
    expect(marginOnTarget(5000, null)).toBeNull();
    expect(marginOnTarget(0, 15000)).toBeNull();
  });
});
