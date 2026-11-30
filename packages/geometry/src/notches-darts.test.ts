import { describe, expect, it } from "vitest";
import { removePoint, splitSegment } from "./edit";
import { documento } from "./fixtures";
import {
  addDart,
  addJeansBalanceNotches,
  addNotch,
  dartShapes,
  notchMarks,
  removeDart,
  removeNotch,
  updateDart,
  updateNotch,
  validateNotchesAndDarts,
} from "./notches-darts";
import { pieceAtSize, validatePattern } from "./pattern";
import { garmentAtSize, PAIR_SUFFIX } from "./unfold";

describe("piques (notches)", () => {
  it("adiciona, atualiza, remove e desenha piques simples e duplos para dentro da parte", () => {
    const r1 = addNotch(documento(), "frente", { segment: 1, t: 0.5, count: 1, label: "joelho" });
    expect(r1.notchId).toBe("N1");
    const r2 = addNotch(r1.doc, "frente", { segment: 1, t: 0.25, count: 2 });
    expect(r2.notchId).toBe("N2");
    expect(validatePattern(r2.doc)).toEqual([]);

    const marks = notchMarks(r2.doc.pieces[0]!);
    expect(marks).toHaveLength(2);
    expect(marks[0]!.ticks).toHaveLength(1);
    expect(marks[1]!.ticks).toHaveLength(2);
    // Segmento 1 da frente vai de B(200,0) a C(200,600): o interior fica em x < 200
    for (const m of marks) {
      for (const [onEdge, inside] of m.ticks) {
        expect(onEdge.x).toBeCloseTo(200, 3);
        expect(inside.x).toBeLessThan(200);
      }
    }

    const upd = updateNotch(r2.doc, "frente", "N1", { t: 0.6, count: 2 });
    expect(upd.pieces[0]!.notches![0]).toMatchObject({ id: "N1", t: 0.6, count: 2 });
    const rem = removeNotch(removeNotch(upd, "frente", "N1"), "frente", "N2");
    expect(rem.pieces[0]!.notches).toBeUndefined();
  });

  it("atalho de 5 piques de equilíbrio antitorção para jeans adiciona 5 piques válidos", () => {
    const doc = addJeansBalanceNotches(documento(), "frente", 1);
    expect(doc.pieces[0]!.notches).toHaveLength(5);
    expect(doc.pieces[0]!.notches!.map((n) => n.label)).toEqual(["quadril", "coxa", "joelho", "panturrilha", "tornozelo"]);
    expect(validatePattern(doc)).toEqual([]);
  });

  it("recusa pique na dobra ou fora de 2%..98% do segmento", () => {
    const doc = documento();
    expect(addNotch(doc, "frente", { segment: 1, t: 0.005 }).notchId).toBeNull();
    expect(addNotch(doc, "frente", { segment: 99, t: 0.5 }).notchId).toBeNull();
    const bad = { ...doc.pieces[0]!, fold: 1, notches: [{ id: "N1", segment: 1, t: 0.5 }] };
    expect(validateNotchesAndDarts(bad)).toEqual([expect.stringMatching(/dobra/)]);
  });
});

describe("pences (darts)", () => {
  it("adiciona, atualiza, remove e calcula a cunha para dentro da parte", () => {
    const r = addDart(documento(), "frente", { segment: 0, t: 0.5, width: 24, depth: 100 });
    expect(r.dartId).toBe("D1");
    expect(validatePattern(r.doc)).toEqual([]);

    const shapes = dartShapes(r.doc.pieces[0]!);
    expect(shapes).toHaveLength(1);
    const d = shapes[0]!;
    // Segmento 0 da frente vai de A(0,0) a B(200,0): centro em (100,0) e ápice em (100,100)
    expect(d.center).toEqual({ x: 100, y: 0 });
    expect(d.apex.x).toBeCloseTo(100, 3);
    expect(d.apex.y).toBeCloseTo(100, 3);
    expect(Math.hypot(d.right.x - d.left.x, d.right.y - d.left.y)).toBeCloseTo(24, 3);

    const upd = updateDart(r.doc, "frente", "D1", { width: 30, depth: 120 });
    expect(upd.pieces[0]!.darts![0]).toMatchObject({ width: 30, depth: 120 });

    const gPiece = pieceAtSize(upd.pieces[0]!, "G");
    expect(gPiece.darts![0]!.width).toBeGreaterThanOrEqual(30);

    const rem = removeDart(upd, "frente", "D1");
    expect(rem.pieces[0]!.darts).toBeUndefined();
  });

  it("recusa pence fora dos limites e ajusta índices ao dividir segmento ou remover ponto", () => {
    const doc = documento();
    expect(addDart(doc, "frente", { segment: 0, t: 0.5, width: 1, depth: 100 }).dartId).toBeNull();
    expect(validateNotchesAndDarts({ ...doc.pieces[0]!, darts: [{ id: "D1", segment: 0, t: 0.5, width: 200, depth: 100 }] })).toHaveLength(1);

    let com = addNotch(doc, "frente", { segment: 2, t: 0.5 }).doc;
    com = addDart(com, "frente", { segment: 2, t: 0.5, width: 20, depth: 80 }).doc;
    const split = splitSegment(com, "frente", 1, 0.5).doc;
    expect(split.pieces[0]!.notches![0]!.segment).toBe(3);
    expect(split.pieces[0]!.darts![0]!.segment).toBe(3);

    const afterRemove = removePoint(split, "frente", "B");
    expect(validatePattern(afterRemove)).toEqual([]);
  });

  it("espelha piques e pences ao desdobrar na dobra ou gerar par espelhado", () => {
    let doc = documento();
    doc = addNotch(doc, "frente", { segment: 0, t: 0.3, count: 1 }).doc;
    doc = addDart(doc, "frente", { segment: 0, t: 0.6, width: 20, depth: 90 }).doc;
    doc.pieces[0] = { ...doc.pieces[0]!, fold: undefined, cutPair: true };
    const garment = garmentAtSize(doc, "M");
    const pair = garment.pieces.find((p) => p.id === `frente${PAIR_SUFFIX}`)!;
    expect(pair.notches).toHaveLength(1);
    expect(pair.darts).toHaveLength(1);
    expect(pair.notches![0]!.t).toBeCloseTo(0.7, 5);
    expect(pair.darts![0]!.t).toBeCloseTo(0.4, 5);
  });
});
