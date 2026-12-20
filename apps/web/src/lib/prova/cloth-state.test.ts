import {
  createMannequin,
  createSimulation,
  easeMask,
  easePlanes,
  easeReadings,
  FABRICS,
  floorCollider,
  meshPiece,
  pieceHalf,
  placeGarment,
  restPositions,
} from "@alinhavo/cloth";
import { garmentChartOf } from "@alinhavo/export/tech-pack";
import { addDart, applyShrinkage, garmentAtSize, garmentMeasurements, segmentPolyline, setGrainlineAngle, validatePattern, type PatternDocument, type SeamEdge } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { EXAMPLES, exampleDocument } from "../examples";
import { applyProvaAdjustment, localAdjustmentWorks, offsetInPattern } from "./adjustment";
import { clothStateNote, clothStateWarnings, wornDocument } from "./cloth-state";
import { demoMeasurements } from "./demo-measurements";
import { buildProvaEdges } from "./edges";
import { PROVA_ITERATIONS, PROVA_MESH_SPACING, PROVA_SEWING_TIME } from "./protocol";

const SHRINK = { warpPct: 3, weftPct: 5 };
const enlarged = (doc: PatternDocument, s = SHRINK) => {
  const r = applyShrinkage(doc, s, "2026-12-19T12:00:00.000Z");
  if (r.error) throw new Error(r.error);
  return r.doc;
};

/** Maior distância de um ponto da borda `a` até a borda `b` (polilinhas), em mm. */
function apart(a: PatternDocument, b: PatternDocument, piece: string): number {
  const line = (d: PatternDocument) => {
    const p = d.pieces.find((x) => x.id === piece)!;
    return p.outline.flatMap((_, i) => segmentPolyline(p, i));
  };
  const other = line(b);
  let worst = 0;
  for (const q of line(a)) {
    let best = Infinity;
    for (let i = 1; i < other.length; i++) {
      const [u, v] = [other[i - 1]!, other[i]!];
      const l2 = (v.x - u.x) ** 2 + (v.y - u.y) ** 2;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((q.x - u.x) * (v.x - u.x) + (q.y - u.y) * (v.y - u.y)) / l2)) : 0;
      best = Math.min(best, Math.hypot(q.x - u.x - (v.x - u.x) * t, q.y - u.y - (v.y - u.y) * t));
    }
    worst = Math.max(worst, best);
  }
  return worst;
}

/** As duas peças na mesma posição (a escala gira em volta da média dos pontos, que o ajuste muda). */
function aligned(doc: PatternDocument, like: PatternDocument, piece: string, fixed: string): PatternDocument {
  const at = (d: PatternDocument) => d.pieces.find((p) => p.id === piece)!.points[fixed]!;
  const dx = at(like).x - at(doc).x;
  const dy = at(like).y - at(doc).y;
  const mv = (q: { x: number; y: number }) => ({ x: q.x + dx, y: q.y + dy });
  return {
    ...doc,
    pieces: doc.pieces.map((p) =>
      p.id !== piece
        ? p
        : {
            ...p,
            points: Object.fromEntries(Object.entries(p.points).map(([k, q]) => [k, mv(q)])),
            outline: p.outline.map((s) => (s.kind === "cubic" ? { ...s, c1: mv(s.c1), c2: mv(s.c2) } : s)),
          },
    ),
  };
}

