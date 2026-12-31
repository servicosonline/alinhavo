import { garmentAtSize, type PatternDocument } from "@alinhavo/geometry";
import { createMannequin } from "./body/mannequin";
import { MAKEHUMAN_DATA } from "./body/makehuman-data";
import { decodeMakeHuman } from "./body/makehuman";
import { clipBodyOptionsWith, motionClip, motionPose, posedWith, type MotionId } from "./body/motion";
import { buildRealistic, realisticBuilder, realisticModel } from "./body/realistic";
import type { Body } from "./body/types";
import { floorCollider } from "./collider";
import { easeMask, easePlanes, easeReadings, restPositions } from "./ease";
import type { Fabric } from "./fabrics";
import { onFootTriangles, summarizeMaps, vertexClearance } from "./maps";
import { meshPiece } from "./mesh";
import { createMotionRun } from "./motion-run";
import { pieceHalf, placeGarment } from "./place";
import { createSimulation } from "./simulation";
import { testEaseEdges } from "./test-garments";

/**
 * Só para os testes: veste uma roupa de teste no corpo realista, assenta 3 s
 * em pé (como a Prova) e roda o movimento até `until` s, medindo o pior de
 * cada quadro como em `motion-run.test.ts`: quanto o tecido entra no corpo, a
 * fração de vértices mais de 3 mm dentro, o maior vão de costura e quanto o
 * alto da roupa desce em relação ao quadril.
 */
export const REALISTIC_BODY = { busto: 880, cintura: 720, quadril: 900, altura: 1650 };

const asset = decodeMakeHuman(MAKEHUMAN_DATA);
type Table = Record<string, number>;
const modelOf = (table: Table) => realisticModel(asset, table); // guardado pelo próprio realisticModel

type Worst = { inside: number; insideShare: number; gap: number; drop: number; frames: number; seatedFrames: number };

function depth(body: Body, positions: ArrayLike<number>, count: number) {
  let inside = 0;
  let deep = 0;
  let top = -Infinity;
  const hip = body.landmarks.legs.left[0]!.y;
  for (let i = 0; i < count; i++) {
    const d = body.collider.query(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!).distance;
    if (d < -3) deep++;
    inside = Math.max(inside, -d);
    top = Math.max(top, positions[i * 3 + 1]! - hip);
  }
  return { inside, share: deep / count, top };
}

export function dressRealistic(doc: PatternDocument, fabric: Fabric, frames = 180, table: Table = REALISTIC_BODY) {
  return dress(buildRealistic(modelOf(table), "em-pe").body, doc, fabric, frames);
}

/** A mesma roupa no manequim com as medidas do corpo realista (para comparar os mapas). */
export function dressMannequin(doc: PatternDocument, fabric: Fabric, frames = 180, table: Table = REALISTIC_BODY) {
  return dress(createMannequin(table, "em-pe"), doc, fabric, frames);
}

/** Resumo do mapa de pressão como a Prova mostra (`summarizeMaps`, limite do tecido). */
export function pressureSummary(dressed: ReturnType<typeof dress>, fabric: Fabric) {
  const { sim, meshes, body } = dressed;
  const restArea = Float64Array.from(meshes.flatMap((m) => Array.from(m.restArea)));
  const onFoot = onFootTriangles(sim.positions, sim.triangles, restArea, restArea.length, body.landmarks.legs);
  return summarizeMaps(sim.triangleStretch(), restArea, vertexClearance(sim.positions, [body.collider], fabric.thickness), fabric.maxStretch, undefined, onFoot);
}

function dress(body: Body, doc: PatternDocument, fabric: Fabric, frames: number) {
  const garment = garmentAtSize(doc, "M");
  const { pieces, seams, foldLine } = garment;
  const meshes = pieces.map((p) => meshPiece(p, { spacing: 30, mirror: foldLine[p.id] }));
  const initial = placeGarment(meshes.map((mesh, i) => ({ mesh, placement: pieces[i]!.placement!, half: pieceHalf(pieces[i]!) })), body.landmarks, body.collider);
  const floor = floorCollider(0);
  const sim = createSimulation(meshes.map((mesh, i) => ({ mesh, initial: initial[i] })), { fabric, seams, colliders: [body.collider, floor], iterations: 2, sewingTime: 2 });
  for (let f = 0; f < frames; f++) sim.step();
  const standing = depth(body, sim.positions, sim.vertexCount);
  return { sim, floor, body, meshes, doc, garment, standing: { inside: standing.inside, insideShare: standing.share, gap: sim.seamGap() } };
}

/** As folgas da roupa vestida, como a Prova lê (em pé). */
export function easeOf(dressed: ReturnType<typeof dress>) {
  const { sim, meshes, body, doc, garment } = dressed;
  const edges = testEaseEdges(doc, garment, meshes, sim.pieceOffset);
  const mask = easeMask(meshes, garment.pieces.map((p) => p.placement));
  const readings = easeReadings(easePlanes(body), body, sim.positions, sim.triangles, sim.triangles.length / 3, restPositions(meshes), mask, edges);
  return { readings, list: edges.list };
}

export function movingRealistic(doc: PatternDocument, fabric: Fabric, id: MotionId, until = Infinity, table: Table = REALISTIC_BODY) {
  const builder = realisticBuilder(modelOf(table));
  const { sim, floor } = dressRealistic(doc, fabric, 180, table);
  const clip = motionClip(id);
  const run = createMotionRun(sim, { clip, table, builder, fixed: [floor] });
  const options = clipBodyOptionsWith(clip, builder);
  const worst: Worst = { inside: 0, insideShare: 0, gap: 0, drop: 0, frames: 0, seatedFrames: 0 };
  let top0: number | null = null;
  // Com a coluna dobrada, a gola baixa junto com o ombro sem a roupa sair do lugar: aí o que conta é quanto o alto da
  // roupa (os pontos a até 20 mm dele no começo) desce no corpo reto. Sem dobra, a conta é a de sempre, na altura.
  let edge: { at: number[]; y: number } | null = null;
  for (let fr = run.next(); fr && fr.t <= until; fr = run.next()) {
    const b = posedWith(builder, motionPose(clip, fr.t), { ...options, mesh: false }).body;
    const m = depth(b, fr.positions, sim.vertexCount);
    top0 ??= m.top;
    const restY = (i: number) => b.trunk!.toRest({ x: fr.positions[i * 3]!, y: fr.positions[i * 3 + 1]!, z: fr.positions[i * 3 + 2]! }).y;
    if (!edge) {
      const at = Array.from({ length: sim.vertexCount }, (_, i) => i).filter((i) => fr.positions[i * 3 + 1]! - b.landmarks.legs.left[0]!.y > m.top - 20);
      edge = { at, y: Math.max(...at.map(restY)) };
    }
    worst.drop = Math.max(worst.drop, b.trunk!.bent ? edge.y - Math.max(...edge.at.map(restY)) : top0 - m.top);
    worst.inside = Math.max(worst.inside, m.inside);
    worst.insideShare = Math.max(worst.insideShare, m.share);
    worst.gap = Math.max(worst.gap, sim.seamGap());
    worst.frames++;
    if (fr.seated) worst.seatedFrames++;
    if (fr.body.positions.length === 0) throw new Error("quadro sem o corpo");
  }
  return { worst, run };
}
