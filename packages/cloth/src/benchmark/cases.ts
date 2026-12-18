/**
 * Casos do benchmark da Prova (Onda 0, `docs/13-medida-do-solver.md`): a
 * calça de teste em sarja e a saia de teste em viscose no manequim padrão,
 * montadas como o Worker da Prova monta, e o disco de caimento da calibração.
 * Fora dos testes do CI: roda por `npm run bench -w @alinhavo/cloth`.
 */
import { garmentAtSize, type PatternDocument } from "@alinhavo/geometry";
import { createMannequin } from "../body/mannequin";
import { discDrape } from "../calibration/bench";
import { floorCollider } from "../collider";
import { FABRICS, type Fabric } from "../fabrics";
import { meshPiece } from "../mesh";
import { pieceHalf, placeGarment } from "../place";
import { createSimulation } from "../simulation";
import type { SolverId } from "../solver";
import { calca, saia } from "../test-garments";

/** O corpo dos testes (busto 88, cintura 72, quadril 90, altura 165 cm). */
const BODY = { busto: 880, cintura: 720, quadril: 900, altura: 1650 };
/** Fase de costura da Prova (`PROVA_SEWING_TIME`). */
const SEWING_TIME = 2;

export type GarmentId = "calca" | "saia";

/**
 * A calça vai de salto de 8 cm: é o caso em que ela desabou na malha de 20 mm
 * com 2 iterações (`docs/10-calibracao-tecidos.md`), sem o chão segurando as pernas.
 */
export const GARMENTS: Record<GarmentId, { name: string; doc: () => PatternDocument; fabric: Fabric; heel: number }> = {
  calca: { name: "calça de sarja (salto 8 cm)", doc: calca, fabric: FABRICS.sarja, heel: 80 },
  saia: { name: "saia evasê de viscose", doc: saiaVestida, fabric: FABRICS.viscose, heel: 0 },
};

/**
 * A saia de teste (`saia()`) é para ir por cima da calça (cintura de 84 cm
 * num corpo de 72): sozinha, cai até o chão em qualquer malha. Aqui ela fica
 * na medida do corpo: cintura 74 cm, quadril 93 cm e barra evasê de 108 cm,
 * para o caimento ter ondas.
 */
export function saiaVestida(): PatternDocument {
  const doc = saia();
  for (const piece of doc.pieces) {
    piece.points.L = { x: 185, y: 0 };
    piece.points.H = { x: 232, y: 190 };
    piece.points.B = { x: 270, y: 600 };
    piece.outline[1] = { kind: "cubic", c1: { x: 207, y: 50 }, c2: { x: 229, y: 120 }, to: "H" };
  }
  return doc;
}

export type GarmentCase = { garment: GarmentId; spacing: number; iterations: number; solver: SolverId; seconds: number };

export type GarmentResult = GarmentCase & {
  vertices: number;
  /** Quadros de 1/60 s simulados (menos que seconds × 60 se estourou o tempo). */
  frames: number;
  msPerFrame: number;
  /** Tempo de parede para simular `seconds` (estimado pelo ms/quadro se parou antes). */
  wallSeconds: number;
  /** Alto da roupa (o cós) menos a altura da cintura do corpo, em mm. */
  topVsWaist: number;
  /** Alto da roupa menos a altura do quadril: negativo = escorregou abaixo do quadril. */
  topVsHip: number;
  /** A roupa ficou presa: o alto acima do quadril e a 100 mm da cintura, no máximo. */
  holds: boolean;
  bottom: number;
  seamGap: number;
  /** Maior deslocamento de um vértice no último meio segundo, em mm (assentou se pequeno). */
  lastHalfSecondMm: number;
  /** Esticamento médio dos triângulos esticados, em % (quanto o resolvedor deixou de convergir sob o peso). */
  meanStretchPct: number;
  /** Esticamento abaixo do qual ficam 98% dos triângulos, em %. */
  p98StretchPct: number;
  finite: boolean;
  stoppedEarly: boolean;
};

