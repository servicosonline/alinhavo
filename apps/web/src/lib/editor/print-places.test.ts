import { addPrint, copyToOpposite, flattenOutline, garmentAtSize, printPlaces, printSpot, printsOf, printViews, sendPrintTo, spotCorners, validatePattern, type PatternDocument, type Point, type PrintPlaceId } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { exampleDocument, EXAMPLES, exampleTee, type ExampleId } from "../examples";

const ART = { data: "data:image/png;base64,iVBORw0KGgo=" };
const SQUARE = 1;
const BAND = 5;
const pointInPolygon = (p: Point, poly: readonly Point[]) => poly.reduce((inside, a, i) => {
  const b = poly[(i + 1) % poly.length]!;
  return a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x) ? !inside : inside;
}, false);
const ids = (id: ExampleId) => printPlaces(exampleDocument(id), SQUARE).map((p) => p.id);
const place = (doc: PatternDocument, id: PrintPlaceId, aspect = SQUARE) => printPlaces(doc, aspect).find((p) => p.id === id)!;
const put = (doc: PatternDocument, id: PrintPlaceId, aspect = SQUARE) => {
  const p = place(doc, id, aspect);
  return { ...addPrint(doc, p.view, p.spot, ART, { pairMode: p.pairMode }), view: p.view };
};

describe("os lugares prontos nos moldes de exemplo", () => {
  it("a camiseta tem todos; o molde sem a peça não oferece o lugar", () => {
    const all: PrintPlaceId[] = ["peito", "logo-peito", "barra-frente", "costas", "nuca", "manga-direita", "manga-esquerda"];
    expect(ids("camiseta")).toEqual(all);
    expect(ids("blusa-manga")).toEqual(all);
    expect(ids("vestido")).toEqual(all.slice(0, 5));
    expect(ids("blusa")).toEqual(all.slice(0, 5));
    expect(ids("manga")).toEqual(["manga-direita", "manga-esquerda"]);
    expect(ids("saia")).toEqual(["barra-frente"]);
    expect(ids("calca")).toEqual(["barra-frente"]);
  });

  it.each(EXAMPLES.map((e) => e.id))("%s: a arte cai dentro da peça em todos os tamanhos (a faixa só passa dos lados)", (example) => {
    const doc = exampleDocument(example);
    for (const { id, view, spot, pairMode } of printPlaces(doc, SQUARE)) {
      const r = addPrint(doc, view, spot, ART, { pairMode });
      expect(r.finishId, id).not.toBeNull();
      expect(validatePattern(r.doc), id).toEqual([]);
      for (const size of doc.sizes) {
        const seen = printViews(r.doc, size).find((v) => v.key === view.key)!;
        const polygon = flattenOutline(seen.piece, 0.5).polygon;
        const at = printSpot(seen, r.finishId!)!;
        for (const p of [at.center, ...spotCorners(at)]) expect(pointInPolygon(p, polygon), `${id} no ${size}`).toBe(true);
      }
    }
  });
});

describe("a camiseta do vídeo", () => {
  it("o logo fica no peito esquerdo de quem veste, à direita de quem olha", () => {
    const { doc, finishId, view } = put(exampleTee(), "logo-peito");
    const spot = printSpot(printViews(doc, "M").find((v) => v.key === view.key)!, finishId!)!;
    expect(spot.center.x - view.centerX).toBe(100);
  });

  it("cada manga recebe a sua arte, só nela", () => {
    const right = put(exampleTee(), "manga-direita");
    const both = put(right.doc, "manga-esquerda");
    const worn = garmentAtSize(both.doc, "M");
    const arms = worn.finishes.map((f) => [f.finishId, worn.pieces.find((p) => p.id === f.piece)!.placement!.arm]);
    expect(arms.sort()).toEqual([[right.finishId, "direita"], [both.finishId, "esquerda"]].sort());
  });

  it("a faixa cobre a barra em todos os tamanhos e continua nas costas na mesma altura", () => {
    const front = put(exampleTee(), "barra-frente", BAND);
    const view = printViews(front.doc, "M").find((v) => v.key === front.view.key)!;
    const back = copyToOpposite(front.doc, view, front.finishId!);
    expect(back.view!.pieceId).toBe("camiseta-costas");
    expect(back.doc.images).toHaveLength(1);
    for (const size of front.doc.sizes) {
      const gap = [
        [front.view.key, front.finishId!],
        [back.view!.key, back.finishId!],
      ].map(([key, id]) => {
        const v = printViews(back.doc, size).find((x) => x.key === key)!;
        const spot = printSpot(v, id!)!;
        // A altura no centro: a barra é curva, e no centro ela é a ponta da dobra.
        const fold = v.source.outline[v.source.fold!]!.to;
        const from = v.source.fold === 0 ? v.source.start : v.source.outline[v.source.fold! - 1]!.to;
        return Math.max(v.source.points[fold]!.y, v.source.points[from]!.y) - spot.center.y;
      });
      expect(gap[0]).toBeCloseTo(gap[1]!, 6);
    }
    expect(printSpot(view, front.finishId!)!.height).toBeGreaterThanOrEqual(100);
  });

  it("mandar a arte para outro lugar guarda a proporção e a tira de onde estava", () => {
    const chest = put(exampleTee(), "peito", 2);
    const arm = sendPrintTo(chest.doc, "camiseta-frente", chest.finishId!, "manga-direita");
    expect(arm.view!.key).toBe("camiseta-manga~par");
    expect(printsOf(arm.doc.pieces.find((p) => p.id === "camiseta-frente"))).toEqual([]);
    expect(garmentAtSize(arm.doc, "M").finishes.map((f) => f.piece)).toEqual(["camiseta-manga~par"]);
    const other = sendPrintTo(arm.doc, "camiseta-manga", arm.finishId, "manga-esquerda");
    expect(garmentAtSize(other.doc, "M").finishes.map((f) => f.piece)).toEqual(["camiseta-manga"]);
    const [print] = printsOf(other.doc.pieces.find((p) => p.id === "camiseta-manga"));
    expect(print!.width / print!.height).toBe(2);
  });
});
