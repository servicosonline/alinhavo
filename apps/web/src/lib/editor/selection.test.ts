import { addRectPiece, emptyDocument } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { liveSelection, selectInBox, toggleSelection, type Selection } from "./selection";
import { lockAxis, snapDrag, snapTargets } from "./snap";

const a = addRectPiece(emptyDocument(), { name: "A", width: 100, height: 200, origin: { x: 0, y: 0 } });
const b = addRectPiece(a.doc, { name: "B", width: 100, height: 200, origin: { x: 300, y: 0 } });
const doc = b.doc;
const ids = Object.keys(doc.pieces[0]!.points);
const point = (i: number) => ({ kind: "point" as const, pieceId: a.pieceId, pointId: ids[i]! });

describe("escolher vários", () => {
  it("Shift põe e tira; sobrando um, volta à escolha simples", () => {
    const two = toggleSelection(point(0), point(1));
    expect(two).toMatchObject({ kind: "points", refs: [{ pointId: ids[0] }, { pointId: ids[1] }] });
    expect(toggleSelection(two, point(0))).toEqual(point(1));
    expect(toggleSelection(point(1), point(1))).toBeNull();
  });

  it("clicar na parte com pontos escolhidos não perde os pontos", () => {
    const two = toggleSelection(point(0), point(1));
    expect(toggleSelection(two, { kind: "piece", pieceId: a.pieceId })).toBe(two);
    expect(toggleSelection({ kind: "piece", pieceId: a.pieceId }, { kind: "piece", pieceId: b.pieceId })).toEqual({ kind: "pieces", ids: [a.pieceId, b.pieceId] });
  });

  it("o retângulo soma os pontos de dentro, em qualquer sentido de arrasto", () => {
    const sel = selectInBox(doc, null, { x: 150, y: 210 }, { x: -10, y: 190 });
    expect(sel).toMatchObject({ kind: "points" });
    expect(sel?.kind === "points" && sel.refs).toHaveLength(2);
    expect(selectInBox(doc, sel, { x: 1000, y: 1000 }, { x: 1100, y: 1100 })).toBe(sel);
  });

  it("some da escolha o que foi apagado", () => {
    const sel: Selection = { kind: "pieces", ids: [a.pieceId, b.pieceId] };
    expect(liveSelection(doc, sel)).toBe(sel);
    expect(liveSelection({ ...doc, pieces: [doc.pieces[1]!] }, sel)).toEqual({ kind: "piece", pieceId: b.pieceId });
    expect(liveSelection(doc, { kind: "point", pieceId: a.pieceId, pointId: "sumiu" })).toEqual({ kind: "piece", pieceId: a.pieceId });
    expect(liveSelection(doc, { kind: "piece", pieceId: "sumiu" })).toBeNull();
  });
});

describe("ímã", () => {
  it("encaixa na altura e no prumo exatos de outro ponto, com a guia", () => {
    const r = snapDrag({ x: 0, y: 0 }, { x: 98.4, y: 51.2 }, [{ x: 100.3, y: 400 }], 3);
    expect(r.delta).toEqual({ x: 100.3, y: 51 });
    expect(r.guides).toEqual([{ from: { x: 100.3, y: 400 }, to: { x: 100.3, y: 51 } }]);
  });

  it("longe de tudo anda em mm inteiros; com Shift o outro eixo não sai do lugar", () => {
    expect(snapDrag({ x: 0.4, y: 0.6 }, lockAxis({ x: 20.3, y: 4 }), [{ x: 500, y: 0.5 }], 3)).toEqual({ delta: { x: 21 - 0.4, y: 0 }, guides: [] });
  });

  it("não encaixa no próprio ponto que anda", () => {
    expect(snapTargets(doc, [{ pieceId: a.pieceId, pointId: ids[0]! }])).toHaveLength(7);
  });
});
