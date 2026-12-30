import { describe, expect, it } from "vitest";
import type { Piece } from "@alinhavo/geometry";
import { FABRICS } from "./fabrics";
import { borderPairs, firmBendFactor, firmStretchLimits, type FirmEdge } from "./firm-edges";
import { meshPiece, type PieceMesh } from "./mesh";
import { createSimulation } from "./simulation";

/** Retângulo de 300 × 200 mm; segmento 0 = o alto. */
const piece: Piece = {
  id: "faixa",
  name: "Faixa",
  start: "p1",
  points: { p1: { x: 0, y: 0 }, p2: { x: 300, y: 0 }, p3: { x: 300, y: 200 }, p4: { x: 0, y: 200 } },
  outline: ["p2", "p3", "p4", "p1"].map((to) => ({ kind: "line" as const, to })),
  seamAllowance: 10,
  grading: {},
};

function hang(mesh: PieceMesh, firmEdges?: readonly FirmEdge[]) {
  const sim = createSimulation([{ mesh }], { fabric: FABRICS.jeansElastano, iterations: 4, solver: "xpbd-lambda", firmEdges });
  // Presa pelo canto de cima à esquerda, com o canto direito puxado para fora.
  sim.pin(0);
  const corner = borderPairs(mesh, 0).at(-1)![1];
  sim.pin(corner);
  sim.positions[corner * 3] = sim.positions[corner * 3]! + 30;
  for (let f = 0; f < 30; f++) sim.step();
  return sim;
}

describe("bordas firmes", () => {
  const mesh = meshPiece(piece, { spacing: 15 });

  it("sem bordas firmes, ou só com as de outra parte, simula igual número a número", () => {
    const before = hang(mesh).positions;
    expect(hang(mesh, []).positions).toEqual(before);
    expect(hang(mesh, [{ piece: "outra", segment: 0, maxStretch: 0.01, bend: 8, widthMm: 20 }]).positions).toEqual(before);
  }, 30_000);

  it("os pares cobrem o segmento inteiro, até a quina seguinte", () => {
    const pairs = borderPairs(mesh, 0);
    const length = pairs.reduce((sum, [a, b]) => sum + Math.hypot(mesh.positions[b * 2]! - mesh.positions[a * 2]!, mesh.positions[b * 2 + 1]! - mesh.positions[a * 2 + 1]!), 0);
    expect(length).toBeCloseTo(300, 6);
  });

  it("o cós estica menos ao longo da borda", () => {
    // Presa por um canto, com o peso puxando ao longo da borda.
    const ring = (sim: { positions: Float64Array }) =>
      borderPairs(mesh, 0).reduce((sum, [a, b]) => sum + Math.hypot(...[0, 1, 2].map((c) => sim.positions[b * 3 + c]! - sim.positions[a * 3 + c]!)), 0) / 300;
    const pull = (firm?: readonly FirmEdge[]) => {
      const sim = createSimulation([{ mesh }], { fabric: FABRICS.jeansElastano, iterations: 8, solver: "xpbd-lambda", gravity: { x: 9810, y: 0, z: 0 }, firmEdges: firm });
      sim.pin(0);
      for (let f = 0; f < 60; f++) sim.step();
      return ring(sim);
    };
    const loose = pull();
    const firm = pull([{ piece: "faixa", segment: 0, maxStretch: 0.005 }]);
    expect(loose).toBeGreaterThan(1.015);
    // Uma fileira de arestas em 8 iterações chega perto do limite, não nele (medido: 1,2% contra 1,9% solta).
    expect(firm).toBeLessThan(1.014);
  }, 30_000);

  it("com largura, o cós pega as arestas da faixa inteira e nenhuma fora dela", () => {
    const limits = firmStretchLimits(mesh, [{ piece: "faixa", segment: 0, maxStretch: 0.02, widthMm: 40 }]);
    expect(limits.size).toBeGreaterThan(firmStretchLimits(mesh, [{ piece: "faixa", segment: 0, maxStretch: 0.02 }]).size);
    for (const key of limits.keys()) {
      for (const v of [Math.floor(key / 0x100000), key % 0x100000]) expect(mesh.positions[v * 2 + 1]!).toBeLessThanOrEqual(40 + 1e-6);
    }
  });

  it("a barra endurece pela fração da área na dobra, em qualquer malha", () => {
    const total = (spacing: number) => {
      const m = meshPiece(piece, { spacing });
      const f = firmBendFactor(m, [{ piece: "faixa", segment: 0, bend: 5, widthMm: 20 }])!;
      let sum = 0;
      for (let k = 0; k < m.triangles.length; k += 3) {
        const [a, b, c] = [m.triangles[k]!, m.triangles[k + 1]!, m.triangles[k + 2]!];
        sum += (f(a, b, c, c) - 1) * m.restArea[k / 3]!;
      }
      return sum / 4; // área que ficou firme
    };
    // 300 × 20 mm = 6000 mm² em malha grossa e fina.
    expect(total(15) / 6000).toBeGreaterThan(0.9);
    expect(total(15) / 6000).toBeLessThan(1.1);
    expect(total(30) / 6000).toBeGreaterThan(0.85);
    expect(total(30) / 6000).toBeLessThan(1.15);
    expect(firmBendFactor(mesh, [{ piece: "faixa", segment: 0, bend: 1, widthMm: 20 }])).toBeNull();
  });
});
