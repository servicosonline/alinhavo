import { PDFPage, type PDFPageDrawTextOptions } from "pdf-lib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { saia } from "./fixture";
import { buildTechPack, type TechPackData, type TechPackInput } from "./tech-pack";
import { exportTechPackPdf } from "./tech-pack-pdf";

const MM = 72 / 25.4;
const RIGHT = 210 * MM - 15 * MM;

function input(overrides: Partial<TechPackInput> = {}): TechPackInput {
  return {
    generatedAt: "2026-11-14T15:00:00.000Z",
    product: { reference: "SAI-001", name: "Saia base", status: "aprovado", collection: "Verão 2027" },
    pattern: { name: "Saia base", version: 3, document: saia() },
    fabric: { name: "Sarja", composition: "98% algodão", widthMm: 1500, weightGsm: 280, priceCents: 3990 },
    trims: [{ name: "Zíper 18 cm", quantity: 1, unit: "un", unitPriceCents: 250 }],
    ...overrides,
  };
}

/** Todos os textos que saíram do PDF, com o lugar e se passam da margem direita. */
async function drawn(data: TechPackData, valuesHidden = false) {
  const original = PDFPage.prototype.drawText;
  const seen: { text: string; x: number; right: number }[] = [];
  vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, text: string, options: PDFPageDrawTextOptions = {}) {
    const width = options.font!.widthOfTextAtSize(text, options.size!);
    seen.push({ text, x: options.x!, right: options.x! + width });
    original.call(this, text, options);
  });
  await exportTechPackPdf(data, { number: 1, valuesHidden });
  vi.restoreAllMocks();
  return seen;
}

afterEach(() => vi.restoreAllMocks());

// Ficha com as frases compridas ligadas: risco com peças no contrafio e forro, comparativo com alerta, o que falta para
// ser definitiva, custo-minuto abaixo, teto estourado, tecido sem encolhimento e textos longos.
const full = () =>
  buildTechPack(
    input({
      product: {
        reference: "SAI-001",
        name: "Saia midi evasê com recortes laterais, pala nas costas e bolso faca embutido na costura",
        status: "producao",
        collection: "Alto verão 2027 · coleção cápsula de alfaiataria leve",
        sealedAt: null,
        sourcingMode: "private_label",
        targetPriceCents: 19990,
        costCeilingCents: 100,
        mixTier: "elaborado",
        pilotConsumptionM: 1.9,
        reissuedFrom: { id: "p0", reference: "SAI-000", name: "Saia midi evasê de inverno", fabricChanged: true },
      },
      marker: { number: 12, widthMm: 1500, lengthMm: 2400, efficiency: 0.61, crossGrainPieces: 3, orderNumber: 7 },
      operations: { sewingCents: 100, laundryCents: 450, wastePct: 3 },
      minuteCostCents: 80,
      operationalSequence: [{ order: 1, operation: "Fechar laterais", machine: "Overloque 4 fios (Ponto cadeia)", timeMinutes: 12.5 }],
      referenceEfficiencyPct: 85,
    }),
  );

describe("PDF da ficha técnica: nada passa da margem direita", () => {
  it.each([
    ["ficha completa", full(), false],
    ["ficha sem os valores", full(), true],
    ["consumo estimado", buildTechPack(input()), false],
    ["consumo da piloto", buildTechPack(input({ product: { reference: null, name: "Saia", status: "modelagem", collection: null, pilotConsumptionM: 1.4 } })), false],
  ] as const)("%s", async (_name, data, hidden) => {
    const out = (await drawn(data, hidden)).filter((t) => t.right > RIGHT + 0.01).map((t) => t.text);
    expect(out).toEqual([]);
  });

  it("a frase quebrada sai inteira", async () => {
    const data = full();
    const all = (await drawn(data)).map((t) => t.text).join(" ").replace(/\s+/g, " ");
    const { consumptionNote, stageMissingText } = await import("./tech-pack");
    expect(all).toContain(consumptionNote(data.consumption));
    expect(all).toContain(stageMissingText(data.stageMissing ?? [])!);
  });
});
