import { buildTechPack, type TechPackData, type TechPackInput } from "@alinhavo/export/tech-pack";
import { describe, expect, it } from "vitest";
import { exampleDocument } from "./examples";
import { NO_PACK_COST, packCost } from "./pack-cost";

const input: TechPackInput = {
  generatedAt: "2026-12-21T12:00:00.000Z",
  product: { reference: "RP27-02", name: "Blusa", status: "producao", collection: null },
  pattern: { name: "Blusa", version: 1, document: exampleDocument("blusa") },
  fabric: { name: "Linho", composition: null, weightGsm: 180, widthMm: 1400, priceCents: 3000 },
  trims: [],
};
const button = { name: "Botão", quantity: 5, unit: "un", unitPriceCents: 40 };

describe("packCost", () => {
  it("só o tecido: devolve o valor, mas incompleto", () => {
    const pack = buildTechPack(input);
    expect(pack.operations).toBeUndefined();
    expect(packCost(pack)).toEqual({ cents: pack.materialCentsBySize[pack.pattern.baseSize], complete: false, missing: ["sem costura"] });
  });

  it("só lavanderia ou perda: a ficha tem total, e mesmo assim falta a costura", () => {
    const pack = buildTechPack({ ...input, operations: { laundryCents: 500, wastePct: 3 } });
    expect(pack.operations!.totalCentsBySize[pack.pattern.baseSize]).toBeGreaterThan(0);
    expect(packCost(pack)).toMatchObject({ complete: false, missing: ["sem costura"] });
  });

  it("completo com a costura informada ou pelo minuto costurado, sem exigir aviamento", () => {
    expect(packCost(buildTechPack({ ...input, operations: { sewingCents: 1200 } }))).toMatchObject({ complete: true, missing: [] });
    const minutes = buildTechPack({
      ...input,
      operationalSequence: [{ order: 1, operation: "Fechar", machine: "Reta 1 agulha", timeMinutes: 10 }],
      minuteCostCents: 90,
    });
    expect(packCost(minutes)).toMatchObject({ complete: true });
  });

  it("aviamento cadastrado sem preço deixa incompleto", () => {
    const pack = buildTechPack({ ...input, trims: [button, { ...button, name: "Linha", unitPriceCents: null }], operations: { sewingCents: 1200 } });
    expect(packCost(pack)).toMatchObject({ complete: false, missing: ["1 aviamento sem preço"] });
  });

  it("sem o preço do tecido não há valor", () => {
    const pack = buildTechPack({ ...input, fabric: { ...input.fabric!, priceCents: null }, operations: { sewingCents: 1200 } });
    expect(packCost(pack)).toEqual({ cents: null, complete: false, missing: ["sem o custo do tecido"] });
  });

  it("sem ficha, ou com ficha antiga sem os campos de hoje, não quebra", () => {
    expect(packCost(null)).toEqual(NO_PACK_COST);
    expect(packCost({} as TechPackData)).toEqual(NO_PACK_COST);
    const old = { pattern: { baseSize: "M" }, materialCentsBySize: { M: 1000 } } as unknown as TechPackData;
    expect(packCost(old)).toEqual({ cents: 1000, complete: false, missing: ["sem costura"] });
  });
});
