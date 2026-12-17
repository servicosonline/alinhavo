import { describe, expect, it } from "vitest";
import { parallelPiece } from "./construct";
import { removePoint } from "./edit";
import { documento, saiaCurva, saiaReta } from "./fixtures";
import { holeShapes, internalLineShapes } from "./internal";
import {
  addHole,
  addInternalLine,
  addParallelLine,
  anchorAt,
  HOLE_DIAMETER_DEFAULT,
  removeHole,
  removeInternalLine,
  setHoleDiameter,
  setInternalLineLabel,
} from "./internal-edit";
import { pieceAtSize, segmentLengths, validatePattern } from "./pattern";
import { cubicPoint } from "./bezier";

const frente = (d: ReturnType<typeof documento>) => d.pieces.find((p) => p.id === "frente")!;

describe("linhas internas e furos no editor", () => {
  it("prende a posição ao ponto mais perto", () => {
    expect(anchorAt(saiaReta(), { x: 30, y: 40 })).toEqual({ anchor: "A", offset: { x: 30, y: 40 } });
    expect(anchorAt(saiaReta(), { x: 190, y: 590 })).toEqual({ anchor: "C", offset: { x: -10, y: -10 } });
  });

  it("acrescenta, renomeia e apaga uma linha", () => {
    const doc = documento([saiaReta()]);
    const r = addInternalLine(doc, "frente", { from: { anchor: "A", offset: { x: 20, y: 100 } }, to: { anchor: "B", offset: { x: -20, y: 100 } }, label: " bolso " });
    expect(r.lineId).toBe("L1");
    expect(validatePattern(r.doc)).toEqual([]);
    expect(frente(r.doc).lines).toEqual([{ id: "L1", from: { anchor: "A", offset: { x: 20, y: 100 } }, to: { anchor: "B", offset: { x: -20, y: 100 } }, label: "bolso" }]);
    const semNome = setInternalLineLabel(r.doc, "frente", "L1", "  ");
    expect(frente(semNome).lines![0]!.label).toBeUndefined();
    expect(frente(removeInternalLine(r.doc, "frente", "L1")).lines).toBeUndefined();
    // Linha de comprimento zero não entra.
    expect(addInternalLine(doc, "frente", { from: { anchor: "A", offset: { x: 0, y: 0 } }, to: { anchor: "A", offset: { x: 0, y: 0 } } }).lineId).toBeNull();
  });

  it("acrescenta, muda e apaga um furo, com o diâmetro nos limites", () => {
    const doc = documento([saiaReta()]);
    const r = addHole(doc, "frente", { anchor: "C", offset: { x: -50, y: -100 } });
    expect(frente(r.doc).holes).toEqual([{ id: "F1", anchor: "C", offset: { x: -50, y: -100 }, diameter: HOLE_DIAMETER_DEFAULT }]);
    expect(frente(setHoleDiameter(r.doc, "frente", "F1", 200)).holes![0]!.diameter).toBe(50);
    expect(frente(setHoleDiameter(r.doc, "frente", "F1", 0)).holes![0]!.diameter).toBe(1);
    expect(frente(removeHole(r.doc, "frente", "F1")).holes).toBeUndefined();
    // Apagar o ponto leva o furo junto.
    expect(frente(removePoint(r.doc, "frente", "C")).holes).toBeUndefined();
  });
});

