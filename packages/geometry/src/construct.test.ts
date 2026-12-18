import { describe, expect, it } from "vitest";
import { duplicatePiece, mirrorPiece, outlineMeasure, straightMeasure } from "./construct";
import { addFinish } from "./finishes";
import { documento, saiaCurva, saiaReta } from "./fixtures";
import { holeShapes } from "./internal";
import { notchMarks } from "./notches-darts";
import { flattenOutline, pieceAtSize, segmentLengths, validatePattern, type PatternDocument, type Piece } from "./pattern";
import { signedArea } from "./polygon";
import { seamIssuesAcrossSizes } from "./seams";

/** Frente e costas da saia com a lateral costurada, piques, acabamentos e um furo. */
function saia(): PatternDocument {
  const frente: Piece = {
    ...saiaCurva(),
    notches: [{ id: "n1", segment: 1, t: 0.3, label: "quadril", pairOf: { piece: "costas", notch: "n1" } }],
    darts: [{ id: "d1", segment: 0, t: 0.5, width: 20, depth: 100 }],
    holes: [{ id: "h1", anchor: "B", offset: { x: -40, y: 90 }, diameter: 3 }],
    placement: { side: "frente", anchor: "cintura", offset: 0, leg: "esquerda" },
    grainline: { from: { x: 100, y: 100 }, to: { x: 100, y: 500 } },
  };
  const costas: Piece = { ...saiaCurva(), id: "costas", name: "Costas", notches: [{ id: "n1", segment: 1, t: 0.3, pairOf: { piece: "frente", notch: "n1" } }] };
  const doc = documento([frente, costas]);
  doc.seams = [{ id: "s1", a: { piece: "frente", segment: 1 }, b: { piece: "costas", segment: 1 }, direction: "same", ease: 0, tolerance: 0.5 }];
  const withZip = addFinish(doc, "frente", { kind: "ziper", segment: 3, from: 0.1, to: 0.4 });
  return addFinish(withZip.doc, "frente", { kind: "etiqueta", anchor: "A", offset: { x: 50, y: 30 }, width: 40, height: 20, rotation: 15, text: "100% algodão" }).doc;
}

const frenteDe = (d: PatternDocument) => d.pieces.find((p) => p.id === "frente")!;

describe("duplicar parte", () => {
  it("copia tudo ao lado, com id novo, sem costuras e sem o vínculo dos piques", () => {
    const doc = saia();
    const r = duplicatePiece(doc, "frente");
    expect(r.pieceId).toBe("frente-copia");
    const copy = r.doc.pieces.find((p) => p.id === r.pieceId)!;
    expect(copy.name).toBe("Frente (cópia)");
    expect(copy.points.A).toEqual({ x: 280, y: 0 }); // a parte mais à direita vai a 230 (a curva), + 50
    expect(copy.notches?.[0]?.pairOf).toBeUndefined();
    expect(copy.finishes).toEqual(frenteDe(doc).finishes);
    expect(r.doc.seams).toEqual(doc.seams);
    expect(validatePattern(r.doc)).toEqual([]);
    expect(duplicatePiece(r.doc, "frente").pieceId).toBe("frente-copia2");
    // A original não mudou.
    expect(frenteDe(r.doc)).toBe(frenteDe(doc));
  });

  it("ignora parte que não existe", () => {
    const doc = saia();
    expect(duplicatePiece(doc, "x")).toEqual({ doc, pieceId: null });
  });
});

