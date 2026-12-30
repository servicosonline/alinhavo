import { createMannequin, createSimulation, FABRICS, floorCollider, meshPiece, pieceHalf, placeGarment } from "@alinhavo/cloth";
import { garmentAtSize } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { exampleDocument, type ExampleId } from "../examples";
import { demoMeasurements } from "./demo-measurements";
import { garmentFirmEdges } from "./firm-edges";
import { FINISH_ITERATIONS, FINISH_MESH_SPACING, FINISH_SOLVER, FINISH_TIME, FIRM_EDGE_VALUES, FIRM_EDGES, PROVA_SEWING_TIME } from "./protocol";

const edgesOf = (id: ExampleId) => {
  const doc = exampleDocument(id);
  return garmentFirmEdges(doc, garmentAtSize(doc, "M"), FIRM_EDGE_VALUES);
};

describe("bordas firmes da Prova", () => {
  it("ligadas no Acabado", () => expect(FIRM_EDGES).toBe(true));

  it("na calça: a cintura e a barra das quatro partes", () => {
    const edges = edgesOf("calca");
    expect(edges.filter((e) => e.maxStretch !== undefined)).toHaveLength(4);
    const hems = edges.filter((e) => e.bend !== undefined);
    expect(hems).toHaveLength(4);
    expect(hems.every((e) => e.widthMm! > 0 && e.maxStretch === undefined)).toBe(true);
  });

  it("na camiseta: só barras, sem cós e sem decote", () => {
    const edges = edgesOf("camiseta");
    expect(edges).toHaveLength(6);
    expect(edges.every((e) => e.bend === FIRM_EDGE_VALUES.hemBend && e.maxStretch === undefined)).toBe(true);
  });

  // Pesado para o CI: só a pedido (ACABAMENTO=1). Sem as bordas firmes, o alto dela parava a 15 cm do chão.
  it.runIf(process.env.ACABAMENTO)(
    "a calça completa de jeans com elastano fica na cintura do manequim",
    () => {
      const doc = exampleDocument("calca-completa");
      const body = createMannequin(demoMeasurements(doc).M!, "em-pe");
      const g = garmentAtSize(doc, "M");
      const pieces = g.pieces.filter((p) => p.placement);
      const ids = new Set(pieces.map((p) => p.id));
      const meshes = pieces.map((p) => meshPiece(p, { spacing: FINISH_MESH_SPACING, mirror: g.foldLine[p.id] }));
      const initial = placeGarment(
        meshes.map((mesh, i) => ({ mesh, placement: pieces[i]!.placement!, half: pieceHalf(pieces[i]!) })),
        body.landmarks,
        body.collider,
      );
      const sim = createSimulation(
        meshes.map((mesh, i) => ({ mesh, initial: initial[i] })),
        {
          fabric: FABRICS.jeansElastano,
          seams: g.seams.filter((s) => ids.has(s.a.piece) && ids.has(s.b.piece)),
          firmEdges: garmentFirmEdges(doc, g, FIRM_EDGE_VALUES).filter((e) => ids.has(e.piece)),
          colliders: [body.collider, floorCollider(0)],
          iterations: FINISH_ITERATIONS,
          solver: FINISH_SOLVER,
          sewingTime: PROVA_SEWING_TIME,
        },
      );
      for (let f = 0; f < FINISH_TIME * 60; f++) sim.step();
      let top = -Infinity;
      for (let i = 1; i < sim.positions.length; i += 3) top = Math.max(top, sim.positions[i]!);
      expect(top).toBeGreaterThan(850);
    },
    1_800_000,
  );
});
