import { describe, expect, it } from "vitest";
import { garmentAtSize, validatePattern, type PatternDocument } from "@alinhavo/geometry";
import { createMannequin } from "./body/mannequin";
import { MAKEHUMAN_DATA } from "./body/makehuman-data";
import { decodeMakeHuman } from "./body/makehuman";
import { buildRealistic, realisticModel } from "./body/realistic";
import type { Body } from "./body/types";
import { floorCollider } from "./collider";
import { FABRICS, type Fabric } from "./fabrics";
import { closestOnTriangle, outwardSigns } from "./layers";
import { meshPiece } from "./mesh";
import { pieceHalf, placeGarment } from "./place";
import { seamLinks } from "./seam-links";
import { createSimulation } from "./simulation";
import { calca, camiseta, saia } from "./test-garments";

const BODY = { busto: 880, cintura: 720, quadril: 900, altura: 1650 };

describe("closestOnTriangle", () => {
  const x = new Float64Array([0, 0, 0, 100, 0, 0, 0, 100, 0]);
  const q = new Float64Array(3);

  it("acima do miolo: o pé da perpendicular", () => {
    expect(closestOnTriangle(20, 30, 7, x, 0, 1, 2, q)).toBeCloseTo(49);
    expect([...q]).toEqual([20, 30, 0]);
  });
  it("fora: o vértice ou o ponto da aresta mais perto", () => {
    closestOnTriangle(-10, -10, 0, x, 0, 1, 2, q);
    expect([...q]).toEqual([0, 0, 0]);
    closestOnTriangle(50, -20, 0, x, 0, 1, 2, q);
    expect([...q]).toEqual([50, 0, 0]);
    closestOnTriangle(80, 80, 0, x, 0, 1, 2, q);
    expect(q[0]).toBeCloseTo(50);
    expect(q[1]).toBeCloseTo(50);
  });
  it("bate com a busca por amostras no triângulo", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 200 - 50;
    for (let k = 0; k < 50; k++) {
      const p = [rnd(), rnd(), rnd() / 4];
      const d2 = closestOnTriangle(p[0]!, p[1]!, p[2]!, x, 0, 1, 2, q);
      let best = Infinity;
      for (let u = 0; u <= 100; u += 1) for (let v = 0; u + v <= 100; v += 1) best = Math.min(best, (p[0]! - u) ** 2 + (p[1]! - v) ** 2 + p[2]! ** 2);
      expect(d2).toBeLessThanOrEqual(best + 1e-9);
      expect(d2).toBeGreaterThan(best - 1.5); // a amostra é de 1 mm
    }
  });
});

describe("outwardSigns", () => {
  it("diz para que lado fica o fora, pelo sentido do triângulo no molde", () => {
    // No molde, u para a direita e v para baixo, visto pelo direito do tecido.
    const positions = [0, 0, 10, 0, 0, 10];
    expect([...outwardSigns({ positions, triangles: [0, 1, 2] })]).toEqual([-1]);
    expect([...outwardSigns({ positions, triangles: [0, 2, 1] })]).toEqual([1]);
  });

  it.each(["em-pe", "sentada", "bracos-abertos"] as const)("concorda com a pele onde a roupa está perto dela (%s)", (pose) => {
    // Inclui o par espelhado, a perna e a manga dos dois lados: a convenção tem de valer em toda parte.
    const body = createMannequin(BODY, pose);
    for (const doc of [calca(), saia(), camiseta()]) {
      const { pieces } = garmentAtSize(doc, "M");
      const meshes = pieces.map((p) => meshPiece(p, { spacing: 40 }));
      const placed = placeGarment(meshes.map((mesh, i) => ({ mesh, placement: pieces[i]!.placement!, half: pieceHalf(pieces[i]!) })), body.landmarks, body.collider);
      meshes.forEach((mesh, i) => {
        const signs = outwardSigns(mesh);
        const x = placed[i]!;
        let agree = 0;
        let total = 0;
        for (let t = 0; t < signs.length; t++) {
          const [a, b, c] = [0, 1, 2].map((k) => mesh.triangles[t * 3 + k]! * 3) as [number, number, number];
          const { distance, normal } = body.collider.query((x[a]! + x[b]! + x[c]!) / 3, (x[a + 1]! + x[b + 1]! + x[c + 1]!) / 3, (x[a + 2]! + x[b + 2]! + x[c + 2]!) / 3);
          const n = normalOf(x, a / 3, b / 3, c / 3);
          const facing = (n[0] * normal.x + n[1] * normal.y + n[2] * normal.z) * signs[t]!;
          // Só fora da pele e de frente para ela: de lado (entre as pernas) ou dentro, a pele não diz o lado.
          if (distance < 0 || distance > 40 || Math.abs(facing) < 0.8) continue;
          total++;
          if (facing > 0) agree++;
        }
        expect(total, mesh.pieceId).toBeGreaterThan(5);
        // Trocada, daria perto de 0; o resto é a passagem do quadril para a coxa, sentada.
        expect(agree / total, mesh.pieceId).toBeGreaterThan(0.8);
      });
    }
  });
});

