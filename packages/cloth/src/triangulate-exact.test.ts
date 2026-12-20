import { describe, expect, it } from "vitest";
import { polygonArea, type Piece, type Point } from "@alinhavo/geometry";
import { meshPiece } from "./mesh";
import { OutlineError, triangulateExact } from "./triangulate-exact";

const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** Confere o que toda triangulação precisa cumprir: áreas positivas, cobertura, borda inteira e nenhum ponto de fora. */
function check(points: Point[], nb: number, tris: number[]) {
  const edges = new Map<string, number>();
  let area = 0;
  for (let k = 0; k < tris.length; k += 3) {
    const [a, b, c] = [tris[k]!, tris[k + 1]!, tris[k + 2]!];
    const twice = cross(points[a]!, points[b]!, points[c]!);
    expect(twice).toBeGreaterThan(0);
    area += twice / 2;
    for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
      const id = `${Math.min(u, v)}-${Math.max(u, v)}`;
      edges.set(id, (edges.get(id) ?? 0) + 1);
    }
  }
  expect(area / Math.abs(polygonArea(points.slice(0, nb)))).toBeCloseTo(1, 9);
  // Aresta da borda tem um triângulo; as de dentro, dois.
  for (let i = 0; i < nb; i++) {
    const j = (i + 1) % nb;
    expect(edges.get(`${Math.min(i, j)}-${Math.max(i, j)}`)).toBe(1);
  }
  expect([...edges.values()].filter((n) => n === 1)).toHaveLength(nb);
  // Euler para um disco: 2 × vértices − borda − 2.
  expect(tris.length / 3).toBe(2 * points.length - nb - 2);
  expect(new Set(tris).size).toBe(points.length);
  return edges;
}

/** Retângulo com a borda de 10 em 10 (lados com muitos pontos exatamente em linha). */
function rectBorder(w: number, h: number): Point[] {
  const out: Point[] = [];
  for (let x = 0; x < w; x += 10) out.push({ x, y: 0 });
  for (let y = 0; y < h; y += 10) out.push({ x: w, y });
  for (let x = w; x > 0; x -= 10) out.push({ x, y: h });
  for (let y = h; y > 0; y -= 10) out.push({ x: 0, y });
  return out;
}

describe("triangulateExact", () => {
  it("cobre a borda com pontos em linha e a grade exata por dentro, nos dois sentidos", () => {
    const border = rectBorder(60, 100);
    const inner: Point[] = [];
    for (let x = 10; x < 60; x += 10) for (let y = 10; y < 100; y += 10) inner.push({ x, y });
    for (const b of [border, [...border].reverse()]) {
      const points = [...b, ...inner];
      check(points, b.length, triangulateExact(points, b.length));
    }
  });

  it("uma borda quase reta, torta no último dígito, não vira triângulo do avesso", () => {
    // O defeito do Delaunator: pontos a 1e-13 de uma reta inclinada.
    const border: Point[] = [];
    for (let i = 0; i < 40; i++) border.push({ x: i * 7.3 + (i % 3) * 1e-13, y: i * 25.1 - (i % 2) * 1e-13 });
    border.push({ x: -200, y: 1000 }, { x: -180, y: 20 });
    const inner = [1, 2, 3, 4, 5].map((k) => ({ x: -60 + k, y: k * 150 }));
    const points = [...border, ...inner];
    check(points, border.length, triangulateExact(points, border.length));
  });

  it("peça côncava: nada no recorte, e a malha é de Delaunay", () => {
    const border = [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      { x: 300, y: 100 },
      { x: 100, y: 100 },
      { x: 100, y: 300 },
      { x: 0, y: 300 },
    ];
    const points = [...border, { x: 50, y: 50 }, { x: 200, y: 40 }, { x: 45, y: 210 }];
    check(points, 6, triangulateExact(points, 6));
  });

  it("força uma aresta interna que a malha não teria", () => {
    const border = rectBorder(100, 100);
    // Dois pontos longe um do outro, com pontos dos dois lados do segmento entre eles.
    const points = [...border, { x: 15, y: 52 }, { x: 85, y: 47 }, { x: 50, y: 60 }, { x: 50, y: 40 }, { x: 35, y: 45 }, { x: 66, y: 55 }];
    const nb = border.length;
    const id = `${nb}-${nb + 1}`;
    expect(check(points, nb, triangulateExact(points, nb)).has(id)).toBe(false);
    expect(check(points, nb, triangulateExact(points, nb, [[nb, nb + 1]])).has(id)).toBe(true);
  });

  it("recusa borda que cruza a si mesma", () => {
    const laco = [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      { x: 100, y: 0 },
      { x: 0, y: 120 },
    ];
    expect(() => triangulateExact(laco, 4)).toThrow(OutlineError);
  });
});

describe("meshPiece quando não há malha possível", () => {
  it("o erro vem em português, com o nome da parte e o que fazer", () => {
    const line = (to: string) => ({ kind: "line" as const, to });
    const cruzada: Piece = {
      id: "frente",
      name: "Frente",
      points: { A: { x: 0, y: 0 }, B: { x: 400, y: 600 }, C: { x: 400, y: 0 }, D: { x: 0, y: 400 } },
      start: "A",
      outline: [line("B"), line("C"), line("D"), line("A")],
      seamAllowance: 10,
    };
    expect(() => meshPiece(cruzada, { spacing: 30 })).toThrow(/A parte "Frente" não pôde ser vestida: o contorno dela cruza/);
  });
});
