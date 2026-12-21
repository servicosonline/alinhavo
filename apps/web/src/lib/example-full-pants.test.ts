import { crotchSegments, cutPieces, edgeNames, garmentAtSize, loosePieces, migratePattern, pieceAtSize, seamLengths, segmentLengths } from "@alinhavo/geometry";
import { buildTechPack } from "@alinhavo/export/tech-pack";
import { describe, expect, it } from "vitest";
import { exampleFullPants } from "./examples";

/** Calça completa (Fase 13.14): o que a ficha, o corte e a montagem esperam dela. */
describe("calça completa", () => {
  const doc = exampleFullPants();
  const part = (id: string, size = "M") => pieceAtSize(doc.pieces.find((p) => p.id === id)!, size);

  it("entra na ficha: todas as partes no corte, o desenho sem nada de fora e a tabela de medidas sem aviso", () => {
    const data = buildTechPack({
      product: { reference: null, name: "Calça completa", status: "prova", collection: null },
      pattern: { name: "Calça completa", version: 1, document: doc },
      fabric: { name: "Sarja", composition: null, widthMm: 1500, weightGsm: 240, priceCents: 2500, shrinkageWarpPct: 2, shrinkageWeftPct: 2 },
      trims: [],
      generatedAt: "2026-12-20T12:00:00.000Z",
    });
    expect(data.pieces.map((p) => p.name)).toEqual(doc.pieces.map((p) => p.name));
    expect(data.sketch!.skipped).toEqual([]);
    expect(data.sketch!.views.map((v) => [v.side, v.pieces.length])).toEqual([["frente", 6], ["costas", 4]]);
    expect(data.garmentChart).toBeDefined();
    expect(JSON.stringify(data.garmentChart)).not.toContain("só são medidos");
  });

  it("nomes das bordas do cós (14.10): o centro é o centro, embaixo a costura da cintura, e o centro continua no gancho", () => {
    const names = edgeNames(doc);
    expect(names["cos-frente"]).toEqual(["centro da frente (costura)", "cintura", "lateral", "costura da cintura, trecho 1 de 2", "costura da cintura, trecho 2 de 2"]);
    expect(names["cos-costas"]).toEqual(["lateral", "cintura", "centro das costas (costura)", "costura da cintura"]);
    expect(names["calca-frente"]![4]).toBe("gancho");
    expect(names["calca-costas"]![0]).toBe("gancho");
    const crotch = crotchSegments(doc);
    expect(crotch["cos-frente"]![0]).toBe(true);
    expect(crotch["cos-costas"]![2]).toBe(true);
    expect(Object.values(crotch).flat().filter(Boolean)).toHaveLength(4);
  });

  it("quantidades e matéria-prima do corte", () => {
    const cut = new Map(cutPieces(doc).map((c) => [c.name, `${c.quantity} ${c.fabricRole}`]));
    expect(Object.fromEntries(cut)).toEqual({
      "Calça frente": "2 principal",
      "Espelho do bolso": "2 principal",
      "Cós frente": "2 principal",
      "Calça costas": "2 principal",
      "Cós costas": "2 principal",
      "Saco do bolso": "2 forro",
      "Vista da braguilha": "1 principal",
      Pertingal: "1 principal",
      "Cós frente (de dentro)": "2 principal",
      "Cós costas (de dentro)": "2 principal",
    });
    expect(loosePieces(doc)).toEqual([]);
  });

  it("em todos os tamanhos as costuras fecham a 0,5 mm e as peças de dentro casam com as de fora", () => {
    for (const size of doc.sizes) {
      for (const [id, l] of seamLengths(doc, size)) expect(Math.abs(l.off), `${id} ${size}`).toBeLessThanOrEqual(0.5);
      const len = (id: string, i: number) => segmentLengths(part(id, size))[i]!;
      // Saco: a lateral na curva do espelho e a boca na boca da frente.
      expect(Math.abs(len("saco-bolso", 1) - len("espelho-bolso", 1)), size).toBeLessThan(0.5);
      expect(Math.abs(len("saco-bolso", 5) - len("calca-frente", 6)), size).toBeLessThan(0.5);
      for (const id of ["cos-frente", "cos-costas"]) segmentLengths(part(id, size)).forEach((l, i) => expect(len(`${id}-dentro`, i)).toBeCloseTo(l, 3));
    }
  });

  it("piques antitorção da calça inteira, com o par nas costas, e o zíper menor que a vista", () => {
    const front = part("calca-frente");
    expect(front.notches!.map((n) => n.label).sort()).toEqual(["barra", "gancho", "joelho", "joelho", "quadril"]);
    expect(front.notches!.every((n) => n.pairOf?.piece === "calca-costas")).toBe(true);
    const zip = front.finishes!.find((f) => f.kind === "ziper")!;
    if (zip.kind !== "ziper") throw new Error("zíper");
    expect((zip.to - zip.from) * segmentLengths(front)[zip.segment]!).toBeCloseTo(160, 0);
  });

  it("a peça interna continua interna no par da Prova e depois de salva e lida do banco", () => {
    for (const size of doc.sizes) expect(garmentAtSize(doc, size).pieces.filter((p) => !p.placement && !p.internal).map((p) => p.id)).toEqual([]);
    const read = migratePattern(JSON.parse(JSON.stringify(doc)))!;
    expect(read.pieces.filter((p) => p.internal).map((p) => p.id)).toEqual(["saco-bolso", "vista", "pertingal", "cos-frente-dentro", "cos-costas-dentro"]);
    expect(loosePieces(read)).toEqual([]);
  });
});
