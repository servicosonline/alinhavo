import { describe, expect, it } from "vitest";
import { garmentAtSize, type PatternDocument } from "@alinhavo/geometry";
import { MAKEHUMAN_DATA } from "./body/makehuman-data";
import { decodeMakeHuman } from "./body/makehuman";
import { buildRealistic, realisticModel } from "./body/realistic";
import type { BodyLandmarks } from "./body/types";
import { floorCollider } from "./collider";
import { FABRICS } from "./fabrics";
import { closestOnTriangle, outwardSigns } from "./layers";
import { meshPiece } from "./mesh";
import { armAt, pieceHalf, placeGarment } from "./place";
import { createSimulation } from "./simulation";
import { calca, camiseta } from "./test-garments";

const BODY = { busto: 880, cintura: 720, quadril: 900, altura: 1650 };
const body = buildRealistic(realisticModel(decodeMakeHuman(MAKEHUMAN_DATA), BODY), "em-pe").body;

type Wear = { name: string; doc: PatternDocument; layer?: number };

/** Veste o look no corpo realista como a Prova: malha de 30 mm, 2 iterações, 2 s de costura. */
function vestir(wear: Wear[], seconds: number) {
  const parts = wear.flatMap(({ name, doc, layer }) => {
    const { pieces, seams, foldLine } = garmentAtSize(doc, "M");
    const named = (id: string) => `${name}:${id}`;
    return pieces.map((piece, k) => ({
      piece,
      layer,
      mesh: { ...meshPiece(piece, { spacing: 30, mirror: foldLine[piece.id] }), pieceId: named(piece.id) },
      seams: k === 0 ? seams.map((s) => ({ ...s, id: named(s.id), a: { ...s.a, piece: named(s.a.piece) }, b: { ...s.b, piece: named(s.b.piece) } })) : [],
    }));
  });
  const initial = placeGarment(
    parts.map(({ mesh, piece, layer }) => ({ mesh, placement: piece.placement!, half: pieceHalf(piece), layer })),
    body.landmarks, body.collider,
  );
  const sim = createSimulation(
    parts.map(({ mesh, layer }, i) => ({ mesh, layer, initial: initial[i] })),
    { fabric: FABRICS.moletom, seams: parts.flatMap((p) => p.seams), colliders: [body.collider, floorCollider(0)], iterations: 2, sewingTime: 2 },
  );
  for (let f = 0; f < seconds * 60; f++) sim.step();
  /** Posições de agora dos vértices da manga de um braço. */
  const manga = (name: string, arm: "esquerda" | "direita") => {
    const { mesh } = parts.find((p) => p.mesh.pieceId.startsWith(`${name}:`) && p.piece.placement!.arm === arm)!;
    const off = sim.pieceOffset.get(mesh.pieceId)! * 3;
    return { mesh, x: sim.positions.slice(off, off + (mesh.positions.length / 2) * 3) };
  };
  return { sim, manga };
}

/**
 * Maior ângulo (graus) em volta do eixo do braço sem nenhum ponto da manga, no pior de quatro cortes, do
 * alto do braço até perto do punho. Costurada em volta do braço, a manga cerca o eixo; caída ao lado dele,
 * ela cabe em meia volta (180° ou mais sem tecido), com as costuras fechadas e fora do corpo do mesmo jeito.
 */
function vaoEmVolta(x: ArrayLike<number>, landmarks: BodyLandmarks, arm: "esquerda" | "direita"): number {
  let worst = 0;
  for (const s of [180, 280, 380, 460]) {
    const { p, dir } = armAt(landmarks, arm, s);
    const l = Math.hypot(dir.y, dir.z);
    const e1 = [0, -dir.z / l, dir.y / l] as const;
    const e2 = [dir.y * e1[2] - dir.z * e1[1], dir.z * e1[0] - dir.x * e1[2], dir.x * e1[1] - dir.y * e1[0]] as const;
    const angles: number[] = [];
    for (let i = 0; i < x.length; i += 3) {
      const d = [x[i]! - p.x, x[i + 1]! - p.y, x[i + 2]! - p.z] as const;
      if (Math.abs(d[0] * dir.x + d[1] * dir.y + d[2] * dir.z) > 25) continue;
      angles.push((Math.atan2(d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2], d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2]) * 180) / Math.PI);
    }
    if (angles.length === 0) return 360;
    angles.sort((a, b) => a - b);
    angles.forEach((a, i) => (worst = Math.max(worst, (angles[i + 1] ?? angles[0]! + 360) - a)));
  }
  return worst;
}

