import { describe, expect, it } from "vitest";
import { garmentAtSize } from "@alinhavo/geometry";
import { crotchPath, crotchSeam } from "./crotch";
import { meshPiece } from "./mesh";
import { saia } from "./test-garments";

/** Corte em círculo de raio `r` no plano do meio (z, y por ponta). */
function circle(r: number, n = 720) {
  const out: number[] = [];
  const at = (k: number) => [Math.cos((k / n) * 2 * Math.PI) * r, Math.sin((k / n) * 2 * Math.PI) * r] as const;
  for (let k = 0; k < n; k++) out.push(...at(k), ...at(k + 1));
  return Float64Array.from(out);
}

describe("gancho", () => {
  it("a volta do corpo pelo entrepernas é a da fita entre os dois pontos de cima", () => {
    // Meia volta de um círculo de 10 cm de raio, sem a corda de cima.
    expect(crotchPath(circle(100), { z: 100, y: 0 }, { z: -100, y: 0 })).toBeCloseTo(Math.PI * 100, 0);
    // Um quarto a menos de cada lado: o arco de 90 graus embaixo.
    const y = -100 * Math.SQRT1_2;
    expect(crotchPath(circle(100), { z: -y, y }, { z: y, y })).toBeCloseTo((Math.PI / 2) * 100, 0);
  });

  it("sem corte do corpo ou com a frente atrás das costas, não há volta", () => {
    expect(crotchPath(circle(100), { z: 0, y: -200 }, { z: -10, y: -200 })).toBe(0);
    expect(crotchPath(circle(100), { z: -10, y: 0 }, { z: 10, y: 0 })).toBe(0);
  });

  it("a saia não tem gancho", () => {
    const g = garmentAtSize(saia(), "M");
    const meshes = g.pieces.map((p) => meshPiece(p, { spacing: 30, mirror: g.foldLine[p.id] }));
    expect(crotchSeam(meshes, new Map(meshes.map((m) => [m.pieceId, 0])), () => false)).toBeNull();
  });
});
