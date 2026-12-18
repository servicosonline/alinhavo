import { describe, expect, it } from "vitest";
import { foldOcclusion, FOLD_OCCLUSION_STRENGTH, heatherOffsets, orientOutward, pieceComponents, vertexAdjacency } from "./shading";

/** Grade de 5 × 5 vértices (passo 10 mm) no plano XZ, com a altura y = f(x); normais +Y. */
function grid(f: (x: number) => number) {
  const positions: number[] = [];
  const normals: number[] = [];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const x = (c - 2) * 10;
      positions.push(x, f(x), (r - 2) * 10);
      normals.push(0, 1, 0);
    }
  }
  const indices: number[] = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const a = r * 5 + c;
      indices.push(a, a + 5, a + 1, a + 1, a + 5, a + 6);
    }
  }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), indices: Uint32Array.from(indices) };
}

function occlusion(f: (x: number) => number) {
  const g = grid(f);
  return foldOcclusion(g.positions, g.normals, vertexAdjacency(g.indices, 25), new Float32Array(25));
}

/** Anel (cilindro aberto) de raio 100 em volta do eixo Y, com os triângulos virados para dentro. */
function ring(inward: boolean) {
  const positions: number[] = [];
  const n = 12;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    positions.push(100 * Math.cos(a), 0, 100 * Math.sin(a), 100 * Math.cos(a), 100, 100 * Math.sin(a));
  }
  const indices: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = k * 2;
    const b = ((k + 1) % n) * 2;
    if (inward) indices.push(a, b, a + 1, b, b + 1, a + 1);
    else indices.push(a, a + 1, b, b, a + 1, b + 1);
  }
  return { positions, indices };
}

/** Normal (sem normalizar) do triângulo k, e se ela aponta para longe do eixo. */
function pointsOut(positions: number[], idx: ArrayLike<number>, k: number): boolean {
  const p = (i: number) => [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!] as const;
  const [a, b, c] = [p(idx[k]!), p(idx[k + 1]!), p(idx[k + 2]!)];
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const nx = u[1]! * v[2]! - u[2]! * v[1]!;
  const nz = u[0]! * v[1]! - u[1]! * v[0]!;
  return nx * (a[0] + b[0] + c[0]) + nz * (a[2] + b[2] + c[2]) > 0;
}

describe("partes e lado de fora", () => {
  it("separa as partes pelos triângulos", () => {
    expect(Array.from(pieceComponents([0, 1, 2, 3, 4, 5, 2, 0, 1], 7))).toEqual([0, 0, 0, 1, 1, 1, 2]);
  });

  it("vira a parte que aponta para dentro e deixa a que já aponta para fora", () => {
    for (const inward of [true, false]) {
      const { positions, indices } = ring(inward);
      const out = orientOutward(positions, indices, pieceComponents(indices, positions.length / 3));
      for (let k = 0; k < out.length; k += 3) expect(pointsOut(positions, out, k)).toBe(true);
      if (!inward) expect(Array.from(out)).toEqual(indices);
    }
  });

  it("o mesclado desloca cada parte inteira pelo mesmo tanto, e partes diferentes por tantos diferentes", () => {
    const uv = new Float32Array(12);
    const out = heatherOffsets(uv, Int32Array.from([0, 0, 0, 1, 1, 1]), 500);
    expect(out[0]).toBe(out[2]);
    expect(out[1]).toBe(out[5]);
    expect(out[0]).not.toBe(out[6]);
    for (const v of out) expect(v >= 0 && v <= 500).toBe(true);
  });
});

describe("oclusão das dobras", () => {
  it("tecido plano fica aberto", () => {
    for (const v of occlusion(() => 0)) expect(v).toBeCloseTo(1, 6);
  });

  it("o fundo do vale escurece e a crista não", () => {
    const valley = occlusion((x) => Math.abs(x)); // V aberto para cima (o lado da normal)
    const ridge = occlusion((x) => -Math.abs(x));
    const center = 12; // linha do meio, coluna do vinco
    expect(valley[center]!).toBeLessThan(0.85);
    expect(valley[center]!).toBeGreaterThanOrEqual(1 - FOLD_OCCLUSION_STRENGTH - 1e-6);
    expect(ridge[center]!).toBeCloseTo(1, 6);
    // Longe do vinco, o vale é plano: menos escuro que no fundo.
    expect(valley[10]!).toBeGreaterThan(valley[center]!);
  });
});
