import { describe, expect, it } from "vitest";
import { saia } from "./fixture";
import { buildTechPack } from "./tech-pack";
import { exportTechPackXlsx, techPackSheets } from "./tech-pack-xlsx";

describe("exportTechPackXlsx", () => {
  const doc = saia();

  const pack = buildTechPack({
    generatedAt: "2026-11-28T12:00:00Z",
    product: {
      reference: "REF-80",
      name: "Vestido Midi",
      status: "aprovado",
      collection: "Outono 27",
      mixTier: "elaborado",
      targetPriceCents: 29990,
      costCeilingCents: 6500,
    },
    pattern: { name: "Molde Vestido", version: 3, document: doc },
    fabric: {
      name: "Viscose Sarjada",
      composition: "100% viscose",
      widthMm: 1450,
      weightGsm: 180,
      priceCents: 3200,
      pricePerKgCents: null,
      shrinkageWarpPct: 3,
      shrinkageWeftPct: 2,
    },
    trims: [{ name: "Zíper invisível", quantity: 1, unit: "un", unitPriceCents: 450 }],
    operations: { sewingCents: 1800, laundryCents: 400, wastePct: 5 },
    sizeChart: {
      name: "Feminino",
      sizes: ["P", "M"],
      rows: [{ name: "Busto", bySizeMm: { P: 880, M: 920 } }],
    },
    marker: { number: 2, widthMm: 1450, lengthMm: 2200, efficiency: 0.78 },
    technicalDescription: "Costura francesa nas laterais.",
    fittings: [
      {
        number: 1,
        fittedOn: "2026-11-20",
        size: "P",
        result: "aprovada",
        notes: [{ label: "Fio", text: "Alinhado" }],
        note: "Sem ajustes.",
      },
    ],
    seals: [{ revision: 1, action: "lacre", reason: null, createdAt: "2026-11-25T10:00:00Z" }],
  });

  it("gera as abas de Resumo, Consumo e Custos, Aviamentos, Peças, Tabela de Medidas e Provas/Lacre", () => {
    const sheets = techPackSheets(pack, { number: 4 });
    expect(sheets.map((s) => s.name)).toEqual([
      "Resumo e Tecido",
      "Consumo e Custos",
      "Aviamentos",
      "Peças do Molde",
      "Tabela de Medidas",
      "Provas e Lacre",
    ]);
    const resumoFlat = sheets[0]!.rows.map((r) => `${r[0]}: ${r[1]}`).join(" | ");
    expect(resumoFlat).toContain("Categoria no mix: Elaborado");
    expect(resumoFlat).toContain("Preço-alvo de venda (R$): 299.9");
    expect(resumoFlat).toContain("Teto de custo industrial (R$): 65");
    // Datas em dd/mm/aaaa: o instante pelo dia de Brasília, o dia sem hora como está.
    expect(resumoFlat).toContain("Gerada em: 28/11/2026");
    const provas = sheets.find((s) => s.name === "Provas e Lacre")!.rows.map((r) => r[2]);
    expect(provas).toEqual(["Data", "20/11/2026", "25/11/2026"]);

    const medidasSheet = sheets.find((s) => s.name === "Tabela de Medidas")!;
    expect(medidasSheet.rows[0]).toEqual(["Medida (cm)", "Tolerância ± (cm)", "P", "M"]);
    expect(medidasSheet.rows[1]).toEqual(["Busto", 1, 88, 92]);
  });

  it("empacota um arquivo .xlsx (ZIP OOXML) válido com workbook.xml e worksheets", () => {
    const bytes = exportTechPackXlsx(pack, { number: 4 });
    // Assinatura ZIP PK\x03\x04 no início e PK\x05\x06 no fim (EOCD)
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("[Content_Types].xml");
    expect(text).toContain("xl/workbook.xml");
    expect(text).toContain('sheet name="Resumo e Tecido"');
    expect(text).toContain('sheet name="Consumo e Custos"');
    expect(text).toContain("Vestido Midi");
    expect(text).toContain("Costura francesa nas laterais.");
  });
});