describe("o que a Prova veste (13.7)", () => {
  it("sem encolhimento, ou antes de lavar, é o próprio molde", () => {
    const doc = exampleDocument("calca");
    expect(wornDocument(doc, "lavada")).toBe(doc);
    const big = enlarged(doc);
    expect(wornDocument(big, "costurada")).toBe(big);
  });

  it("lavada, mede o mesmo que a coluna 'depois da lavanderia' da peça pronta, em todo exemplo e tamanho", () => {
    for (const { id } of EXAMPLES) {
      let doc = exampleDocument(id);
      // Com pence: ela encolhe junto com o tecido, na Prova e na tabela.
      doc = addDart(doc, doc.pieces[0]!.id, { segment: 0, t: 0.5, width: 20, depth: 90 }).doc;
      const big = enlarged(doc);
      const worn = wornDocument(big, "lavada");
      expect(validatePattern(worn), id).toEqual([]);
      const chart = garmentChartOf(big.sizes.map((size) => ({ size, doc: big })), { shrinkageWarpPct: SHRINK.warpPct, shrinkageWeftPct: SHRINK.weftPct });
      for (const size of big.sizes) {
        const mine = garmentMeasurements(worn, size).values;
        for (const row of chart?.rows ?? []) expect(mine[row.key], `${id} ${size} ${row.key}`).toBe(row.washedBySizeMm![size]);
      }
    }
  });

  it("diz o estado e avisa quando o tecido do produto não bate com o molde", () => {
    const doc = exampleDocument("calca");
    const big = enlarged(doc);
    const jeans = { id: "t1", name: "Denim", warpPct: 3, weftPct: 5 };
    expect(clothStateNote(doc, "lavada")).toBe("");
    expect(clothStateNote(big, "lavada")).toContain("já lavada");
    expect(clothStateNote(big, "costurada")).toContain("como sai da costura");
    expect(clothStateWarnings(big, jeans)).toEqual([]);
    expect(clothStateWarnings(big, undefined)).toEqual([]);
    expect(clothStateWarnings(big, { ...jeans, warpPct: 8 })).toHaveLength(1);
    expect(clothStateWarnings(doc, jeans)[0]).toContain("não tem o encolhimento aplicado");
    expect(clothStateWarnings(doc, { ...jeans, warpPct: 0, weftPct: 0 })).toEqual([]);
    expect(clothStateWarnings(doc, null)).toEqual([]);
  });
});

describe("ajuste na peça lavada, gravado no molde ampliado (13.7)", () => {
  const base = exampleDocument("calca");
  const edgesOf = (doc: PatternDocument): SeamEdge[] => doc.pieces.flatMap((p) => p.outline.map((_, segment) => ({ piece: p.id, segment })));

  it("ida e volta: mover cada borda na Prova lavada dá a mesma peça lavada que mover nela", () => {
    // Fio reto e fio a 30° (a conta da inclinada), encolhimento pequeno e grande. A diferença entre urdume e
    // trama não passa de 5 pontos: com mais (12/2), o gancho cruza o limite de `moveSegment` em que a ponta deixa
    // de escorregar pela vizinha quase paralela, e a ponta para noutro lugar (a borda anda o mesmo).
    for (const doc of [base, setGrainlineAngle(base, base.pieces[0]!.id, 30)]) {
      for (const s of [SHRINK, { warpPct: 8, weftPct: 3 }]) {
        const big = enlarged(doc, s);
        const washed = wornDocument(big, "lavada");
        let moved = 0;
        for (const edge of edgesOf(doc)) {
          for (const mm of [10, -10]) {
            const want = applyProvaAdjustment(washed, { edges: [edge], mm });
            const got = applyProvaAdjustment(big, { edges: [edge], mm, washed: big.shrinkage });
            expect(got.applied.length).toBe(want.applied.length);
            if (got.applied.length === 0) continue;
            moved++;
            // O registro fica, e as outras partes saem idênticas (nem arredondamento).
            expect(got.doc.shrinkage).toBe(big.shrinkage);
            for (const p of got.doc.pieces) if (p.id !== edge.piece) expect(p).toBe(big.pieces.find((x) => x.id === p.id));
            const piece = big.pieces.find((p) => p.id === edge.piece)!;
            const after = got.doc.pieces.find((p) => p.id === edge.piece)!;
            const fixed = Object.keys(piece.points).find((k) => piece.points[k]!.x === after.points[k]!.x && piece.points[k]!.y === after.points[k]!.y)!;
            const back = aligned(wornDocument(got.doc, "lavada"), want.doc, edge.piece, fixed);
            const label = `${edge.piece}#${edge.segment} ${mm} ${s.warpPct}/${s.weftPct}`;
            expect(apart(back, want.doc, edge.piece), label).toBeLessThan(0.6);
          }
        }
        expect(moved).toBeGreaterThan(8);
      }
    }
  });

  it("a borda no fio anda pela trama, e a atravessada pelo urdume; a descrição diz de qual peça é o valor", () => {
    const skirt = enlarged(exampleDocument("saia"));
    const barra = { piece: "frente", segment: 2 };
    expect(offsetInPattern(skirt, barra, 10)).toBe(10);
    expect(offsetInPattern(skirt, barra, 10, skirt.shrinkage)).toBeCloseTo(10 / 0.97, 1);
    const r = applyProvaAdjustment(skirt, { edges: [barra], mm: 10, washed: skirt.shrinkage });
    expect(r.message).toMatch(/^Prova: \+1 cm em .+ \(medida da peça lavada\)$/);
  });

  it("só um trecho: a costura continua fechando e o trecho anda o valor pedido na peça lavada", () => {
    const big = enlarged(base);
    const seam = big.seams.find((s) => s.a.piece !== s.b.piece && localAdjustmentWorks(big, [s.a, s.b], new Map([[`${s.a.piece}#${s.a.segment}`, 0.5], [`${s.b.piece}#${s.b.segment}`, 0.5]]), -10, big.shrinkage))!;
    expect(seam).toBeDefined();
    const at = new Map([[`${seam.a.piece}#${seam.a.segment}`, 0.5], [`${seam.b.piece}#${seam.b.segment}`, 0.5]]);
    const got = applyProvaAdjustment(big, { edges: [seam.a, seam.b], mm: -10, at, place: "do joelho", washed: big.shrinkage });
    const want = applyProvaAdjustment(wornDocument(big, "lavada"), { edges: [seam.a, seam.b], mm: -10, at, place: "do joelho" });
    expect(validatePattern(got.doc)).toEqual([]);
    expect(got.doc.seams).toEqual(want.doc.seams);
    expect(got.doc.seams.length).toBe(big.seams.length + 1);
    for (const { piece } of [seam.a, seam.b]) {
      const fixed = big.pieces.find((p) => p.id === piece)!.start;
      const back = aligned(wornDocument(got.doc, "lavada"), want.doc, piece, fixed);
      expect(apart(back, want.doc, piece)).toBeLessThan(0.6);
    }
  });
});