/** Monta a roupa como o Worker da Prova e simula `seconds`; para antes se passar de `budgetSeconds` de parede. */
export function runGarment(c: GarmentCase, budgetSeconds = Infinity): GarmentResult {
  const g = GARMENTS[c.garment];
  const body = createMannequin(BODY, "em-pe", {}, { heel: g.heel });
  const { pieces, seams, foldLine } = garmentAtSize(g.doc(), "M");
  const meshes = pieces.map((p) => meshPiece(p, { spacing: c.spacing, mirror: foldLine[p.id] }));
  const initial = placeGarment(
    meshes.map((mesh, i) => ({ mesh, placement: pieces[i]!.placement!, half: pieceHalf(pieces[i]!) })),
    body.landmarks,
  );
  const sim = createSimulation(
    meshes.map((mesh, i) => ({ mesh, initial: initial[i] })),
    {
      fabric: g.fabric,
      seams,
      colliders: [body.collider, floorCollider(0)],
      iterations: c.iterations,
      sewingTime: SEWING_TIME,
      solver: c.solver,
      solverRho: process.env.BENCH_RHO ? Number(process.env.BENCH_RHO) : undefined,
    },
  );
  const total = Math.round(c.seconds * 60);
  let frames = 0;
  let snapshot = Float64Array.from(sim.positions);
  let lastHalfSecondMm = NaN;
  const start = performance.now();
  for (; frames < total; frames++) {
    if (frames === total - 30) snapshot = Float64Array.from(sim.positions);
    sim.step();
    if ((performance.now() - start) / 1000 > budgetSeconds) {
      frames++;
      break;
    }
  }
  const wall = (performance.now() - start) / 1000;
  const p = sim.positions;
  if (frames === total) {
    lastHalfSecondMm = 0;
    for (let i = 0; i < p.length; i += 3) {
      lastHalfSecondMm = Math.max(lastHalfSecondMm, Math.hypot(p[i]! - snapshot[i]!, p[i + 1]! - snapshot[i + 1]!, p[i + 2]! - snapshot[i + 2]!));
    }
  }
  let top = -Infinity;
  let bottom = Infinity;
  for (let i = 1; i < p.length; i += 3) {
    top = Math.max(top, p[i]!);
    bottom = Math.min(bottom, p[i]!);
  }
  const stretch = Array.from(sim.triangleStretch()).sort((a, b) => a - b);
  const positive = stretch.filter((v) => v > 0);
  const L = body.landmarks;
  const msPerFrame = (wall * 1000) / frames;
  return {
    ...c,
    vertices: sim.vertexCount,
    frames,
    msPerFrame,
    wallSeconds: frames === total ? wall : (msPerFrame * total) / 1000,
    topVsWaist: top - L.waist.y,
    topVsHip: top - L.hip.y,
    holds: frames === total && top > L.hip.y && top > L.waist.y - 100,
    bottom,
    seamGap: sim.seamGap(),
    lastHalfSecondMm,
    meanStretchPct: (100 * positive.reduce((a, v) => a + v, 0)) / Math.max(1, positive.length),
    p98StretchPct: 100 * (stretch[Math.floor(stretch.length * 0.98)] ?? 0),
    finite: p.every(Number.isFinite),
    stoppedEarly: frames < total,
  };
}

export type DiscCase = { fabric: "viscose" | "sarja"; spacing: number; iterations: number; solver: SolverId };
export type DiscResult = DiscCase & { cc: number; waves: number; settled: boolean; seconds: number; wallSeconds: number };

/** O disco de caimento da calibração (Cusick caseiro, `docs/10`), na malha e nas iterações dadas. */
export function runDisc(c: DiscCase): DiscResult {
  const start = performance.now();
  const r = discDrape(FABRICS[c.fabric], { spacing: c.spacing, iterations: c.iterations, solver: c.solver });
  return { ...c, cc: r.cc, waves: r.waves, settled: r.settled, seconds: r.seconds, wallSeconds: (performance.now() - start) / 1000 };
}