/** Normal unitária do triângulo pela ordem dos vértices. */
function normalOf(x: ArrayLike<number>, a: number, b: number, c: number): [number, number, number] {
  const ab = [0, 1, 2].map((k) => x[b * 3 + k]! - x[a * 3 + k]!);
  const ac = [0, 1, 2].map((k) => x[c * 3 + k]! - x[a * 3 + k]!);
  const n = [ab[1]! * ac[2]! - ab[2]! * ac[1]!, ab[2]! * ac[0]! - ab[0]! * ac[2]!, ab[0]! * ac[1]! - ab[1]! * ac[0]!];
  const len = Math.hypot(...n) || 1;
  return [n[0]! / len, n[1]! / len, n[2]! / len];
}

type Wear = { doc: PatternDocument; layer?: number; fabric?: Fabric };

/**
 * Veste as roupas e simula `seconds` s. No manequim, com malha de 40 mm (a Prova usa 30): a camada não
 * depende da resolução, e o teste fica com metade do custo.
 */
function look(wear: Wear[], seconds: number, { body = createMannequin(BODY) as Body, spacing = 40, fabric = FABRICS.planoLeve } = {}) {
  const parts = wear.flatMap(({ doc, layer, fabric }) => {
    const { pieces, seams } = garmentAtSize(doc, "M");
    return pieces.map((piece, k) => ({ piece, layer, fabric, seams: k === 0 ? seams : [] }));
  });
  const meshes = parts.map((p) => meshPiece(p.piece, { spacing }));
  const seams = parts.flatMap((p) => p.seams);
  const initial = placeGarment(
    meshes.map((mesh, i) => ({ mesh, placement: parts[i]!.piece.placement!, half: pieceHalf(parts[i]!.piece), layer: parts[i]!.layer })),
    body.landmarks, body.collider,
  );
  const sim = createSimulation(
    meshes.map((mesh, i) => ({ mesh, initial: initial[i], layer: parts[i]!.layer, fabric: parts[i]!.fabric })),
    {
      fabric,
      seams,
      colliders: [body.collider, floorCollider(0)],
      iterations: 2,
      sewingTime: 2,
    },
  );
  const t0 = performance.now();
  const frames = Math.round(seconds * 60);
  for (let f = 0; f < frames; f++) sim.step();
  const msPerFrame = (performance.now() - t0) / frames;
  return { sim, meshes, seams, msPerFrame };
}

/**
 * Quanto cada vértice das partes `outerIds` entrou na superfície das partes
 * `innerIds` (mm, positivo = dentro), pelo triângulo mais perto. Busca exaustiva: só para teste.
 */
function penetration(r: ReturnType<typeof look>, innerIds: string[], outerIds: string[]) {
  const { sim, meshes } = r;
  const tris: number[] = [];
  const triPiece = (v: number) => {
    let best = "";
    for (const [id, off] of sim.pieceOffset) if (off <= v && (best === "" || off > sim.pieceOffset.get(best)!)) best = id;
    return best;
  };
  for (let t = 0; t < sim.triangles.length; t += 3) {
    if (innerIds.includes(triPiece(sim.triangles[t]!))) tris.push(sim.triangles[t]!, sim.triangles[t + 1]!, sim.triangles[t + 2]!);
  }
  const signs = meshes.filter((m) => innerIds.includes(m.pieceId)).flatMap((m) => [...outwardSigns(m)]);
  const q = new Float64Array(3);
  const depths: number[] = [];
  for (let v = 0; v < sim.vertexCount; v++) {
    if (!outerIds.includes(triPiece(v))) continue;
    const [px, py, pz] = [sim.positions[v * 3]!, sim.positions[v * 3 + 1]!, sim.positions[v * 3 + 2]!];
    let best = Infinity;
    let side = 0;
    for (let t = 0; t < tris.length / 3; t++) {
      const a = tris[t * 3]!,
        b = tris[t * 3 + 1]!,
        c = tris[t * 3 + 2]!;
      const d2 = closestOnTriangle(px, py, pz, sim.positions, a, b, c, q);
      if (d2 >= best) continue;
      best = d2;
      const x = sim.positions;
      const n = normalOf(x, a, b, c);
      side = ((px - q[0]!) * n[0] + (py - q[1]!) * n[1] + (pz - q[2]!) * n[2]) * signs[t]!;
    }
    // Só conta o que está perto da roupa de baixo (a barra da saia, longe da calça, não entra),
    // e só com o ponto mais perto no miolo do triângulo (distância ≈ profundidade): com ele na
    // aresta, o lado pelo plano não diz nada (entre as pernas da calça, a 4 cm do tecido, "entrava").
    const dist = Math.sqrt(best);
    if (dist < 40) depths.push(dist - Math.abs(side) < 2 ? -side : Math.min(0, -side));
  }
  depths.sort((a, b) => b - a);
  return { inside: depths.filter((d) => d > 1).length, deepest: depths[0] ?? 0, near: depths.length };
}