/** A coxa como o Worker da Prova mede: a calça vestida em pé, 3 s. */
function thigh(doc: PatternDocument) {
  const size = doc.baseSize;
  const body = createMannequin(demoMeasurements(exampleDocument("calca"))[size]!, "em-pe");
  const garment = garmentAtSize(doc, size);
  const meshes = garment.pieces.map((p) => meshPiece(p, { spacing: PROVA_MESH_SPACING, mirror: garment.foldLine[p.id] }));
  const initial = placeGarment(
    meshes.map((mesh, i) => ({ mesh, placement: garment.pieces[i]!.placement!, half: pieceHalf(garment.pieces[i]!) })),
    body.landmarks, body.collider,
  );
  const sim = createSimulation(
    meshes.map((mesh, i) => ({ mesh, initial: initial[i] })),
    { fabric: FABRICS.jeans, seams: garment.seams, colliders: [body.collider, floorCollider(0)], iterations: PROVA_ITERATIONS, sewingTime: PROVA_SEWING_TIME },
  );
  for (let f = 0; f < 180; f++) sim.step();
  const edges = { ...buildProvaEdges(meshes, sim.pieceOffset, garment), gancho: [] };
  const mask = easeMask(meshes, garment.pieces.map((p) => p.placement));
  const readings = easeReadings(easePlanes(body), body, sim.positions, sim.triangles, sim.triangles.length / 3, restPositions(meshes), mask, edges);
  return readings.find((r) => r.region === "coxa")!;
}

describe("a folga da Prova e a tabela da peça pronta (13.7)", () => {
  it("coxa: a peça lavada tem na Prova a medida da tabela 'depois de lavar', e a folga do molde antes de ampliar", () => {
    const original = exampleDocument("calca");
    const big = enlarged(original);
    const size = big.baseSize;
    const row = garmentChartOf([{ size, doc: big }], { shrinkageWarpPct: SHRINK.warpPct, shrinkageWeftPct: SHRINK.weftPct })!.rows.find((r) => r.key === "coxa")!;
    const sewnChart = row.bySizeMm[size]!;
    const washedChart = row.washedBySizeMm![size]!;
    const sewn = thigh(big);
    const washed = thigh(wornDocument(big, "lavada"));
    // A Prova corta 5 cm abaixo do gancho do corpo, e a tabela 2,5 cm abaixo do da peça: até 1,5 cm de diferença na volta.
    expect(Math.abs(washed.garment - washedChart)).toBeLessThan(15);
    expect(Math.abs(sewn.garment - washedChart)).toBeGreaterThan(40);
    // A proporção que a lavagem tira é a mesma nas duas.
    expect(washed.garment / sewn.garment).toBeCloseTo(washedChart / sewnChart, 1.5);
    expect(Math.abs(washed.ease - thigh(original).ease)).toBeLessThan(3);
  }, 240_000);
});
