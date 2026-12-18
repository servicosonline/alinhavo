import type { PatternDocument } from "@alinhavo/geometry";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { saia as saiaBase } from "./fixture";
import { garmentChartOf, pilotComparison, pilotFields, readPilotMeasurements, washedNote } from "./garment-chart";
import { buildTechPack, type TechPackInput } from "./tech-pack";
import { exportTechPackPdf } from "./tech-pack-pdf";
import { techPackSheets } from "./tech-pack-xlsx";

/** A saia de teste vestida: frente e costas na dobra, com posição no corpo e a lateral costurada. */
function saia(): PatternDocument {
  const doc = saiaBase();
  doc.pieces = doc.pieces.map((p) => ({
    ...p,
    fold: 3,
    placement: { side: p.id === "frente" ? ("frente" as const) : ("costas" as const), anchor: "cintura" as const, offset: 0 },
  }));
  doc.seams = [{ id: "lat", a: { piece: "frente", segment: 1 }, b: { piece: "costas", segment: 1 }, direction: "same" }];
  return doc;
}

const FABRIC = { name: "Jeans", composition: null, widthMm: 1500, weightGsm: 380, priceCents: 3990, shrinkageWarpPct: 3, shrinkageWeftPct: 10 };
const PILOT = { size: "M", washed: true, values: { cintura: 600, lateral: 100 } };

function input(overrides: Partial<TechPackInput> = {}): TechPackInput {
  return {
    generatedAt: "2026-12-18T12:00:00.000Z",
    product: { reference: null, name: "Saia", status: "prova", collection: null },
    pattern: { name: "Saia", version: 1, document: saia() },
    fabric: FABRIC,
    trims: [],
    ...overrides,
  };
}

describe("tabela da peça pronta na ficha (12.11)", () => {
  it("antes e depois da lavanderia, por tamanho, com tolerância", () => {
    const chart = buildTechPack(input()).garmentChart!;
    expect(chart.sizes).toEqual(saia().sizes);
    const cintura = chart.rows.find((r) => r.key === "cintura")!;
    expect(cintura.toleranceMm).toBe(10);
    for (const s of chart.sizes) expect(cintura.washedBySizeMm![s]! / cintura.bySizeMm[s]!).toBeCloseTo(0.9, 2);
    expect(washedNote(chart)).toContain("urdume 3%, trama 10%");
  });

  it("tecido sem encolhimento completo: a confirmar, sem inventar número", () => {
    for (const fabric of [null, { ...FABRIC, shrinkageWeftPct: null }]) {
      const chart = buildTechPack(input({ fabric })).garmentChart!;
      expect(chart.washedBy).toBeNull();
      expect(chart.rows.every((r) => r.washedBySizeMm === undefined)).toBe(true);
      expect(washedNote(chart)).toContain("a confirmar");
    }
  });

  it("a piloto sai ao lado do molde na mesma condição, e acusa o que passou da tolerância", () => {
    const chart = buildTechPack(input({ pilotMeasurements: PILOT })).garmentChart!;
    const cintura = chart.rows.find((r) => r.key === "cintura")!;
    const c = pilotComparison(chart).find((x) => x.key === "cintura")!;
    expect(c.patternMm).toBe(cintura.washedBySizeMm!.M);
    expect(c.diffMm).toBeCloseTo(600 - cintura.washedBySizeMm!.M!, 1);
    expect(c.out).toBe(Math.abs(c.diffMm!) > 10);
    // Medida depois da lavanderia sem o % do tecido: mostra só a da piloto.
    const semTecido = pilotComparison(buildTechPack(input({ fabric: null, pilotMeasurements: PILOT })).garmentChart!);
    expect(semTecido[0]).toMatchObject({ patternMm: null, diffMm: null, out: false });
    const certa = { ...PILOT, values: { cintura: cintura.washedBySizeMm!.M! + 10 } };
    expect(pilotComparison({ ...chart, pilot: certa })[0]!.out).toBe(false);
  });

  it("com dois blocos, cada tamanho sai do bloco que o tem", () => {
    const doc = { ...saia(), sizes: ["G", "GG"], baseSize: "G" };
    const plus = { ...saia(), sizes: ["3G"], baseSize: "3G" };
    const chart = garmentChartOf([{ size: "G", doc }, { size: "3G", doc: plus }], null)!;
    expect(Object.keys(chart.rows[0]!.bySizeMm)).toEqual(["G", "3G"]);
  });

  it("os campos da piloto incluem o que já foi medido e saiu da tabela", () => {
    const chart = buildTechPack(input({ pilotMeasurements: { ...PILOT, values: { joelho: 400 } } })).garmentChart!;
    expect(pilotFields(chart).map((f) => f.key)).toEqual(["cintura", "joelho", "lateral", "barra"]);
  });

  it("lê as medidas do banco e recusa o que não serve", () => {
    expect(readPilotMeasurements(PILOT)).toEqual(PILOT);
    expect(readPilotMeasurements({ ...PILOT, values: { cintura: 600, inventada: 3 } })!.values).toEqual({ cintura: 600 });
    for (const bad of [null, [], "x", {}, { ...PILOT, washed: 1 }, { ...PILOT, values: {} }]) expect(readPilotMeasurements(bad)).toBeNull();
  });

  it("vai para o PDF e para a planilha; ficha antiga, sem a tabela, continua abrindo", async () => {
    const data = buildTechPack(input({ pilotMeasurements: PILOT }));
    const old = { ...data };
    delete old.garmentChart;
    for (const d of [data, old]) {
      const pdf = await PDFDocument.load(await exportTechPackPdf(d, { number: 1 }));
      expect(pdf.getPageCount()).toBeGreaterThan(0);
    }
    const sheet = techPackSheets(data).find((s) => s.name === "Peça Pronta")!;
    const text = JSON.stringify(sheet.rows);
    expect(text).toContain("Cintura (volta)");
    expect(text).toContain("Piloto tamanho M, medida depois da lavanderia");
    expect(techPackSheets(old).some((s) => s.name === "Peça Pronta")).toBe(false);
  });
});
