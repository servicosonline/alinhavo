import { exportDxfAama } from "@alinhavo/export/dxf";
import { importDxfAama } from "@alinhavo/export/dxf-import";
import { describe, expect, it } from "vitest";
import { exampleDocument } from "./examples";
import { checkDxfFile, defaultPatternName, formatAreaM2, importedPieces, scaleWarnings, type ImportedPieceRow } from "./import-dxf";

describe("importar DXF", () => {
  it("confere o arquivo antes de ler", () => {
    expect(checkDxfFile({ name: "calca.DXF", size: 1000 })).toBeNull();
    expect(checkDxfFile({ name: "calca.pdf", size: 1000 })).toMatch(/\.dxf/);
    expect(checkDxfFile({ name: "calca.dxf", size: 0 })).toMatch(/vazio/);
    expect(checkDxfFile({ name: "calca.dxf", size: 21 * 1024 * 1024 })).toMatch(/20 MB/);
  });

  it("sugere o nome do modelo ou o do arquivo", () => {
    expect(defaultPatternName("Calça 5 bolsos", "x.dxf")).toBe("Calça 5 bolsos");
    expect(defaultPatternName(null, "calca_jeans_ref_123.dxf")).toBe("calca jeans ref 123");
    expect(defaultPatternName("  ", ".dxf")).toBe("Molde importado");
  });

  it("o DXF que o próprio app exporta volta com as peças, a grade e a gradação", () => {
    const doc = exampleDocument("calca");
    const r = importDxfAama(exportDxfAama(doc, { styleName: "Calça" }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const rows = importedPieces(r.doc);
    expect(rows).toHaveLength(doc.pieces.length);
    expect(r.doc.sizes).toEqual(doc.sizes);
    expect(rows.every((row) => row.graded > 0)).toBe(true);
    expect(rows.every((row) => row.areaMm2 > 100 * 100)).toBe(true);
    // O DXF é ASCII: o acento sai na exportação.
    expect(defaultPatternName(r.styleName, "a.dxf")).toBe("Calca");
  });

  it("avisa de escala estranha e de peça sem fio", () => {
    const row = (areaMm2: number, grain = true): ImportedPieceRow => ({ id: "a", name: "A", areaMm2, graded: 0, notches: 0, grain });
    expect(scaleWarnings([row(50 * 50)])[0]).toMatch(/polegadas/);
    expect(scaleWarnings([row(3000 * 3000)])[0]).toMatch(/2 × 2 m/);
    expect(scaleWarnings([row(300 * 600, false)])).toEqual(["Nenhuma peça trouxe o fio (camada 7): o encaixe usa o eixo vertical do molde."]);
    expect(scaleWarnings([row(300 * 600)])).toEqual([]);
    expect(formatAreaM2(420_000)).toBe("0,42 m²");
  });
});
