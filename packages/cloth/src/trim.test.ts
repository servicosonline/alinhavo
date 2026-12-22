import { describe, expect, it } from "vitest";
import type { Piece } from "@alinhavo/geometry";
import { meshPiece } from "./mesh";
import { garmentTrim, TRIM_FAR, TRIM_TEXEL_MM } from "./trim";
import { garmentUv } from "./uv";

/** Retângulo de 300 × 200 mm: segmento 0 em cima, 1 à direita, 2 embaixo (a barra), 3 à esquerda. */
function rect(id: string, hem: number): Piece {
  return {
    id,
    name: id,
    points: { a: { x: 0, y: 0 }, b: { x: 300, y: 0 }, c: { x: 300, y: 200 }, d: { x: 0, y: 200 } },
    start: "a",
    outline: ["b", "c", "d", "a"].map((to) => ({ kind: "line" as const, to })),
    seamAllowance: 10,
    seamAllowanceByEdge: { 2: hem },
  };
}

function build(hem = 30, seams: { a: [string, number]; b: [string, number] }[] = [{ a: ["x", 1], b: ["y", 3] }], openings?: { piece: string; segment: number; from: number; to: number }[]) {
  const pieces = [rect("x", hem), rect("y", 0)];
  const meshes = pieces.map((p) => meshPiece(p, { spacing: 30 }));
  const offsets = new Map([
    ["x", 0],
    ["y", meshes[0]!.positions.length / 2],
  ]);
  const count = meshes.reduce((n, m) => n + m.positions.length / 2, 0);
  const list = seams.map((s, i) => ({ id: `s${i}`, a: { piece: s.a[0], segment: s.a[1] }, b: { piece: s.b[0], segment: s.b[1] }, direction: "opposite" as const }));
  const trim = garmentTrim(pieces.map((piece, i) => ({ mesh: meshes[i]!, piece })), offsets, count, list, openings);
  /** Lê o mapa num lugar da parte x, como a placa de vídeo (interpolado). */
  const at = (vertex: number) => {
    const { data, width, height } = trim.map;
    const fx = trim.uv[vertex * 2]! * width - 0.5;
    const fy = trim.uv[vertex * 2 + 1]! * height - 0.5;
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    const mix = (c: number) => {
      const v = (i: number, j: number) => data[((y + j) * width + x + i) * 2 + c]!;
      const u = fx - x;
      const w = fy - y;
      return (v(0, 0) * (1 - u) + v(1, 0) * u) * (1 - w) + (v(0, 1) * (1 - u) + v(1, 1) * u) * w;
    };
    return { seam: mix(0), hem: mix(1) };
  };
  return { trim, meshes, at, count, offsets };
}

