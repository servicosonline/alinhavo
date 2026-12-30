import { describe, expect, it } from "vitest";
import { finishArea, moveArea, pieceCenterX, resizeArea, rotateArea } from "./area-edit";
import { addFinish, areaCorners, type NewFinish } from "./finishes";
import { documento } from "./fixtures";
import { validatePattern, type PatternDocument } from "./pattern";

const art = (over: object = {}): NewFinish =>
  ({ kind: "estampa", anchor: "A", offset: { x: 100, y: 200 }, width: 120, height: 80, rotation: 0, imageId: "arte", ...over }) as NewFinish;
const setup = (over: object = {}) => {
  const { doc, finishId } = addFinish({ ...documento(), images: [{ id: "arte", data: "data:image/png;base64,iVBORw0KGgo=" }] }, "frente", art(over));
  return { doc, id: finishId! };
};
const area = (doc: PatternDocument, id: string) => finishArea(doc.pieces[0], id)!;
const corners = (doc: PatternDocument, id: string) => areaCorners(doc.pieces[0]!, area(doc, id)).corners;

describe("mover a arte", () => {
  it("anda em mm inteiros e não mexe no resto do molde", () => {
    const { doc, id } = setup();
    const next = moveArea(doc, "frente", id, { x: 12.4, y: -30.6 });
    expect(area(next, id).offset).toEqual({ x: 112, y: 169 });
    expect(next.pieces[0]!.points).toEqual(doc.pieces[0]!.points);
    expect(validatePattern(next)).toEqual([]);
  });

  it("encaixa no meio da parte só quando passa perto", () => {
    const { doc, id } = setup();
    const piece = doc.pieces[0]!;
    const to = pieceCenterX(piece) - piece.points.A!.x;
    const near = moveArea(doc, "frente", id, { x: to - 100 + 3, y: 0 }, 5);
    expect(area(near, id).offset.x).toBeCloseTo(to, 6);
    const far = moveArea(doc, "frente", id, { x: to - 100 + 8, y: 0 }, 5);
    expect(area(far, id).offset.x).toBeCloseTo(to + 8, 0);
  });

  it("o meio da parte na dobra é a dobra", () => {
    const { doc } = setup();
    const piece = doc.pieces[0]!;
    const upright = piece.outline.findIndex((s, i) => piece.points[i === 0 ? piece.start : piece.outline[i - 1]!.to]!.x === piece.points[s.to]!.x);
    expect(pieceCenterX({ ...piece, fold: upright })).toBe(piece.points[piece.outline[upright]!.to]!.x);
  });

  it("longe demais para no limite, em vez de voltar ao começo", () => {
    const { doc, id } = setup();
    expect(area(moveArea(doc, "frente", id, { x: 9000, y: 0 }), id).offset.x).toBe(2000);
  });
});

describe("redimensionar pelo canto", () => {
  it.each([0, 1, 2, 3] as const)("canto %i: proporção e canto oposto ficam, também girada", (c) => {
    for (const rotation of [0, 30, -135]) {
      const { doc, id } = setup({ rotation });
      const before = corners(doc, id);
      const fixed = before[(c + 2) % 4]!;
      const next = resizeArea(doc, "frente", id, c, { x: (before[c].x - fixed.x) / 2, y: (before[c].y - fixed.y) / 2 });
      expect(area(next, id).width).toBeCloseTo(180, 6);
      expect(area(next, id).height).toBeCloseTo(120, 6);
      expect(corners(next, id)[(c + 2) % 4]!.x).toBeCloseTo(fixed.x, 6);
      expect(corners(next, id)[(c + 2) % 4]!.y).toBeCloseTo(fixed.y, 6);
    }
  });

  it("para no menor e no maior lado, com a proporção", () => {
    const { doc, id } = setup();
    const small = area(resizeArea(doc, "frente", id, 2, { x: -900, y: -900 }), id);
    expect(small.height).toBeCloseTo(5, 6);
    expect(small.width).toBeCloseTo(7.5, 6);
    const big = area(resizeArea(doc, "frente", id, 2, { x: 9000, y: 9000 }), id);
    expect(big.width).toBeCloseTo(1000, 6);
    expect(big.height).toBeCloseTo(1000 / 1.5, 6);
  });
});

describe("girar", () => {
  const turn = (rotation: number, deg: number) => {
    const { doc, id } = setup({ rotation });
    const { center } = areaCorners(doc.pieces[0]!, area(doc, id));
    const r = (deg * Math.PI) / 180;
    return area(rotateArea(doc, "frente", id, { x: center.x + 50, y: center.y }, { x: center.x + 50 * Math.cos(r), y: center.y + 50 * Math.sin(r) }), id).rotation;
  };
  it("acompanha o mouse em graus inteiros e encaixa a cada 45", () => {
    expect(turn(0, 20.3)).toBe(20);
    expect(turn(0, 43)).toBe(45);
    expect(turn(10, -12)).toBe(0);
  });
  it("fica entre −180 e 180", () => {
    expect(turn(170, 40)).toBe(-150);
    expect(turn(-170, -40)).toBe(150);
    expect(turn(90, 89)).toBe(180);
  });
});

it("acabamento que não é de área não muda", () => {
  const { doc, finishId } = addFinish(documento(), "frente", { kind: "pesponto", segment: 2, distance: 10, rows: 1 });
  expect(moveArea(doc, "frente", finishId!, { x: 5, y: 5 })).toBe(doc);
  expect(rotateArea(doc, "frente", "nada", { x: 0, y: 0 }, { x: 5, y: 5 })).toBe(doc);
});
