import { garmentMeasurements } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { exampleBlouse, exampleDress, exampleFullPants, exampleLongSleeveBlouse, exampleOutfit, examplePants, exampleShorts, exampleTee } from "./examples";

describe("medidas da peça pronta nos exemplos (12.11)", () => {
  it("a calça sai inteira e sem aviso, crescendo com a grade", () => {
    const doc = examplePants();
    const bySize = doc.sizes.map((s) => garmentMeasurements(doc, s));
    for (const r of bySize) {
      expect(r.warnings).toEqual([]);
      expect(Object.keys(r.values).sort()).toEqual(
        ["boca", "cintura", "coxa", "entrepernas", "gancho_costas", "gancho_frente", "joelho", "lateral", "quadril"].sort(),
      );
      expect(r.values.quadril!).toBeGreaterThan(r.values.cintura!);
      expect(r.values.coxa!).toBeGreaterThan(r.values.joelho!);
      expect(r.values.gancho_costas!).toBeGreaterThan(r.values.gancho_frente!);
    }
    expect(bySize[2]!.values.quadril!).toBeGreaterThan(bySize[0]!.values.quadril!);
    // 190 + 205 mm de cintura por lado (as costas sobem 15 mm no centro).
    expect(bySize[1]!.values.cintura).toBeCloseTo(2 * (190 + Math.hypot(205, 15)), 0);
  });

  it("a calça completa (13.14) tem as mesmas medidas da calça inteira, sem aviso", () => {
    const whole = examplePants();
    const doc = exampleFullPants();
    for (const size of doc.sizes) {
      const a = garmentMeasurements(whole, size).values;
      const r = garmentMeasurements(doc, size);
      expect(r.warnings).toEqual([]);
      expect(Object.keys(r.values).sort()).toEqual(Object.keys(a).sort());
      for (const k of Object.keys(a) as (keyof typeof a)[]) expect(Math.abs(r.values[k]! - a[k]!), `${k} ${size}`).toBeLessThan(0.6);
    }
  });

  it("o short fica sem o joelho", () => {
    const r = garmentMeasurements(exampleShorts());
    expect(r.values.joelho).toBeUndefined();
    expect(r.values.coxa).toBeGreaterThan(0);
  });

  it("conjunto calça + top: cada roupa por si; a lateral, que é das duas, fica de fora com aviso", () => {
    const outfit = exampleOutfit();
    const pants = garmentMeasurements(examplePants()).values;
    const r = garmentMeasurements(outfit);
    for (const k of ["cintura", "quadril", "gancho_frente", "gancho_costas", "coxa", "joelho", "boca", "entrepernas"] as const) {
      expect(r.values[k], k).toBe(pants[k]);
    }
    expect(r.values.lateral).toBeUndefined();
    expect(r.values.barra).toBeGreaterThan(0);
    expect(r.warnings.join()).toContain("mais de uma roupa");
    expect(r.warnings.join()).toContain("Lateral");
    expect(r.warnings.join()).not.toContain("pala");
  });

  it("blusa, vestido e camiseta: ombro, cava, decote, lateral e barra; a manga, a boca", () => {
    for (const doc of [exampleBlouse(), exampleDress(), exampleTee(), exampleLongSleeveBlouse()]) {
      const { values } = garmentMeasurements(doc);
      for (const k of ["ombro", "cava", "decote", "lateral", "barra"] as const) expect(values[k], k).toBeGreaterThan(0);
      expect(values.boca_manga !== undefined).toBe(doc.pieces.some((p) => p.placement?.arm));
    }
  });
});
