import { describe, expect, it } from "vitest";
import { marginOnTarget, pieceCost, type PieceCostInput } from "./piece-cost";

const base: PieceCostInput = {
  fabricPriceCents: 3000,
  hasFabric: true,
  pilotMeters: null,
  techPackMeters: { meters: 1.2, packNumber: 3, size: "M" },
  trims: [
    { quantity: 1, unitPriceCents: 250 },
    { quantity: 4, unitPriceCents: 15 },
  ],
  sewingCents: 1200,
  sequenceSewingCents: null,
  laundryCents: null,
  wastePct: 10,
};

describe("pieceCost", () => {
  it("soma como a ficha técnica: tecido + perda + aviamentos + costura + lavanderia", () => {
    const c = pieceCost({ ...base, laundryCents: 500 });
    // tecido 1,2 × 30 = 36,00; perda 3,60; aviamentos 2,50 + 0,60; costura 12,00; lavanderia 5,00
    expect(c.totalCents).toBe(3600 + 360 + 310 + 1200 + 500);
    expect(c.complete).toBe(true);
    expect(c.missing).toEqual([]);
    expect(c.lines.find((l) => l.key === "tecido")?.note).toContain("ficha Nº 3");
  });

  it("o consumo medido na piloto vence o da ficha", () => {
    const c = pieceCost({ ...base, pilotMeters: 1 });
    expect(c.lines.find((l) => l.key === "tecido")?.cents).toBe(3000);
    expect(c.lines.find((l) => l.key === "tecido")?.note).toContain("piloto");
  });

  it("sem consumo não inventa metros: custo parcial e diz o que falta", () => {
    const c = pieceCost({ ...base, techPackMeters: null });
    expect(c.lines.find((l) => l.key === "tecido")?.cents).toBeNull();
    expect(c.lines.find((l) => l.key === "perda")?.cents).toBeNull();
    expect(c.complete).toBe(false);
    expect(c.missing.join(" ")).toContain("consumo");
    expect(c.totalCents).toBe(310 + 1200);
  });

  it("sem tecido ou sem preço, avisa", () => {
    expect(pieceCost({ ...base, hasFabric: false, fabricPriceCents: null }).missing[0]).toBe("ligar o tecido");
    expect(pieceCost({ ...base, fabricPriceCents: null }).missing[0]).toContain("preço do metro");
  });

  it("costura informada vence a do minuto costurado; sem nenhuma, falta", () => {
    expect(pieceCost({ ...base, sequenceSewingCents: 900 }).lines.find((l) => l.key === "costura")?.cents).toBe(1200);
    const seq = pieceCost({ ...base, sewingCents: null, sequenceSewingCents: 900 });
    expect(seq.lines.find((l) => l.key === "costura")).toMatchObject({ cents: 900, note: "pelo minuto costurado" });
    expect(pieceCost({ ...base, sewingCents: null }).complete).toBe(false);
  });

  it("aviamento sem preço fica fora da conta e é avisado", () => {
    const c = pieceCost({ ...base, trims: [{ quantity: 2, unitPriceCents: null }, { quantity: 1, unitPriceCents: 100 }] });
    expect(c.lines.find((l) => l.key === "aviamentos")).toMatchObject({ cents: 100, note: "1 sem preço, fora da conta" });
  });
});

describe("marginOnTarget", () => {
  it("margem e markup sobre o preço-alvo", () => {
    expect(marginOnTarget(5000, 15000)).toEqual({ pct: 66.7, markup: 3 });
    expect(marginOnTarget(5000, null)).toBeNull();
    expect(marginOnTarget(0, 15000)).toBeNull();
  });
});