/** Vértices da manga de cima mais de 1 mm para dentro da de baixo (só com o ponto mais perto no miolo do triângulo). */
function dentro(cima: { x: ArrayLike<number> }, baixo: { mesh: ReturnType<typeof meshPiece>; x: ArrayLike<number> }): number {
  const signs = outwardSigns(baixo.mesh);
  const { triangles } = baixo.mesh;
  const y = baixo.x;
  const q = new Float64Array(3);
  let count = 0;
  for (let i = 0; i < cima.x.length; i += 3) {
    const p = [cima.x[i]!, cima.x[i + 1]!, cima.x[i + 2]!] as const;
    let best = Infinity;
    let side = 0;
    for (let t = 0; t < signs.length; t++) {
      const [a, b, c] = [triangles[t * 3]!, triangles[t * 3 + 1]!, triangles[t * 3 + 2]!];
      const d2 = closestOnTriangle(...p, y, a, b, c, q);
      if (d2 >= best) continue;
      best = d2;
      const u = [0, 1, 2].map((k) => y[b * 3 + k]! - y[a * 3 + k]!) as [number, number, number];
      const v = [0, 1, 2].map((k) => y[c * 3 + k]! - y[a * 3 + k]!) as [number, number, number];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
      side = (((p[0] - q[0]!) * n[0] + (p[1] - q[1]!) * n[1] + (p[2] - q[2]!) * n[2]) / (Math.hypot(...n) || 1)) * signs[t]!;
    }
    if (side < -1 && Math.sqrt(best) + side < 2) count++;
  }
  return count;
}

const LONGA = { name: "blusa", doc: camiseta({ long: true }) };
const LOOKS: [string, Wear[]][] = [
  ["sozinha, na camada 1", [{ ...LONGA, layer: 1 }]],
  ["por cima da calça", [{ name: "calca", doc: calca() }, { ...LONGA, layer: 1 }]],
  ["por cima da camiseta", [{ name: "camiseta", doc: camiseta() }, { ...LONGA, layer: 1 }]],
  ["por cima de outra manga longa", [{ name: "camiseta", doc: camiseta({ long: true }) }, { ...LONGA, layer: 1 }]],
  ["por cima da calça e de outra manga longa", [{ name: "calca", doc: calca() }, { name: "camiseta", doc: camiseta({ long: true }), layer: 1 }, { ...LONGA, layer: 2 }]],
];
const ARMS = ["esquerda", "direita"] as const;

describe("manga longa de uma roupa de cima, no corpo realista", () => {
  it.each([1, 2])("na camada %i, começa dando bem mais de meia volta no braço", (layer) => {
    const { manga } = vestir([{ ...LONGA, layer }], 0);
    // Com a folga das outras partes da camada 1, eram 191° sem tecido no punho: as bordas se juntavam sem passar por trás do braço.
    for (const arm of ARMS) expect(vaoEmVolta(manga("blusa", arm).x, body.landmarks, arm)).toBeLessThan(120);
  });

  it.each(LOOKS)("%s: a manga fica em volta do braço e as costuras fecham", (nome, wear) => {
    // Antes de 22/12/2026, a manga fechava ao lado do braço: mais de 290° sem tecido em volta dele.
    const { sim, manga } = vestir(wear, 3);
    const vao = ARMS.map((arm) => vaoEmVolta(manga("blusa", arm).x, body.landmarks, arm));
    const share = wear.some((w) => w.name === "camiseta") ? ARMS.map((arm) => dentro(manga("blusa", arm), manga("camiseta", arm)) / (manga("blusa", arm).x.length / 3)) : [0];
    console.info("manga", nome, { vao: vao.map(Math.round), gap: sim.seamGap().toFixed(2), share });
    expect(sim.positions.every(Number.isFinite)).toBe(true);
    expect(sim.seamGap()).toBeLessThan(2);
    expect(Math.max(...vao)).toBeLessThan(120);
    // Sobre manga do mesmo tamanho, alguns pontos do punho apertado ficam por dentro da de baixo.
    expect(Math.max(...share)).toBeLessThan(0.1);
  }, 240_000);
});
