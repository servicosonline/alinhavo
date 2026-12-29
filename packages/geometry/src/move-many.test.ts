import { describe, expect, it } from "vitest";
import { calcaDoc, documento } from "./fixtures";
import { alignPoints, movePieces, movePoints, outwardAt, removePoints, setCurveLength } from "./move-many";
import { CURRENT_SCHEMA, segmentLengths, validatePattern, type PatternDocument, type Piece } from "./pattern";

const line = (to: string) => ({ kind: "line" as const, to });

/** Retângulo com o lado direito curvo (B → C, 800 mm de ponta a ponta). */
function parte(): Piece {
  return {
    id: "p",
    name: "Parte",
    points: { A: { x: 0, y: 0 }, B: { x: 200, y: 0 }, C: { x: 200, y: 800 }, D: { x: 0, y: 800 } },
    start: "A",
    outline: [line("B"), { kind: "cubic", c1: { x: 240, y: 260 }, c2: { x: 240, y: 530 }, to: "C" }, line("D"), line("A")],
    seamAllowance: 10,
    grainline: { from: { x: 100, y: 100 }, to: { x: 100, y: 700 } },
  };
}
const doc = (): PatternDocument => ({ schema: CURRENT_SCHEMA, unit: "mm", sizes: ["P", "M", "G"], baseSize: "M", pieces: [parte()], seams: [] });
const ref = (pointId: string) => ({ pieceId: "p", pointId });

describe("mover vários pontos e partes", () => {
  it("anda junto, com as alças do ponto, e deixa o resto parado", () => {
    const p = movePoints(doc(), [ref("C"), ref("D")], { x: 0, y: 15 }).pieces[0]!;
    expect(p.points).toEqual({ A: { x: 0, y: 0 }, B: { x: 200, y: 0 }, C: { x: 200, y: 815 }, D: { x: 0, y: 815 } });
    expect(p.outline[1]).toMatchObject({ c1: { x: 240, y: 260 }, c2: { x: 240, y: 545 } });
    expect(p.grainline).toEqual(parte().grainline);
  });

  it("com todos os pontos, anda a parte inteira, com o fio", () => {
    const p = movePoints(doc(), ["A", "B", "C", "D"].map(ref), { x: 10, y: 0 }).pieces[0]!;
    expect(p.grainline!.from.x).toBe(110);
    expect(p.outline[1]).toMatchObject({ c1: { x: 250, y: 260 }, c2: { x: 250, y: 530 } });
  });

  it("ponto repetido anda uma vez só, e ponto que não existe não atrapalha", () => {
    expect(movePoints(doc(), [ref("C"), ref("C"), ref("zz")], { x: 5, y: 0 }).pieces[0]!.points.C).toEqual({ x: 205, y: 800 });
    const d = doc();
    expect(movePoints(d, [ref("zz")], { x: 5, y: 0 })).toBe(d);
  });

  it("move só as partes pedidas, e ida e volta não muda nada", () => {
    const d = calcaDoc();
    const ids = d.pieces.map((p) => p.id);
    const moved = movePieces(d, [ids[0]!, ids[0]!], { x: 30, y: -20 });
    expect(moved.pieces[1]).toBe(d.pieces[1]);
    expect(movePieces(moved, [ids[0]!], { x: -30, y: 20 }).pieces[0]!.points).toEqual(d.pieces[0]!.points);
  });

  it("alinha pelo primeiro e não apaga além de 3 pontos", () => {
    const p = alignPoints(movePoints(doc(), [ref("C")], { x: 0, y: 12 }), [ref("D"), ref("C")], "horizontal").pieces[0]!;
    expect(p.points.C).toEqual({ x: 200, y: 800 });
    const left = removePoints(doc(), ["A", "B", "C"].map(ref));
    expect(Object.keys(left.pieces[0]!.points)).toHaveLength(3);
    expect(validatePattern(left)).toEqual([]);
  });
});

describe("para fora", () => {
  it("nos cantos sai na diagonal, nos dois sentidos de desenho", () => {
    const quadrado: Piece = { ...parte(), outline: [line("B"), line("C"), line("D"), line("A")] };
    const inverso: Piece = { ...quadrado, outline: [line("D"), line("C"), line("B"), line("A")] };
    for (const p of [quadrado, inverso]) {
      const d = outwardAt(p, "C")!;
      expect(d.x).toBeCloseTo(Math.SQRT1_2);
      expect(d.y).toBeCloseTo(Math.SQRT1_2);
    }
  });
});

describe("comprimento exato na curva", () => {
  const len = (d: PatternDocument) => segmentLengths(d.pieces[0]!)[1]!;

  it.each([801, 815, 825])("pelas alças, chega a %d mm com as pontas paradas", (mm) => {
    const r = setCurveLength(doc(), "p", 1, mm, "pontas");
    expect(r.error).toBeNull();
    expect(Math.abs(len(r.doc) - mm)).toBeLessThan(0.1);
    expect(r.doc.pieces[0]!.points).toEqual(parte().points);
  });

  it.each([400, 790, 1200])("pelo ponto final, chega a %d mm com o mesmo desenho", (mm) => {
    const r = setCurveLength(doc(), "p", 1, mm, "formato");
    expect(r.error).toBeNull();
    expect(Math.abs(len(r.doc) - mm)).toBeLessThan(0.2);
    expect(r.doc.pieces[0]!.points.B).toEqual({ x: 200, y: 0 });
    expect(validatePattern(r.doc)).toEqual([]);
  });

  it("recusa, com o motivo, o que não dá e não mexe no molde", () => {
    const d = doc();
    expect(setCurveLength(d, "p", 1, 700, "pontas")).toMatchObject({ doc: d, error: expect.stringContaining("Mais curto") });
    expect(setCurveLength(d, "p", 1, 3000, "pontas")).toMatchObject({ doc: d, error: expect.stringContaining("rasa") });
    expect(setCurveLength(d, "p", 0, 300, "pontas").error).toContain("curvo");
    expect(setCurveLength(documento(), "nada", 0, 300, "formato").error).not.toBeNull();
  });
});
