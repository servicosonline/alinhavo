import { describe, expect, it } from "vitest";
import type { Piece } from "@alinhavo/geometry";
import { FABRICS } from "./fabrics";
import { meshPiece } from "./mesh";
import { createSimulation } from "./simulation";
import { SOLVER_IDS, type SolverId } from "./solver";

/** Tira de 100 × 600 mm presa pela borda de cima, de pé no plano z = 0. */
function strip(): Piece {
  const line = (to: string) => ({ kind: "line" as const, to });
  return {
    id: "tira",
    name: "Tira",
    points: { A: { x: 0, y: 0 }, B: { x: 100, y: 0 }, C: { x: 100, y: 600 }, D: { x: 0, y: 600 } },
    start: "A",
    outline: [line("B"), line("C"), line("D"), line("A")],
    seamAllowance: 0,
  };
}

/** Pendura a tira `seconds` s e devolve as posições e quanto a ponta de baixo desceu além do comprimento de repouso. */
function hang(solver: SolverId | undefined, seconds: number, iterations = 2, spacing = 15) {
  const mesh = meshPiece(strip(), { spacing });
  const sim = createSimulation([{ mesh }], { fabric: FABRICS.malha, iterations, ...(solver ? { solver } : {}) });
  for (let i = 0; i < sim.vertexCount; i++) if (sim.positions[i * 3 + 1]! > -1) sim.pin(i);
  for (let f = 0; f < seconds * 60; f++) sim.step();
  let bottom = Infinity;
  for (let i = 0; i < sim.vertexCount; i++) bottom = Math.min(bottom, sim.positions[i * 3 + 1]!);
  return { positions: Array.from(sim.positions), sag: -bottom - 600 };
}

describe("resolvedores (solver.ts)", () => {
  it("sem escolher, é o xpbd de referência, número a número", () => {
    expect(hang(undefined, 0.5).positions).toEqual(hang("xpbd", 0.5).positions);
  });

  it("todos seguram a tira pendurada sem explodir, perto da referência", () => {
    // Malha de 25 mm e 1 s: o bastante para comparar, leve para o CI.
    const ref = hang("xpbd", 1, 8, 25);
    for (const id of SOLVER_IDS) {
      const r = hang(id, 1, 8, 25);
      expect(r.positions.every(Number.isFinite)).toBe(true);
      // Convergidos (8 iterações), chegam ao mesmo lugar: a mesma física, outra ordem.
      expect(Math.abs(r.sag - ref.sag)).toBeLessThan(5);
    }
  }, 120_000);

  it("com λ acumulado, o tecido não muda com as iterações; na referência, cada iteração a mais endurece", () => {
    const ref4 = hang("xpbd", 1, 4).sag;
    const ref16 = hang("xpbd", 1, 16).sag;
    const lam8 = hang("xpbd-lambda", 1, 8).sag;
    const lam16 = hang("xpbd-lambda", 1, 16).sag;
    // Referência: a tira cede ~1 ÷ iterações (converge para um tecido que não estica).
    expect(ref4 / ref16).toBeGreaterThan(3);
    // λ acumulado: converge para a mesma resposta (a complacência do tecido).
    expect(Math.abs(lam8 - lam16) / lam16).toBeLessThan(0.03);
    expect(lam16).toBeGreaterThan(ref16 * 3);
  }, 60_000);
});
