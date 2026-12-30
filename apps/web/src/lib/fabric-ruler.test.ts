import { FABRICS, type RulerProblem } from "@alinhavo/cloth";
import { describe, expect, it } from "vitest";
import { isBendingLength, readRuler, rulerKey, rulerProblemText, rulerResultText, rulerWarnings } from "./fabric-ruler";

describe("teste da régua: campos", () => {
  it("em branco não é medida; em cm com vírgula vira mm", () => {
    expect(readRuler({ overhang: " ", warp: "", weft: "" })).toBeNull();
    expect(readRuler({ overhang: "15", warp: "9,5", weft: "10.25" })).toEqual({ measure: { overhangMm: 150, warpDropMm: 95, weftDropMm: 102.5 } });
  });

  it("pela metade, com letra ou impossível, diz o que fazer", () => {
    const err = (overhang: string, warp: string, weft: string) => {
      const r = readRuler({ overhang, warp, weft });
      return r && "error" in r ? r.error : "";
    };
    expect(err("15", "9", "")).toMatch(/três medidas/);
    expect(err("15", "nove", "9")).toMatch(/em cm/);
    expect(err("2", "1", "1")).toMatch(/de 4 a 30 cm|4 a 30 cm/);
    expect(err("15", "16", "9")).toMatch(/no fio.*não passar/);
    expect(err("15", "9", "0")).toMatch(/na trama.*maior que zero/);
    expect(err("6", "5,9", "5")).toMatch(/no fio pendeu quase reta.*Deixe menos para fora/);
    expect(err("15", "9", "0,5")).toMatch(/na trama quase não caiu/);
  });

  it("todo motivo de recusa tem texto", () => {
    const all: RulerProblem[] = [{ reason: "fora" }, { reason: "queda", side: "warp" }, { reason: "reta", side: "weft" }, { reason: "firme", side: "warp" }, { reason: "armado" }];
    for (const p of all) expect(rulerProblemText(p).length).toBeGreaterThan(20);
  });

  it("a mesma medida escrita de outro jeito continua sendo a mesma", () => {
    const key = (o: string) => {
      const r = readRuler({ overhang: o, warp: "4", weft: "4,0" });
      return r && "measure" in r ? rulerKey(r.measure) : "";
    };
    expect(key("6")).toBe(key("6,0"));
    expect(key("6")).not.toBe(key("6,1"));
  });
});

describe("teste da régua: resultado", () => {
  it("compara com o comportamento de partida, sem fingir precisão que a régua não tem", () => {
    expect(rulerResultText(14, FABRICS.malha)).toMatch(/Cai como Malha/);
    expect(rulerResultText(15.5, FABRICS.malha)).toMatch(/Cai como Malha/);
    expect(rulerResultText(25, FABRICS.malha)).toMatch(/Mais armado que Malha/);
    expect(rulerResultText(8, FABRICS.malha)).toMatch(/Mais fluido que Malha/);
  });

  it("avisa do fio e da trama diferentes e da ponta quase na vertical", () => {
    expect(rulerWarnings({ uneven: false, anisotropy: 1.4, coarse: false }, 60)).toEqual([]);
    expect(rulerWarnings({ uneven: true, anisotropy: 2.46, coarse: false }, 60)).toEqual([expect.stringContaining("2,5 vezes")]);
    expect(rulerWarnings({ uneven: true, anisotropy: 40, coarse: true }, 60)).toEqual([expect.stringContaining("mais de 10 vezes"), expect.stringContaining("deixe menos tira")]);
    // Com 4 cm, o mínimo, não há como deixar menos.
    const [noMinimo] = rulerWarnings({ uneven: false, anisotropy: 1, coarse: true }, 40);
    expect(noMinimo).toContain("que é o mínimo");
    expect(noMinimo).not.toContain("deixe menos");
  });

  it("só aceita o que a Prova usa", () => {
    expect([isBendingLength(5), isBendingLength(80), isBendingLength(4.9), isBendingLength(81), isBendingLength(null), isBendingLength(Number.NaN)]).toEqual([true, true, false, false, false, false]);
  });
});
