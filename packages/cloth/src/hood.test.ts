import { describe, expect, it } from "vitest";
import { garmentAtSize, validatePattern } from "@alinhavo/geometry";
import { createMannequin } from "./body/mannequin";
import { floorCollider } from "./collider";
import { FABRICS } from "./fabrics";
import { meshPiece } from "./mesh";
import { pieceHalf, placeGarment } from "./place";
import { dressRealistic } from "./realistic-test-run";
import { seamLinks } from "./seam-links";
import { createSimulation } from "./simulation";
import { moletom } from "./test-garments";

const BODY = { busto: 880, cintura: 720, quadril: 900, altura: 1650 };

/** Montado como a Prova monta: malha de 30 mm, 2 iterações, 2 s de costura. */
describe("capuz em par no decote cortado na dobra", () => {
  it("em moletom: as costuras fecham e cada metade fica no seu lado, no alto", () => {
    const doc = moletom();
    expect(validatePattern(doc)).toEqual([]);
    const body = createMannequin(BODY);
    const { pieces, seams, foldLine } = garmentAtSize(doc, "M");
    const meshes = pieces.map((p) => meshPiece(p, { spacing: 30, mirror: foldLine[p.id] }));
    const initial = placeGarment(
      meshes.map((mesh, i) => ({ mesh, placement: pieces[i]!.placement!, half: pieceHalf(pieces[i]!) })),
      body.landmarks,
      body.collider,
    );
    /** Centro (x, y) da parte: a do capuz esquerdo fica em +X, a cópia em −X. */
    const center = (pos: ArrayLike<number>, from: number, count: number) => {
      let x = 0;
      let y = 0;
      for (let v = from; v < from + count; v++) {
        x += pos[v * 3]! / count;
        y += pos[v * 3 + 1]! / count;
      }
      return { x, y };
    };
    const hoods = pieces.flatMap((p, i) => (p.id.startsWith("capuz") ? [{ id: p.id, i, sign: p.id === "capuz" ? 1 : -1 }] : []));
    expect(hoods).toHaveLength(2);
    for (const h of hoods) expect(center(initial[h.i]!, 0, initial[h.i]!.length / 3).x * h.sign).toBeGreaterThan(40);

    const sim = createSimulation(
      meshes.map((mesh, i) => ({ mesh, initial: initial[i] })),
      { fabric: FABRICS.moletom, seams, colliders: [body.collider, floorCollider(0)], iterations: 2, sewingTime: 2 },
    );
    for (let f = 0; f < 5 * 60; f++) sim.step();
    expect(sim.positions.every(Number.isFinite)).toBe(true);
    // Na axila do manequim a lateral fica ~2,7 mm aberta em moletom, com ou sem capuz; as do capuz fecham inteiras.
    expect(sim.seamGap()).toBeLessThan(3.5);
    const byId = new Map(meshes.map((m) => [m.pieceId, m]));
    const x = sim.positions;
    const own = seams.filter((s) => s.a.piece.startsWith("capuz"));
    expect(own.map((s) => s.id)).toEqual(["alto", "nuca", "decote-costas", "decote-costas~par", "decote-frente", "decote-frente~par"]);
    for (const s of own) {
      const gaps = seamLinks(byId, sim.pieceOffset, [s]).map((l) =>
        Math.hypot(...[0, 1, 2].map((k) => x[l.a * 3 + k]! - (1 - l.w1) * x[l.b0 * 3 + k]! - l.w1 * x[l.b1 * 3 + k]!)),
      );
      expect(gaps.length).toBeGreaterThan(4);
      expect(Math.max(...gaps), s.id).toBeLessThan(1.5);
    }
    const [l, r] = hoods.map((h) => center(sim.positions, sim.pieceOffset.get(h.id)!, initial[h.i]!.length / 3));
    expect(l!.x).toBeGreaterThan(30);
    expect(r!.x).toBeLessThan(-30);
    expect(Math.abs(l!.x + r!.x)).toBeLessThan(15);
    expect(l!.y).toBeGreaterThan(body.landmarks.neck.y - 80);
    // Nada dentro do corpo, na cabeça inclusive.
    for (const h of hoods) {
      const from = sim.pieceOffset.get(h.id)!;
      for (let v = from; v < from + initial[h.i]!.length / 3; v++) {
        expect(body.collider.query(sim.positions[v * 3]!, sim.positions[v * 3 + 1]!, sim.positions[v * 3 + 2]!).distance).toBeGreaterThan(-3);
      }
    }
  }, 180_000);

  it("no corpo realista: assenta com o capuz, não entra na cabeça e as costuras fecham", () => {
    const { standing } = dressRealistic(moletom(), FABRICS.moletom);
    expect(standing.inside).toBeLessThan(8);
    expect(standing.insideShare).toBeLessThan(0.02);
    expect(standing.gap).toBeLessThan(5);
  }, 120_000);
});