describe("garmentTrim", () => {
  it("lê a distância à costura e à dobra da barra em qualquer vértice, também no meio da peça", () => {
    const { meshes, at } = build(30);
    const p = meshes[0]!.positions;
    let hems = 0;
    for (let i = 0; i < p.length / 2; i++) {
      const x = p[i * 2]!;
      const y = p[i * 2 + 1]!;
      // Longe dos cantos: ali a leitura mistura o lado de fora.
      if (y > 10 && y < 190 && 300 - x < 50) expect(at(i).seam).toBeCloseTo(300 - x, 0);
      if (x > 10 && x < 290 && 200 - y < 80) {
        // A dobra mais perto: a da barra (30), a de cima ou a da esquerda (10); até TRIM_FAR.
        expect(at(i).hem).toBeCloseTo(Math.min(200 - y - 30, x - 10, y - 10, TRIM_FAR), 0);
        hems++;
      }
    }
    expect(hems).toBeGreaterThan(10);
  });

  it("para lá de uma borda livre não aparece costura, nem dobra para lá de uma costurada", () => {
    const { trim, meshes } = build(30);
    const { data, width, height } = trim.map;
    const p = meshes[0]!.positions;
    const read = (vertex: number, dx: number, dy: number, c: number) => {
      const col = Math.round(trim.uv[vertex * 2]! * width - 0.5) + dx;
      const row = Math.round(trim.uv[vertex * 2 + 1]! * height - 0.5) + dy;
      return data[(row * width + col) * 2 + c]!;
    };
    let hem = 0;
    let seam = 0;
    for (let i = 0; i < meshes[0]!.boundaryCount; i++) {
      const [x, y] = [p[i * 2]!, p[i * 2 + 1]!];
      // u e v do mapa podem andar ao contrário do desenho: olha os dois lados.
      if (y === 200 && x > 100 && x < 200) {
        hem++;
        for (const d of [-1, 0, 1]) expect(Math.min(read(i, 0, d, 0), read(i, d, 0, 0))).toBeGreaterThan(50);
      }
      if (x === 300 && y > 80 && y < 120) {
        seam++;
        for (const d of [-1, 0, 1]) expect(Math.min(read(i, 0, d, 1), read(i, d, 0, 1))).toBeGreaterThan(40);
      }
    }
    expect(hem).toBeGreaterThan(1);
    expect(seam).toBeGreaterThan(0);
  });

  it("margem 0 é borda crua: tem espessura, mas nenhuma marca de dobra", () => {
    const { trim, offsets } = build(0, [
      { a: ["x", 1], b: ["y", 3] },
      { a: ["x", 3], b: ["y", 1] },
      { a: ["x", 0], b: ["y", 0] },
    ]);
    // Só as barras das duas partes ficam livres.
    expect(trim.freeAllowance.every((mm) => mm === 0)).toBe(true);
    expect(trim.free.length).toBeGreaterThan(10);
    expect([...trim.free].some((v) => v >= offsets.get("y")!)).toBe(true);
    for (let i = 1; i < trim.map.data.length; i += 2) expect(trim.map.data[i]).toBe(TRIM_FAR);
  });

  it("borda costurada numa parte que não está na Prova não vira barra", () => {
    const { trim } = build(30, [{ a: ["x", 2], b: ["fora", 0] }]);
    const hem = [...trim.free].findIndex((v, i) => i % 2 === 0 && v === 0);
    expect(hem).toBeGreaterThanOrEqual(0);
    // As outras três bordas de x têm margem de 10; a costurada fora, nenhuma. A de 30 não aparece.
    expect([...trim.freeAllowance]).not.toContain(30);
    expect([...trim.freeAllowance]).toContain(0);
  });

  it("o zíper aberto solta os dois lados do trecho, sem marca de dobra", () => {
    const closed = build(30);
    const open = build(30, undefined, [{ piece: "x", segment: 1, from: 0, to: 0.5 }]);
    expect(open.trim.linkWeight.length).toBeLessThan(closed.trim.linkWeight.length);
    const from = (b: ReturnType<typeof build>, id: string) => [...b.trim.free].filter((v, i) => i % 2 === 0 && v >= b.offsets.get("y")! === (id === "y")).length;
    expect(from(open, "x")).toBeGreaterThan(from(closed, "x"));
    expect(from(open, "y")).toBeGreaterThan(from(closed, "y"));
    expect(from(open, "x") - from(closed, "x")).toBe(from(open, "y") - from(closed, "y"));
  });

  it("anda no mapa como no tecido plano: 1 mm é 1 mm, no mesmo sentido", () => {
    const { trim, meshes, offsets, count } = build();
    const flat = garmentUv(meshes, offsets, count);
    const { width, height } = trim.map;
    for (let i = 1; i < offsets.get("y")!; i++) {
      expect((trim.uv[i * 2]! - trim.uv[0]!) * width * TRIM_TEXEL_MM).toBeCloseTo(flat[i * 2]! - flat[0]!, 1);
      expect((trim.uv[i * 2 + 1]! - trim.uv[1]!) * height * TRIM_TEXEL_MM).toBeCloseTo(flat[i * 2 + 1]! - flat[1]!, 1);
    }
  });
});