describe("espelhar parte", () => {
  it("o molde continua válido e não vira do avesso", () => {
    const doc = saia();
    for (const axis of ["vertical", "horizontal"] as const) {
      const m = mirrorPiece(doc, "frente", axis);
      expect(validatePattern(m)).toEqual([]);
      const area = (d: PatternDocument) => signedArea(flattenOutline(frenteDe(d)).polygon);
      expect(Math.sign(area(m))).toBe(Math.sign(area(doc)));
      expect(Math.abs(area(m))).toBeCloseTo(Math.abs(area(doc)), 0);
    }
  });

  it("espelhar duas vezes volta ao molde de antes", () => {
    const doc = saia();
    for (const axis of ["vertical", "horizontal"] as const) {
      expect(mirrorPiece(mirrorPiece(doc, "frente", axis), "frente", axis)).toEqual(doc);
    }
  });

  it("os segmentos andam ao contrário, com as margens, a costura e os comprimentos", () => {
    const doc = saia();
    const m = mirrorPiece(doc, "frente");
    const before = segmentLengths(frenteDe(doc));
    const after = segmentLengths(frenteDe(m));
    expect(after.map((l) => Math.round(l))).toEqual([...before].reverse().map((l) => Math.round(l)));
    expect(frenteDe(m).seamAllowanceByEdge).toEqual({ 1: 30 }); // a barra (2) vira o 1
    expect(m.seams[0]).toMatchObject({ a: { piece: "frente", segment: 2 }, direction: "opposite", ease: 0, tolerance: 0.5 });
    // A costura continua fechando em todos os tamanhos.
    expect(seamIssuesAcrossSizes(m)).toEqual(seamIssuesAcrossSizes(doc));
  });

  it("piques, pences, zíper e etiqueta ficam no lugar espelhado", () => {
    const doc = saia();
    const m = mirrorPiece(doc, "frente");
    const cx = 115; // meio da caixa (0 a 230)
    const tick = (d: PatternDocument) => notchMarks(frenteDe(d))[0]!.ticks[0]![0];
    const a = tick(doc);
    const b = tick(m);
    expect(b.x).toBeCloseTo(2 * cx - a.x, 0);
    expect(b.y).toBeCloseTo(a.y, 0);
    const f = frenteDe(m);
    expect(f.darts?.[0]).toMatchObject({ segment: 3, t: 0.5 });
    expect(f.finishes?.find((x) => x.kind === "ziper")).toMatchObject({ segment: 0, from: 0.6, to: 0.9 });
    expect(f.finishes?.find((x) => x.kind === "etiqueta")).toMatchObject({ anchor: "A", offset: { x: -50, y: 30 }, rotation: -15 });
    expect(holeShapes(f)[0]!.center.x).toBeCloseTo(2 * cx - holeShapes(frenteDe(doc))[0]!.center.x, 6);
    expect(f.placement).toEqual({ side: "frente", anchor: "cintura", offset: 0, leg: "direita" });
  });

  it("pela reta de um segmento: ele fica no lugar e o resto passa para o outro lado", () => {
    const doc = saia();
    // O centro da frente (segmento 3, D → A, em x = 0) é reto: espelhar por ele leva a parte para x ≤ 0.
    const m = mirrorPiece(doc, "frente", { segment: 3 });
    const f = frenteDe(m);
    expect(validatePattern(m)).toEqual([]);
    expect(f.points.A).toEqual({ x: 0, y: 0 });
    expect(f.points.D).toEqual({ x: 0, y: 600 });
    expect(f.points.B).toEqual({ x: -200, y: 0 });
    expect(f.placement?.leg).toBe("esquerda"); // só o eixo vertical troca o lado do corpo
    expect(f.finishes?.find((x) => x.kind === "etiqueta")).toMatchObject({ offset: { x: -50, y: 30 }, rotation: -15 });
    expect(mirrorPiece(m, "frente", { segment: 0 })).toEqual(doc);
    // Segmento inclinado (o 0 vira o 3 depois de espelhar): duas vezes volta ao lugar, a menos do arredondamento.
    const tilted = documento([{ ...saiaReta(), points: { A: { x: 0, y: 0 }, B: { x: 200, y: 50 }, C: { x: 200, y: 800 }, D: { x: 0, y: 800 } } }]);
    const back = mirrorPiece(mirrorPiece(tilted, "frente", { segment: 0 }), "frente", { segment: 3 }).pieces[0]!;
    for (const [k, p] of Object.entries(tilted.pieces[0]!.points)) {
      expect(back.points[k]!.x).toBeCloseTo(p.x, 0);
      expect(back.points[k]!.y).toBeCloseTo(p.y, 0);
    }
    // Curva não é eixo.
    expect(mirrorPiece(doc, "frente", { segment: 1 })).toBe(doc);
  });

  it("a gradação espelha junto", () => {
    const doc = documento([saiaReta()]);
    const m = mirrorPiece(doc, "frente");
    const g = pieceAtSize(m.pieces[0]!, "G");
    // B (200, 0) anda x+10 no G; espelhado pelo meio (100), fica em 0 e anda x−10.
    expect(g.points.B).toEqual({ x: -10, y: 0 });
  });
});

describe("medir", () => {
  it("em linha reta, com ΔX e ΔY", () => {
    expect(straightMeasure({ x: 0, y: 0 }, { x: 30, y: -40 })).toEqual({ distance: 50, dx: 30, dy: 40 });
  });

  it("pelo contorno, nos dois caminhos", () => {
    const p = saiaReta();
    expect(outlineMeasure(p, "A", "C")).toEqual({ forward: 800, backward: 800 });
    expect(outlineMeasure(p, "A", "B")).toEqual({ forward: 200, backward: 1400 });
    expect(outlineMeasure(p, "D", "B")).toEqual({ forward: 800, backward: 800 });
    expect(outlineMeasure(p, "A", "A")).toBeNull();
    expect(outlineMeasure(p, "A", "Z")).toBeNull();
  });

  it("curva medida pela curva, no tamanho pedido", () => {
    const p = saiaCurva();
    const r = outlineMeasure(p, "B", "C")!;
    expect(r.forward).toBeGreaterThan(600);
    const g = outlineMeasure(pieceAtSize(p, "G"), "A", "B")!;
    expect(g.forward).toBe(210);
  });
});
