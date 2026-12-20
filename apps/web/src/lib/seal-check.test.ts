import type { GarmentChart, PilotMeasurements } from "@alinhavo/export/tech-pack";
import { describe, expect, it } from "vitest";
import { deviationText, readSealOverride, sealCheck, sealDeviations } from "./seal-check";

const chart: GarmentChart = {
  sizes: ["M"],
  rows: [
    { key: "cintura", name: "Cintura", toleranceMm: 10, bySizeMm: { M: 700 } },
    { key: "quadril", name: "Quadril", toleranceMm: 10, bySizeMm: { M: 1000 } },
  ],
  washedBy: null,
  warnings: [],
};
const pilot = (values: PilotMeasurements["values"], over: Partial<PilotMeasurements> = {}): PilotMeasurements => ({ size: "M", washed: false, values, ...over });

describe("conferência da piloto no lacre (13.3)", () => {
  it("quadril +1,6 cm fica fora; no limite da tolerância passa", () => {
    const p = pilot({ cintura: 710, quadril: 1016 });
    const check = sealCheck(chart, p);
    expect(check.out).toEqual([{ key: "quadril", patternMm: 1000, pilotMm: 1016, diffMm: 16, toleranceMm: 10 }]);
    expect(check.notCompared).toEqual([]);
    expect(deviationText(check.out[0]!)).toMatch(/^Quadril \(volta\) \+1,6 cm \(tolerância ± ?1,0/);
    expect(sealDeviations(check, p)).toEqual({
      tamanho: "M",
      lavada: false,
      medidas: [{ chave: "quadril", molde_mm: 1000, piloto_mm: 1016, diferenca_mm: 16, tolerancia_mm: 10 }],
    });
  });

  it("a falta também conta, com o sinal", () => {
    expect(deviationText(sealCheck(chart, pilot({ cintura: 680 })).out[0]!)).toContain("-2 cm");
  });

  it("tudo na tolerância não manda nada para o banco", () => {
    const p = pilot({ cintura: 690 });
    expect(sealDeviations(sealCheck(chart, p), p)).toBeNull();
  });

  it("sem medida só avisa; sem par no molde, diz quais não comparou e não bloqueia", () => {
    expect(sealCheck(chart, null)).toEqual({ measured: false, out: [], notCompared: [] });
    for (const c of [
      sealCheck(chart, pilot({ quadril: 1200 }, { size: "GG" })),
      sealCheck(chart, pilot({ quadril: 1200 }, { washed: true })),
      sealCheck(null, pilot({ quadril: 1200 })),
    ]) {
      expect(c).toEqual({ measured: true, out: [], notCompared: ["Quadril (volta)"] });
    }
  });

  it("lê o registro de volta e ignora o que não serve", () => {
    const p = pilot({ quadril: 1016 });
    const read = readSealOverride({ ...sealDeviations(sealCheck(chart, p), p), revisao: 3 });
    expect(read.revision).toBe(3);
    expect(read.measures).toHaveLength(1);
    expect(read.measures[0]).toContain("Quadril (volta) +1,6 cm");
    expect(readSealOverride(null)).toEqual({ revision: null, measures: [] });
    expect(readSealOverride({ medidas: [{ chave: "x" }, null, 3] })).toEqual({ revision: null, measures: [] });
  });
});
