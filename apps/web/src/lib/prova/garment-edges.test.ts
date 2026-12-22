import { describe, expect, it } from "vitest";
import { buildRim, RIM_MAX_MM, RIM_MIN_MM, RIM_ROWS, rimThickness, rimUv, seamStrength, updateRim, weld, weldScratch } from "./garment-edges";

/** Duas partes lado a lado: 0-1 é a borda direita da primeira; 2-3, a esquerda da segunda (`gap` mm depois). */
const pair = (gap: number) => Float32Array.from([0, 0, 0, 0, 30, 0, gap, 0, 0, gap, 30, 0]);
const links = { links: [0, 2, 3, 1, 2, 3, 2, 0, 1, 3, 0, 1], linkWeight: [0, 1, 0, 1] };

describe("emenda", () => {
  it("fecha a costura pequena no meio do caminho e deixa aberta a que está aberta", () => {
    const run = (gap: number) => {
      const p = pair(gap);
      const s = seamStrength(p, links, new Float32Array(4));
      weld(p, links, s, weldScratch(4));
      return p[6]! - p[0]!;
    };
    expect(run(3)).toBeCloseTo(0, 5);
    expect(run(20)).toBe(20);
    // No meio, fecha em parte, sem pular.
    let last = 0;
    for (let g = 4; g <= 16; g += 0.5) {
      const d = run(g);
      expect(d).toBeGreaterThanOrEqual(last - 1e-4);
      expect(d - last).toBeLessThan(3);
      last = d;
    }
  });

  it("as normais dos dois lados ficam iguais e com tamanho 1; lados opostos ficam como estão", () => {
    const h = Math.SQRT1_2;
    const n = Float32Array.from([-h, 0, h, -h, 0, h, h, 0, h, h, 0, h]);
    n[0] = -0.6;
    n[2] = 0.8;
    weld(n, links, [1, 1, 1, 1], weldScratch(4), true);
    for (let c = 0; c < 3; c++) expect(n[c]).toBeCloseTo(n[6 + c]!, 5);
    expect(Math.hypot(n[0]!, n[1]!, n[2]!)).toBeCloseTo(1, 5);
    const back = Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1]);
    weld(back, links, [1, 1, 1, 1], weldScratch(4), true);
    expect([...back]).toEqual([0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1]);
  });
});

describe("borda livre", () => {
  // Quadrado de frente para +Z; a borda de baixo (0 → 1) é livre.
  const square = Float32Array.from([0, 0, 0, 30, 0, 0, 30, 30, 0, 0, 30, 0]);
  const normals = Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const triangles = [0, 1, 2, 0, 2, 3];

  it("sai para fora da peça e dobra para dentro com a espessura pedida, nos dois sentidos do contorno", () => {
    for (const free of [
      [0, 1],
      [1, 0],
    ]) {
      const rim = buildRim(free, [2], triangles, () => 0);
      const p = new Float32Array(rim.vertex.length * RIM_ROWS * 3);
      const n = new Float32Array(p.length);
      updateRim(rim, square, normals, p, n);
      const row = (r: number) => [p[r * 3 + 1]!, p[r * 3 + 2]!];
      expect(row(0)[0]).toBeCloseTo(0, 5);
      expect(row(0)[1]).toBeCloseTo(0, 5);
      // Meia-volta: 1 mm abaixo da borda, no meio da espessura.
      expect(row(2)[0]).toBeCloseTo(-1, 5);
      expect(row(2)[1]).toBeCloseTo(-1, 5);
      expect(row(4)[1]).toBeCloseTo(-2, 5);
      // Por baixo do tecido.
      expect(row(5)[0]).toBeGreaterThan(5);
      expect(row(5)[1]).toBeCloseTo(-1, 5);
      // Os triângulos olham para o mesmo lado que as normais.
      for (let k = 0; k < 4 * 6; k += 3) {
        const [a, b, c] = [0, 1, 2].map((j) => rim.indices[k + j]! * 3) as [number, number, number];
        const u = [0, 1, 2].map((d) => p[b + d]! - p[a + d]!);
        const w = [0, 1, 2].map((d) => p[c + d]! - p[a + d]!);
        const face = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
        expect(face[0]! * n[a]! + face[1]! * n[a + 1]! + face[2]! * n[a + 2]!).toBeGreaterThan(0);
      }
    }
  });

  it("a trama segue pela borda para fora da peça, em qualquer sentido do contorno", () => {
    const flat = [0, 0, 30, 0, 30, 30, 0, 30];
    for (const free of [
      [0, 1],
      [1, 0],
    ]) {
      const rim = buildRim(free, [2], triangles, () => 0);
      const uv = rimUv(rim, flat, true, flat, [0, 1, 2, 0, 2, 3]);
      expect(uv[1]).toBeCloseTo(0, 5);
      expect(uv[2 * 2 + 1]).toBeCloseTo(-Math.PI / 2, 4);
    }
  });

  it("a barra dobrada é mais grossa que a borda crua, dentro do que não encosta no corpo", () => {
    expect(rimThickness(0.5, 20)).toBeGreaterThan(rimThickness(0.5, 0));
    expect(rimThickness(0.1, 0)).toBe(RIM_MIN_MM);
    expect(rimThickness(2.5, 30)).toBe(RIM_MAX_MM);
  });
});