/**
 * Área (cm²) da roupa de dentro que aparece por fora da de cima. Não usa o lado dos triângulos (o defeito de
 * 22/12/2026 era justamente ele, trocado): a roupa de cima é um tubo, e um ponto está fora dele quando a maioria
 * dos raios horizontais o cruza um número par de vezes. O que fica além da borda livre (acima do cós, abaixo da
 * barra) não conta.
 */
function areaOutside(r: ReturnType<typeof look>, innerIds: string[], outerIds: string[]): number {
  const { sim, meshes, seams } = r;
  const x = sim.positions;
  const of = (ids: string[]) =>
    meshes.filter((m) => ids.includes(m.pieceId)).flatMap((m) => Array.from(m.triangles, (v) => v + sim.pieceOffset.get(m.pieceId)!));
  const inner = of(innerIds);
  const outer = of(outerIds);
  const sewn = new Set(seamLinks(new Map(meshes.map((m) => [m.pieceId, m])), sim.pieceOffset, seams).flatMap((l) => [l.a, l.b0, l.b1]));
  const free: [number, number][] = [];
  for (const m of meshes.filter((m) => outerIds.includes(m.pieceId))) {
    const off = sim.pieceOffset.get(m.pieceId)!;
    for (let i = 0; i < m.boundaryCount; i++) {
      const e: [number, number] = [off + i, off + ((i + 1) % m.boundaryCount)];
      if (!(sewn.has(e[0]) && sewn.has(e[1]))) free.push(e);
    }
  }
  // Triângulos de cima por faixa de altura: o raio horizontal só cruza os da sua.
  const rows = new Map<number, number[]>();
  for (let t = 0; t < outer.length; t += 3) {
    const ys = [0, 1, 2].map((k) => x[outer[t + k]! * 3 + 1]!);
    for (let row = Math.floor(Math.min(...ys) / 10); row <= Math.floor(Math.max(...ys) / 10); row++) rows.set(row, [...(rows.get(row) ?? []), t]);
  }
  const q = new Float64Array(3);
  const RAYS = [0.14, 1.45, 2.86, 4.07, 4.91];
  let area = 0;
  for (let t = 0; t < inner.length; t += 3) {
    const [a, b, c] = [inner[t]! * 3, inner[t + 1]! * 3, inner[t + 2]! * 3];
    const p = [0, 1, 2].map((k) => (x[a + k]! + x[b + k]! + x[c + k]!) / 3) as [number, number, number];
    const row = rows.get(Math.floor(p[1] / 10));
    if (!row) continue;
    let out = 0;
    for (const angle of RAYS) {
      const [dx, dz] = [Math.cos(angle), Math.sin(angle)];
      let crossings = 0;
      for (const s of row) {
        // Na altura do ponto, o triângulo vira um trecho de reta: cruza o raio?
        const cut: [number, number][] = [];
        for (let k = 0; k < 3; k++) {
          const [i, j] = [outer[s + k]! * 3, outer[s + ((k + 1) % 3)]! * 3];
          const [yi, yj] = [x[i + 1]! - p[1], x[j + 1]! - p[1]];
          if (yi > 0 === yj > 0) continue;
          const u = yi / (yi - yj);
          cut.push([x[i]! + (x[j]! - x[i]!) * u - p[0], x[i + 2]! + (x[j + 2]! - x[i + 2]!) * u - p[2]]);
        }
        if (cut.length !== 2) continue;
        const [s0, s1] = cut.map(([cx, cz]) => cx * dz - cz * dx) as [number, number];
        if (s0 > 0 === s1 > 0) continue;
        const u = s0 / (s0 - s1);
        if ((cut[0]![0] + (cut[1]![0] - cut[0]![0]) * u) * dx + (cut[0]![1] + (cut[1]![1] - cut[0]![1]) * u) * dz > 0) crossings++;
      }
      if (crossings % 2 === 0) out++;
    }
    if (out < 3) continue;
    let surface = Infinity;
    for (let s = 0; s < outer.length; s += 3) surface = Math.min(surface, closestOnTriangle(...p, x, outer[s]!, outer[s + 1]!, outer[s + 2]!, q));
    let edge = Infinity;
    for (const [i, j] of free) edge = Math.min(edge, closestOnTriangle(...p, x, i, j, j, q));
    if (Math.sqrt(edge) < Math.sqrt(surface) + 0.5) continue;
    const [u, v] = [0, 1, 2].reduce(([u, v], k) => [[...u, x[b + k]! - x[a + k]!], [...v, x[c + k]! - x[a + k]!]] as [number[], number[]], [[], []] as [number[], number[]]);
    area += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
  }
  return area / 100;
}

