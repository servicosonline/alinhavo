import { garmentAtSize } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import type { Collider } from "./collider";
import { meshPiece } from "./mesh";
import { refineGarment, refinedVertexCount, refineMesh } from "./refine";
import { seamLinks } from "./seam-links";
import { calca } from "./test-garments";

const garment = garmentAtSize(calca(), "M");
const meshes = garment.pieces.map((p) => meshPiece(p, { spacing: 30, mirror: garment.foldLine[p.id] }));
const offsets = new Map<string, number>();
let count = 0;
for (const m of meshes) {
  offsets.set(m.pieceId, count);
  count += m.positions.length / 2;
}
const links = seamLinks(new Map(meshes.map((m) => [m.pieceId, m])), offsets, garment.seams);

/** Cilindro em pé, de raio `r`: a distância é exata. */
const cylinder = (r: number): Collider => ({
  query(x, _y, z) {
    const d = Math.hypot(x, z) || 1;
    return { distance: d - r, normal: { x: x / d, y: 0, z: z / d } };
  },
});

/** Cada parte enrolada num cilindro de raio `r`, com a largura preservada. */
function wrapped(r: number): Float64Array {
  const out = new Float64Array(count * 3);
  for (const m of meshes) {
    const off = offsets.get(m.pieceId)!;
    for (let i = 0; i < m.positions.length / 2; i++) {
      const a = m.positions[i * 2]! / r;
      out.set([Math.sin(a) * r, -m.positions[i * 2 + 1]!, Math.cos(a) * r], (off + i) * 3);
    }
  }
  return out;
}

describe("refino do desenho da Prova", () => {
  it("divide cada triângulo em quatro, com a mesma área, e a borda em ordem com o t do segmento", () => {
    for (const mesh of meshes) {
      const { mesh: fine, parents } = refineMesh(mesh);
      expect(fine.positions.length / 2).toBe(refinedVertexCount(mesh));
      expect(parents.length).toBe(fine.positions.length);
      expect(fine.triangles.length).toBe(mesh.triangles.length * 4);
      let area = 0;
      for (let t = 0; t < fine.triangles.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => fine.triangles[t + k]! * 2) as [number, number, number];
        const p = fine.positions;
        const twice = (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!);
        expect(twice).toBeGreaterThan(0);
        area += twice / 2;
      }
      expect(area).toBeCloseTo(mesh.restArea.reduce((s, v) => s + v, 0), 3);
      expect(fine.boundaryCount).toBe(mesh.boundaryCount * 2);
      for (let i = 0; i < mesh.boundaryCount; i++) {
        expect(fine.boundaryT[i * 2]).toBe(mesh.boundaryT[i]);
        expect(fine.boundaryT[i * 2 + 1]).toBeGreaterThan(fine.boundaryT[i * 2]!);
        expect(fine.boundaryT[i * 2 + 1]).toBeLessThan(1);
        expect(fine.boundarySegment[i * 2 + 1]).toBe(mesh.boundarySegment[i]);
      }
    }
  });

  it("no tecido plano não mexe em nada; os vértices da simulação nunca saem do lugar", () => {
    const flat = new Float64Array(count * 3);
    for (const m of meshes) for (let i = 0; i < m.positions.length / 2; i++) flat.set([m.positions[i * 2]!, -m.positions[i * 2 + 1]!, 0], (offsets.get(m.pieceId)! + i) * 3);
    const r = refineGarment(meshes, offsets, links);
    const out = r.positions(flat);
    for (let i = 0; i < out.length; i += 3) expect(Math.abs(out[i + 2]!)).toBeLessThan(1e-6);

    const x = wrapped(80);
    const bent = r.positions(x, cylinder(80));
    for (const m of meshes) {
      const from = offsets.get(m.pieceId)!;
      const to = r.pieceOffset.get(m.pieceId)!;
      for (let i = 0; i < m.boundaryCount; i++) for (let c = 0; c < 3; c++) expect(bent[(to + i * 2) * 3 + c]).toBeCloseTo(x[(from + i) * 3 + c]!, 3);
    }
  });

  it("numa perna de 40 mm de raio segue a curva, em vez da reta que cortava a pele", () => {
    const x = wrapped(40);
    const depth = (p: ArrayLike<number>) => {
      let worst = 0;
      for (let i = 0; i < p.length; i += 3) worst = Math.max(worst, 40 - Math.hypot(p[i]!, p[i + 2]!));
      return worst;
    };
    // Quanto o ponto do meio das arestas entra no cilindro, em média: reto e pela curva.
    const r = refineGarment(meshes, offsets);
    const curved = r.positions(x);
    let straight = 0;
    let bent = 0;
    for (const m of meshes) {
      const off = offsets.get(m.pieceId)!;
      const to = r.pieceOffset.get(m.pieceId)!;
      const { parents } = refineMesh(m);
      for (let i = 0; i < parents.length / 2; i++) {
        const [a, b] = [(off + parents[i * 2]!) * 3, (off + parents[i * 2 + 1]!) * 3];
        straight += 40 - Math.hypot((x[a]! + x[b]!) / 2, (x[a + 2]! + x[b + 2]!) / 2);
        bent += Math.abs(40 - Math.hypot(curved[(to + i) * 3]!, curved[(to + i) * 3 + 2]!));
      }
    }
    expect(bent).toBeLessThan(straight / 4);
    // Com o corpo, nenhum ponto novo fica dentro dele, também quando o corpo troca (o movimento).
    expect(depth(r.positions(x, cylinder(40)))).toBeLessThan(1e-3);
    const grown = r.positions(x, cylinder(42), new Float64Array(count).fill(0.5));
    for (const m of meshes) {
      const to = r.pieceOffset.get(m.pieceId)!;
      for (let i = 1; i < m.boundaryCount * 2; i += 2) expect(Math.hypot(grown[(to + i) * 3]!, grown[(to + i) * 3 + 2]!)).toBeGreaterThan(42.49);
    }
  });

  it("leva os mapas pela média das pontas", () => {
    const r = refineGarment(meshes, offsets);
    const out = r.values(Float64Array.from({ length: count }, () => 0.25));
    expect(out.length).toBe(r.vertexCount);
    expect(out.every((v) => v === 0.25)).toBe(true);
  });
});
