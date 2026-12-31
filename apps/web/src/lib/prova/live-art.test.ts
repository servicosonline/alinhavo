import { garmentArt, garmentDecals, meshPiece } from "@alinhavo/cloth";
import {
  addImageFinish, addPrint, alignPrint, applyShrinkage, duplicatePrint, emptyDocument, garmentAtSize, moveArea, movePoint, movePrint, movePrintLayer, printsOf, printSpot, printViews, removeFinish, renamePrint, resizePrint,
  rotatePrint, scalePrint, setFinishImage, setPrintHidden, turnPrint, type PatternDocument, type Piece,
} from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { keepSame } from "../same-value";
import { applyProvaAdjustment } from "./adjustment";
import { wornDocument } from "./cloth-state";
import { liveArt, onlyPrintsDiffer, withoutPrints } from "./live-art";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const area = { anchor: "A", offset: { x: 60, y: 120 }, width: 80, height: 50, rotation: 20 };

const piece = (id: string, extra: Partial<Piece> = {}): Piece => ({
  id,
  name: id,
  points: { A: { x: 0, y: 0 }, B: { x: 200, y: 0 }, C: { x: 240, y: 400 }, D: { x: 0, y: 400 } },
  start: "A",
  outline: ["B", "C", "D", "A"].map((to) => ({ kind: "line" as const, to })),
  seamAllowance: 10,
  ...extra,
});

/** Uma parte inteira, uma na dobra e uma em par: os três jeitos de a arte chegar à roupa. */
function bare(): PatternDocument {
  return { ...emptyDocument(["P", "M"], "M"), pieces: [piece("a"), piece("dobra", { fold: 3 }), piece("par", { cutPair: true })] };
}
function printed(): PatternDocument {
  let doc = bare();
  for (const id of ["a", "dobra", "par"]) doc = addImageFinish(doc, id, { kind: "estampa", ...area }, { data: PNG }).doc;
  return addImageFinish(doc, "a", { kind: "bordado", ...area }, { data: PNG }).doc;
}

/** O que o Worker manda para um molde. */
function sew(doc: PatternDocument, size: string) {
  const g = garmentAtSize(doc, size);
  const meshes = g.pieces.map((p) => meshPiece(p, { spacing: 30, mirror: g.foldLine[p.id] }));
  const offsets = new Map<string, number>();
  let n = 0;
  for (const m of meshes) {
    offsets.set(m.pieceId, n);
    n += m.positions.length / 2;
  }
  return { art: garmentArt(g.finishes, meshes, offsets), decals: garmentDecals(g.finishes, meshes, offsets) };
}