const CALCA = ["frente", "frente~par", "costas", "costas~par"];
const SAIA = ["saia-frente", "saia-frente~dobra", "saia-costas", "saia-costas~dobra"];

describe("look em camadas: calça por baixo, saia por cima", () => {
  it("a saia de teste é válida", () => {
    expect(validatePattern(saia())).toEqual([]);
  });

  it("com camadas, a saia fica por fora da calça; sem elas, entra", () => {
    // 3 s: costura (2 s) e um segundo com gravidade, com a saia assentada sobre a calça.
    const layered = look([{ doc: calca() }, { doc: saia(), layer: 1 }], 3);
    const ids = [...layered.sim.pieceOffset.keys()];
    const inner = ids.filter((id) => CALCA.some((c) => id === c || id.startsWith(`${c}~`)));
    const outer = ids.filter((id) => SAIA.some((c) => id === c || id.startsWith(`${c}~`)));
    expect(inner.length).toBeGreaterThan(0);
    expect(outer.length).toBeGreaterThan(0);
    const withLayers = penetration(layered, inner, outer);
    const flat = look([{ doc: calca() }, { doc: saia() }], 3);
    const without = penetration(flat, inner, outer);
    console.info("camadas", { withLayers, without, msPerFrame: layered.msPerFrame.toFixed(1), flatMs: flat.msPerFrame.toFixed(1) });
    expect(layered.sim.positions.every(Number.isFinite)).toBe(true);
    expect(layered.sim.seamGap()).toBeLessThan(2);
    expect(withLayers.near).toBeGreaterThan(20); // a saia encosta na calça (o teste mede algo)
    expect(withLayers.inside).toBe(0);
    expect(without.inside).toBeGreaterThan(0);
  }, 240_000);

  it("no corpo realista, a calça não aparece através da saia (malha, tecido e assentamento da Prova)", () => {
    // Antes de 22/12/2026 eram ~1200 cm², quase tudo na coxa de trás: o lado de fora saía trocado ali.
    const body = buildRealistic(realisticModel(decodeMakeHuman(MAKEHUMAN_DATA), BODY), "em-pe").body;
    const r = look([{ doc: calca() }, { doc: saia(), layer: 1 }], 3, { body, spacing: 30, fabric: FABRICS.sarja });
    const ids = r.meshes.map((m) => m.pieceId);
    const saiaIds = ids.filter((id) => id.startsWith("saia"));
    const area = areaOutside(r, ids.filter((id) => !saiaIds.includes(id)), saiaIds);
    console.info("calça por fora da saia", { cm2: area.toFixed(1), msPerFrame: r.msPerFrame.toFixed(1) });
    expect(r.sim.seamGap()).toBeLessThan(1);
    expect(area).toBeLessThan(15);
  }, 240_000);

  it("é determinística", () => {
    const a = look([{ doc: calca() }, { doc: saia(), layer: 1 }], 0.5);
    const b = look([{ doc: calca() }, { doc: saia(), layer: 1 }], 0.5);
    expect(Array.from(a.sim.positions)).toEqual(Array.from(b.sim.positions));
  }, 60_000);
});

describe("tecido por parte", () => {
  it("dizer o tecido das opções na parte (e a camada 0) não muda nada", () => {
    const a = look([{ doc: calca() }], 0.5);
    const b = look([{ doc: calca(), fabric: FABRICS.planoLeve, layer: 0 }], 0.5);
    expect(Array.from(b.sim.positions)).toEqual(Array.from(a.sim.positions));
  }, 60_000);

  it("cada parte usa o seu tecido: jeans pesa mais e estica menos que malha", () => {
    const jeans = look([{ doc: calca(), fabric: FABRICS.jeans }], 1);
    const malha = look([{ doc: calca(), fabric: FABRICS.malha }], 1);
    const worst = (r: ReturnType<typeof look>) => Math.max(...r.sim.triangleStretch());
    expect(worst(jeans)).toBeLessThan(worst(malha));
  }, 60_000);

  it("recusa camada inválida", () => {
    const { pieces } = garmentAtSize(saia(), "M");
    const mesh = meshPiece(pieces[0]!, { spacing: 30 });
    expect(() => createSimulation([{ mesh, layer: -1 }], { fabric: FABRICS.malha })).toThrow(/Camada inválida/);
    expect(() => createSimulation([{ mesh, layer: 0.5 }], { fabric: FABRICS.malha })).toThrow(/Camada inválida/);
  });
});
