import {
  buildRealistic,
  createMannequin,
  createSimulation,
  decodeMakeHuman,
  FABRICS,
  floorCollider,
  meshPiece,
  onFootTriangles,
  pieceHalf,
  placeGarment,
  realisticModel,
  summarizeMaps,
  vertexClearance,
  type Body,
} from "@alinhavo/cloth";
import { MAKEHUMAN_DATA } from "@alinhavo/cloth/makehuman-data";
import { applyShrinkage, garmentAtSize, moveSegment, type PatternDocument } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { exampleDocument } from "../examples";
import { demoMeasurements } from "./demo-measurements";
import { FINISH_ITERATIONS, FINISH_MESH_SPACING, FINISH_SOLVER, FINISH_TIME, PROVA_ITERATIONS, PROVA_MESH_SPACING, PROVA_SEWING_TIME } from "./protocol";

/**
 * A mesma calça nos dois corpos (Fase 13.12). No relatório de 18/12/2026, um
 * jeans marcava 122% do limite no manequim e 325% no corpo realista: o pé do
 * realista era um cone só, gordo até o tornozelo, e a barra ficava presa nele.
 *
 * Limite: a pressão alta de um corpo não passa de 1,7 vez a do outro, e a
 * área perto do limite não se afasta mais de 7 pontos. Eram 1,4 e 5; em
 * 29/12/2026, com o jeans de 1,1 mm, a razão foi de 1,24 a 1,54 e a área, de
 * 2,5 a 5,8 pontos entre 12 comprimentos de flexão (35 a 60 mm), sem seguir a
 * rigidez: os limites antigos caíam dentro da oscilação da medida. O defeito do
 * pé dava 1,95 nesta calça (132% e 257%) e 2,7 na do relatório: quem o pega é a
 * razão (a área dele não foi medida). Os corpos são diferentes de verdade (a
 * coxa do realista tem 4 cm a mais com a mesma tabela, e a cintura fica 3 cm
 * mais baixa), então igual não seria o certo.
 */
const MAX_RATIO = 1.7;
const MAX_AREA = 0.07;

const base = exampleDocument("calca");
const asset = decodeMakeHuman(MAKEHUMAN_DATA);

/** A calça do relatório: encolhimento de 3%/1% e 1 cm a menos nas laterais e entrepernas. */
function reportTrousers(): PatternDocument {
  let doc = applyShrinkage(base, { warpPct: 3, weftPct: 1 }, "2026-12-18T12:00:00.000Z").doc;
  for (const p of doc.pieces) for (const segment of [2, 4]) doc = moveSegment(doc, p.id, segment, -10);
  return doc;
}

const table = demoMeasurements(base).M!;
const BODIES: Record<string, () => Body> = {
  manequim: () => createMannequin(table, "em-pe"),
  feminino: () => buildRealistic(realisticModel(asset, table, {}, "feminino"), "em-pe").body,
  masculino: () => buildRealistic(realisticModel(asset, table, {}, "masculino"), "em-pe").body,
};

/** Veste como o Worker da Prova e devolve o resumo do mapa, em relação ao limite do tecido. */
function pressure(doc: PatternDocument, body: Body, fine = false) {
  const fabric = FABRICS.jeans;
  const g = garmentAtSize(doc, "M");
  const meshes = g.pieces.map((p) => meshPiece(p, { spacing: fine ? FINISH_MESH_SPACING : PROVA_MESH_SPACING, mirror: g.foldLine[p.id] }));
  const initial = placeGarment(
    meshes.map((mesh, i) => ({ mesh, placement: g.pieces[i]!.placement!, half: pieceHalf(g.pieces[i]!) })),
    body.landmarks,
    body.collider,
  );
  const sim = createSimulation(
    meshes.map((mesh, i) => ({ mesh, initial: initial[i] })),
    {
      fabric,
      seams: g.seams,
      colliders: [body.collider, floorCollider(0)],
      iterations: fine ? FINISH_ITERATIONS : PROVA_ITERATIONS,
      ...(fine ? { solver: FINISH_SOLVER } : {}),
      sewingTime: PROVA_SEWING_TIME,
    },
  );
  const seconds = fine ? FINISH_TIME : 3;
  for (let f = 0; f < seconds * 60; f++) sim.step();
  const restArea = Float64Array.from(meshes.flatMap((m) => Array.from(m.restArea)));
  const onFoot = onFootTriangles(sim.positions, sim.triangles, restArea, restArea.length, body.landmarks.legs);
  const s = summarizeMaps(sim.triangleStretch(), restArea, vertexClearance(sim.positions, [body.collider], fabric.thickness), fabric.maxStretch, undefined, onFoot);
  return { high: s.highStretch / fabric.maxStretch, area: s.areaNearLimit };
}

function expectSameVerdict(doc: PatternDocument, fine = false) {
  const reads = Object.entries(BODIES).map(([name, make]) => ({ name, ...pressure(doc, make(), fine) }));
  const label = reads.map((r) => `${r.name} ${Math.round(r.high * 100)}% (área ${(r.area * 100).toFixed(1)}%)`).join(", ");
  const highs = reads.map((r) => r.high);
  const areas = reads.map((r) => r.area);
  expect(Math.max(...highs) / Math.min(...highs), label).toBeLessThan(MAX_RATIO);
  expect(Math.max(...areas) - Math.min(...areas), label).toBeLessThan(MAX_AREA);
}

describe("pressão da mesma calça nos corpos da Prova (13.12)", () => {
  it("o jeans do relatório", () => expectSameVerdict(reportTrousers()), 240_000);
  // Pesados para o CI: só a pedido (ACABAMENTO=1; a malha fina leva vários minutos).
  it.runIf(process.env.ACABAMENTO)("a calça de exemplo", () => expectSameVerdict(base), 240_000);
  it.runIf(process.env.ACABAMENTO)("o jeans do relatório, no Acabamento", () => expectSameVerdict(reportTrousers(), true), 1_800_000);
});