describe("o molde que o Worker costura", () => {
  it("perde as estampas e guarda os outros acabamentos", () => {
    const doc = printed();
    const sewn = withoutPrints(doc);
    expect(sewn.pieces.flatMap((p) => p.finishes?.map((f) => f.kind) ?? [])).toEqual(["bordado"]);
    expect(doc.pieces[0]!.finishes).toHaveLength(2);
    expect(withoutPrints(bare()).pieces[0]).not.toHaveProperty("finishes");
    expect(sew(sewn, "M").decals.map((d) => d.kind)).toEqual(["bordado"]);
  });

  it("não troca quando só a arte muda: a Prova não remonta e o Acabado fica", () => {
    const doc = printed();
    const id = doc.pieces[0]!.finishes![0]!.id;
    const state = { seen: withoutPrints(doc), kept: withoutPrints(doc) };
    for (const next of [moveArea(doc, "a", id, { x: 15, y: 0 }), removeFinish(doc, "a", id), addImageFinish(doc, "a", { kind: "estampa", ...area }, { data: PNG }).doc]) {
      expect(next).not.toBe(doc);
      expect(onlyPrintsDiffer(doc, next)).toBe(true);
      expect(keepSame(state, withoutPrints(next)).kept).toBe(state.kept);
    }
    // A primeira estampa e a última, numa parte que não tem mais nenhum acabamento.
    const first = addImageFinish(bare(), "par", { kind: "estampa", ...area }, { data: PNG });
    expect(onlyPrintsDiffer(bare(), first.doc)).toBe(true);
    expect(onlyPrintsDiffer(first.doc, removeFinish(first.doc, "par", first.finishId!))).toBe(true);
  });

  it("nada do modo Estampa faz a Prova recosturar", () => {
    const doc = printed();
    const view = printViews(doc, "M").find((v) => v.key === "a")!;
    const id = printsOf(view.source)[0]!.id;
    const spot = printSpot(view, id)!;
    const two = duplicatePrint(doc, view, id);
    const edits: PatternDocument[] = [
      addPrint(doc, view, spot, { data: "data:image/png;base64,AAAA" }, { name: "Nova" }).doc,
      movePrint(doc, view, id, { x: 9, y: 4 }),
      resizePrint(doc, view, id, 2, { x: 9, y: 4 }),
      rotatePrint(doc, view, id, { x: spot.center.x, y: 0 }, { x: 900, y: 80 }),
      turnPrint(doc, view, id),
      scalePrint(doc, view, id, "width", 60),
      alignPrint(doc, view, id, "meio"),
      two.doc,
      movePrintLayer(two.doc, "a", id, "cima"),
      setPrintHidden(doc, "a", id, true),
      renamePrint(doc, "a", id, "Peito"),
    ];
    for (const next of edits) {
      expect(next).not.toBe(doc);
      expect(onlyPrintsDiffer(doc, next)).toBe(true);
    }
  });

  it("pôr, trocar ou apagar uma arte de imagem nova também não troca: a imagem dela não vai ao Worker", () => {
    const doc = printed();
    const id = doc.pieces[0]!.finishes![0]!.id;
    const OUTRA = "data:image/png;base64,AAAA";
    const added = addImageFinish(doc, "a", { kind: "estampa", ...area }, { data: OUTRA });
    // Apagar deixa a imagem sem uso no documento até a limpeza do editor.
    for (const next of [added.doc, setFinishImage(doc, "a", id, { data: OUTRA }), removeFinish(added.doc, "a", added.finishId!)]) {
      expect(next.images).toHaveLength(2);
      expect(onlyPrintsDiffer(doc, next)).toBe(true);
    }
    // Num molde sem outra imagem, a primeira arte.
    expect(onlyPrintsDiffer(bare(), addImageFinish(bare(), "a", { kind: "estampa", ...area }, { data: PNG }).doc)).toBe(true);
    // A imagem do bordado vai: ela tem volume.
    expect(withoutPrints(doc).images).toHaveLength(1);
    expect(onlyPrintsDiffer(doc, setFinishImage(doc, "a", doc.pieces[0]!.finishes![1]!.id, { data: OUTRA }))).toBe(false);
  });

  it("troca quando o molde ou outro acabamento muda", () => {
    const doc = printed();
    expect(onlyPrintsDiffer(doc, movePoint(doc, "a", "C", { x: 250, y: 400 }))).toBe(false);
    expect(onlyPrintsDiffer(doc, moveArea(doc, "a", doc.pieces[0]!.finishes![1]!.id, { x: 5, y: 0 }))).toBe(false);
  });
});

describe("a arte que a tela põe na roupa costurada", () => {
  it.each(["P", "M"])("é a mesma que o Worker calcularia com as estampas (%s)", (size) => {
    const doc = printed();
    expect(liveArt(sew(withoutPrints(doc), size).art, doc, size)).toEqual(sew(doc, size).art);
  });

  it("também na peça lavada de um molde ampliado pelo encolhimento", () => {
    const { doc } = applyShrinkage(printed(), { warpPct: 5, weftPct: 3 }, "2026-12-22");
    const worn = wornDocument(doc, "lavada");
    expect(worn).not.toBe(doc);
    const live = liveArt(sew(withoutPrints(worn), "M").art, worn, "M");
    expect(live.prints.length).toBeGreaterThan(0);
    expect(live).toEqual(sew(worn, "M").art);
  });

  it("as estampas das outras roupas do look continuam", () => {
    const doc = printed();
    const { parts } = sew(withoutPrints(doc), "M").art;
    const other = { pieceId: "look1:frente", finishId: "A1", image: PNG, corners: [0, 1, 2, 3].map((x) => ({ x, y: 0 })) as never };
    expect(liveArt({ parts, prints: [other] }, doc, "M").prints.at(-1)).toBe(other);
  });
});

describe("o ajuste da Prova", () => {
  it("move a borda e deixa as estampas do molde como estavam", () => {
    const doc = printed();
    // Segmento 2 (C → D): a barra, longe do ponto em que a arte está presa.
    const r = applyProvaAdjustment(doc, { edges: [{ piece: "a", segment: 2 }], mm: 20 });
    expect(r.applied).toHaveLength(1);
    expect(r.doc.pieces[0]!.points).not.toEqual(doc.pieces[0]!.points);
    expect(r.doc.pieces.map((p) => p.finishes)).toEqual(doc.pieces.map((p) => p.finishes));
  });
});
