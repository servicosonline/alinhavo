import { describe, expect, it } from "vitest";
import { pliesByColor, pliesForTargets, sheetLengthMm, spreadKg, spreadMeters, SPREAD_END_ALLOWANCE_MM } from "./spread";

describe("conta das folhas do enfesto", () => {
  it("folha = risco + 3 cm de pontas; metros com 2 casas", () => {
    expect(SPREAD_END_ALLOWANCE_MM).toBe(30);
    expect(sheetLengthMm(2470)).toBe(2500);
    expect(spreadMeters(15, 2470)).toBe(37.5);
    expect(spreadMeters(-1, 2470)).toBe(0);
  });

  it("peso só com largura e gramatura", () => {
    expect(spreadKg(37.5, 1500, 200)).toBe(11.25);
    expect(spreadKg(37.5, null, 200)).toBeNull();
    expect(spreadKg(0, 1500, 200)).toBeNull();
  });

  it("folhas por pedido: o tamanho que mais pede manda", () => {
    expect(pliesForTargets({ P: 1, M: 2, G: 1 }, { P: 10, M: 30, G: 5 })).toEqual({ plies: 15, impossible: [] });
    expect(pliesForTargets({ P: 1, M: 2 }, { P: 3, G: 4 })).toEqual({ plies: 3, impossible: ["G"] });
  });

  it("folhas por cor somam (cada folha é de uma cor) e contam a sobra", () => {
    const r = pliesByColor({ P: 1, M: 2, G: 1 }, [
      { P: 10, M: 20, G: 10 },
      { P: 2, M: 2, G: 0, GG: 3 },
    ]);
    // Cor 1: 10 folhas (sem sobra). Cor 2: 2 folhas (M 4 − 2 = 2 a mais; G 2 a mais); GG não sai.
    expect(r).toEqual({ plies: 12, overcut: { M: 2, G: 2 }, missingSizes: ["GG"] });
  });
});
