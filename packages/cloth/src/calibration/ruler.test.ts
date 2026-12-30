import { describe, expect, it } from "vitest";
import { FABRIC_TUNING_RANGE, FABRICS, tuneFabric } from "../fabrics";
import { cantileverDrop } from "./bench";
import { fitRuler, RULER_OVERHANG_RANGE, rulerProblem } from "./ruler";

/**
 * Queda ÷ pedaço para fora de uma tira pesada de verdade, por comprimento de
 * flexão ÷ pedaço para fora: a solução da elástica (c³θ″ = −(L − s)·cos θ, com
 * a tira presa na mesa e a ponta livre), calculada fora da simulação. É a
 * conferência independente: simular e ajustar com a mesma régua passaria
 * mesmo com a régua errada.
 */
const ELASTICA: Record<string, number> = { "0.25": 0.92, "0.3": 0.889, "0.35": 0.848, "0.4": 0.793, "0.5": 0.641, "0.6": 0.471, "0.8": 0.233 };

const fitted = (r: ReturnType<typeof fitRuler>) => {
  if ("problem" in r) throw new Error(`recusou: ${r.problem.reason}`);
  return r.fit;
};

describe("teste da régua: a medida de verdade volta como o tecido de verdade", () => {
  // A queda de verdade fica entre a simulada com o tecido 15% mais armado e a
  // com ele 15% mais mole: é o mesmo que o ajuste errar menos de 15%, com 2
  // simulações por ponto em vez de 11.
  for (const overhangMm of [40, 60, 80, 150]) {
    it(`${overhangMm} mm para fora`, () => {
      const drop = (bendingLength: number) => cantileverDrop({ ...FABRICS.viscose, bendingLength }, overhangMm).dropMm;
      for (const [ratio, d] of Object.entries(ELASTICA)) {
        const real = Number(ratio) * overhangMm;
        if (real > FABRIC_TUNING_RANGE.bendingLengthMm[1] || real < 10) continue;
        expect(drop(real * 0.85), `${real} mm`).toBeGreaterThan(d * overhangMm);
        expect(drop(real * 1.15), `${real} mm`).toBeLessThan(d * overhangMm);
      }
    });
  }

  it("um tecido igual ao preset devolve um valor perto do preset (jeans e malha)", () => {
    // 40 mm com 150 para fora cai 136,6 mm; 14 mm com 40 para fora, 33,9 (elástica).
    const jeans = fitted(fitRuler(FABRICS.jeans, { overhangMm: 150, warpDropMm: 136.6, weftDropMm: 136.6 }));
    expect(Math.abs(jeans.bendingLengthMm / FABRICS.jeans.bendingLength - 1)).toBeLessThan(0.15);
    // A ponta do jeans cai a 0,91 do pedaço para fora: vale, com menos precisão.
    expect(jeans).toMatchObject({ uneven: false, anisotropy: 1, coarse: true });
    const malha = fitted(fitRuler(FABRICS.malha, { overhangMm: 40, warpDropMm: 33.9, weftDropMm: 33.9 }));
    expect(Math.abs(malha.bendingLengthMm / FABRICS.malha.bendingLength - 1)).toBeLessThan(0.15);
    expect(malha.coarse).toBe(false);
  });

  it("a tira simulada cai menos quanto mais armado o tecido, sem voltas (senão a busca erra de lado)", () => {
    for (const overhang of [40, 70, 100]) {
      const drops = [0.25, 0.32, 0.4, 0.5, 0.65, 0.8].map((r) => cantileverDrop({ ...FABRICS.chiffon, bendingLength: r * overhang }, overhang).dropMm);
      for (let i = 1; i < drops.length; i++) expect(drops[i]!, `${overhang} mm: ${drops.map((d) => d.toFixed(1)).join(" ")}`).toBeLessThan(drops[i - 1]!);
    }
  });

  it("gramatura, espessura e elasticidade mudadas depois não invalidam a medida: a tira cai igual", () => {
    const fabrics = [FABRICS.malha, tuneFabric(FABRICS.malha, { weightGsm: 400, thicknessMm: 2, stretchPct: 60 }), FABRICS.jeans];
    const drops = fabrics.map((f) => cantileverDrop({ ...f, bendingLength: 25 }, 60).dropMm);
    expect(Math.max(...drops) - Math.min(...drops)).toBeLessThan(2);
  });
});

describe("teste da régua: fio e trama", () => {
  it("o valor é o da queda média; avisa quando a rigidez difere mais de 2 vezes", () => {
    let steps = 0;
    const fit = fitted(fitRuler(FABRICS.sarja, { overhangMm: 150, warpDropMm: 70, weftDropMm: 120 }, () => steps++));
    expect(fit.uneven).toBe(true);
    expect(fit.anisotropy).toBeGreaterThan(2);
    expect(Math.abs(cantileverDrop({ ...FABRICS.sarja, bendingLength: fit.bendingLengthMm }, 150).dropMm - 95)).toBeLessThan(2);
    expect(steps).toBeGreaterThan(5);
  });

  it("não avisa com diferença pequena", () => {
    expect(fitted(fitRuler(FABRICS.sarja, { overhangMm: 150, warpDropMm: 104, weftDropMm: 100 })).uneven).toBe(false);
  });
});

describe("teste da régua: medidas que não servem", () => {
  const p = (overhangMm: number, warpDropMm: number, weftDropMm = warpDropMm) => rulerProblem({ overhangMm, warpDropMm, weftDropMm });
  it("recusa o impossível e o que a régua não distingue, dizendo qual tira", () => {
    expect(p(RULER_OVERHANG_RANGE[0] - 1, 20)).toEqual({ reason: "fora" });
    expect(p(Number.NaN, 20)).toEqual({ reason: "fora" });
    expect(p(150, 151)).toEqual({ reason: "queda", side: "warp" });
    expect(p(150, 80, 0)).toEqual({ reason: "queda", side: "weft" });
    expect(p(150, 80, Number.NaN)).toEqual({ reason: "queda", side: "weft" });
    expect(p(150, 80, 146)).toEqual({ reason: "reta", side: "weft" });
    expect(p(150, 5)).toEqual({ reason: "firme", side: "warp" });
    expect(p(150, 100, 120)).toBeNull();
    expect(fitRuler(FABRICS.malha, { overhangMm: 60, warpDropMm: 59, weftDropMm: 50 })).toEqual({ problem: { reason: "reta", side: "warp" } });
  });

  it("mais armado do que a Prova simula é recusado, não encostado no limite", () => {
    expect(fitRuler(FABRICS.jeans, { overhangMm: 300, warpDropMm: 60, weftDropMm: 60 })).toEqual({ problem: { reason: "armado" } });
  });

});