describe("paralela", () => {
  it("de um segmento reto: linha a d mm para dentro, presa às pontas e graduada com elas", () => {
    const doc = documento([saiaReta()]);
    // Cintura (A → B, y = 0): 4 cm para dentro = y 40.
    const r = addParallelLine(doc, "frente", 0, 40, "cós");
    const [l] = internalLineShapes(frente(r.doc));
    expect(l).toMatchObject({ from: { x: 0, y: 40 }, to: { x: 200, y: 40 }, label: "cós" });
    const [g] = internalLineShapes(pieceAtSize(frente(r.doc), "G"));
    expect(g!.to).toEqual({ x: 210, y: 40 }); // B anda x+10 no G
    // Negativo vai para fora.
    expect(internalLineShapes(frente(addParallelLine(doc, "frente", 0, -10).doc))[0]!.from).toEqual({ x: 0, y: -10 });
    expect(addParallelLine(doc, "frente", 0, 0).lineId).toBeNull();
    expect(addParallelLine(doc, "frente", 9, 10).lineId).toBeNull();
  });

  it("de uma curva: a distância fica perto do pedido ao longo dela", () => {
    const doc = documento([saiaCurva()]);
    const r = addParallelLine(doc, "frente", 1, 20); // lateral curva, B → C
    const [l] = internalLineShapes(frente(r.doc));
    const p = frente(doc);
    const seg = p.outline[1]!;
    if (seg.kind !== "cubic") throw new Error("esperava curva");
    const contorno = { p0: p.points.B!, c1: seg.c1, c2: seg.c2, p3: p.points.C! };
    const paralela = { p0: l!.from, c1: l!.c1!, c2: l!.c2!, p3: l!.to };
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const q = cubicPoint(paralela, t);
      let best = Infinity;
      for (let k = 0; k <= 400; k++) {
        const c = cubicPoint(contorno, k / 400);
        best = Math.min(best, Math.hypot(q.x - c.x, q.y - c.y));
      }
      expect(Math.abs(best - 20)).toBeLessThan(2);
    }
  });

  it("da parte inteira: parte nova afastada, com a gradação e a dobra no lugar", () => {
    const doc = documento([{ ...saiaReta(), fold: 3 }]);
    const r = parallelPiece(doc, "frente", 10, "Forro");
    expect(r.pieceId).toBe("frente-paralela");
    expect(validatePattern(r.doc)).toEqual([]);
    const nova = r.doc.pieces[1]!;
    expect(nova.name).toBe("Forro");
    expect(nova.fold).toBe(3);
    // Para fora 10 mm em cima, na lateral e embaixo; a dobra (x = 0) não sai do lugar.
    const len = segmentLengths(nova);
    expect(len[0]).toBeCloseTo(210, 6); // cintura: 200 + 10 (só a lateral se afasta)
    expect(len[1]).toBeCloseTo(620, 6); // lateral: 600 + 10 + 10
    expect(len[3]).toBeCloseTo(620, 6); // dobra: 600 + 20, no mesmo x
    expect(nova.points.A!.x).toBe(nova.points.D!.x);
    expect(nova.grading).toEqual(frente(doc).grading);
    expect(nova.placement).toBeUndefined();
    // Fica à direita de todas as partes.
    expect(Math.min(...Object.values(nova.points).map((p) => p.x))).toBeGreaterThanOrEqual(250);
    // Para dentro.
    const dentro = parallelPiece(doc, "frente", -10).doc.pieces[1]!;
    expect(segmentLengths(dentro)[1]).toBeCloseTo(580, 6);
  });

  it("uma curva afastada continua curva e mais longa (para fora)", () => {
    const doc = documento([saiaCurva()]);
    const nova = parallelPiece(doc, "frente", 15).doc.pieces[1]!;
    expect(validatePattern({ ...doc, pieces: [nova] })).toEqual([]);
    expect(nova.outline[1]!.kind).toBe("cubic");
    expect(segmentLengths(nova)[1]!).toBeGreaterThan(segmentLengths(frente(doc))[1]!);
  });
});

describe("furos e linhas na peça", () => {
  it("o desenho dos furos sai do ponto mais o deslocamento", () => {
    const doc = addHole(documento([saiaReta()]), "frente", { anchor: "B", offset: { x: -10, y: 10 } }, 3).doc;
    expect(holeShapes(frente(doc))).toEqual([{ id: "F1", center: { x: 190, y: 10 }, diameter: 3 }]);
  });
});
