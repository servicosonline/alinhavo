import { addPrint, printViews } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { exampleDocument, EXAMPLES, exampleTee } from "../examples";
import { printSheet } from "./print-sheet";

const boxesOn = (views: ReturnType<typeof printViews>, aspect: number) => {
  const { places } = printSheet(views, aspect);
  return views.map((v) => {
    const at = places[v.key]!;
    return { x0: v.box.minX + at.x, x1: v.box.maxX + at.x, y0: v.box.minY + at.y, y1: v.box.maxY + at.y };
  });
};

describe("as peças no quadro do modo Estampa", () => {
  it.each(EXAMPLES.map((e) => e.id))("%s: nenhuma peça cobre outra, em quadro largo e em quadro de celular", (id) => {
    const views = printViews(exampleDocument(id), "M");
    for (const aspect of [2.4, 0.9, 0.5]) {
      const boxes = boxesOn(views, aspect);
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0).toBe(true)));
    }
  });

  it("quadro largo põe tudo numa fileira; estreito, em mais de uma", () => {
    const rows = (aspect: number) => new Set(boxesOn(printViews(exampleTee(), "M"), aspect).map((b) => b.y0)).size;
    expect(rows(3)).toBe(1);
    expect(rows(0.8)).toBeGreaterThan(1);
  });

  it("pôr arte não muda nenhuma peça de lugar", () => {
    const doc = exampleTee();
    const views = printViews(doc, "M");
    const next = addPrint(doc, views[0]!, { center: { x: 200, y: 600 }, width: 900, height: 900, rotation: 30 }, { data: "data:image/png;base64,iVBORw0KGgo=" }).doc;
    expect(printSheet(printViews(next, "M"), 1)).toEqual(printSheet(views, 1));
  });
});
