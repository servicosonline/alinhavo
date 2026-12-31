import { inflateSync } from "node:zlib";
import { PDFDocument, PDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { saia } from "./fixture";
import { buildTechPack, VALUES_HIDDEN_NOTE, type TechPackData } from "./tech-pack";
import { exportTechPackPdf } from "./tech-pack-pdf";
import { techPackSheets } from "./tech-pack-xlsx";

// Fase 18.5 (parte 3) · os arquivos da ficha para quem não vê valores em reais.

const pack = (over: Partial<Parameters<typeof buildTechPack>[0]> = {}): TechPackData =>
  buildTechPack({
    generatedAt: "2026-12-30T12:00:00Z",
    product: { reference: "R1", name: "Saia", status: "aprovado", collection: "Verão", mixTier: "elaborado", targetPriceCents: 29991, costCeilingCents: 1511 },
    pattern: { name: "Saia", version: 1, document: saia() },
    fabric: { name: "Sarja", composition: "algodão", widthMm: 1500, weightGsm: 280, priceCents: 3993, pricePerKgCents: 9517, shrinkageWarpPct: 1, shrinkageWeftPct: 1 },
    trims: [{ name: "Zíper", quantity: 1, unit: "un", unitPriceCents: 257 }],
    operations: { sewingCents: 613, laundryCents: 419, wastePct: 5 },
    operationalSequence: [{ order: 1, operation: "Fechar", machine: "Reta 1 agulha", timeMinutes: 10 }],
    minuteCostCents: 83,
    ...over,
  });

/** O texto desenhado no PDF, na ordem em que foi escrito. */
async function pdfText(data: TechPackData, opts: Parameters<typeof exportTechPackPdf>[1]) {
  const doc = await PDFDocument.load(await exportTechPackPdf(data, opts));
  const out: string[] = [];
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    let content: string;
    try {
      content = inflateSync(obj.contents).toString("latin1");
    } catch {
      continue;
    }
    for (const m of content.matchAll(/<([0-9A-Fa-f]+)> Tj/g)) out.push(Buffer.from(m[1]!, "hex").toString("latin1"));
  }
  return out.join("\n").replace(/\u00a0/g, " ");
}

const MONEY = /R\$|pre[çc]o|custo|total de aviamentos|material total/i;

describe("ficha sem os valores", () => {
  it("o PDF não tem dinheiro nem coluna vazia, diz por quê e guarda o resto", async () => {
    const seen = await pdfText(pack(), { number: 1 });
    expect(seen).toMatch(/R\$ 39,93/);
    expect(seen).toContain("Custo industrial total");
    expect(seen).toContain("abaixo do custo-minuto");
    const hidden = await pdfText(pack(), { number: 1, valuesHidden: true });
    expect(hidden).toContain(VALUES_HIDDEN_NOTE);
    expect(hidden.replace(VALUES_HIDDEN_NOTE, "")).not.toMatch(MONEY);
    for (const kept of ["Consumo por tamanho", "Zíper", "Elaborado", "Perda de corte", "5%", "Tempo padrão total: 10 min", "280 g/m²"]) expect(hidden).toContain(kept);
  });

  it("a planilha tira as linhas e colunas de dinheiro e guarda o resto", () => {
    const hidden = techPackSheets(pack(), { number: 1, valuesHidden: true });
    const text = JSON.stringify(hidden);
    expect(text).toContain(VALUES_HIDDEN_NOTE);
    expect(text.replace(VALUES_HIDDEN_NOTE, "")).not.toMatch(MONEY);
    expect(hidden.find((s) => s.name === "Aviamentos")!.rows).toEqual([["Item", "Quantidade", "Unidade"], ["Zíper", 1, "un"]]);
    expect(hidden.find((s) => s.name === "Consumo")!.rows[0]).toEqual(["Tamanho", "Consumo tecido (m)", "Peso tecido (g)"]);
    const summary = hidden[0]!.rows;
    expect(summary).toContainEqual(["Perda operacional de corte (%)", 5]);
    expect(summary).toContainEqual(["Tempo padrão de costura (min)", 10]);
  });

  it("sem perda, aviamento ou tecido, não sobra título vazio", async () => {
    const hidden = await pdfText(pack({ operations: { sewingCents: 613, laundryCents: null, wastePct: null }, product: { reference: null, name: "Saia", status: "ideia", collection: null, targetPriceCents: 100 }, trims: [] }), { valuesHidden: true });
    expect(hidden).not.toMatch(/Perda de corte|Categoria no mix/);
    expect(hidden).toContain("Nenhum aviamento cadastrado.");
  });

  it("sem pedir para ocultar, os arquivos são os de sempre", async () => {
    expect(techPackSheets(pack(), { number: 1, valuesHidden: false })).toEqual(techPackSheets(pack(), { number: 1 }));
    expect(await pdfText(pack(), { valuesHidden: false })).toBe(await pdfText(pack(), {}));
  });
});
