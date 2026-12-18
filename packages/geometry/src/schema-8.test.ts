import { describe, expect, it } from "vitest";
import { applyShrinkageCompensation, movePoint, removePoint, splitSegment, translatePiece } from "./edit";
import { garmentAtSize, pairCopy, unfoldPiece } from "./unfold";
import { documento, saiaCurva, saiaReta } from "./fixtures";
import { holeShapes, internalLineShapes, type Hole, type InternalLine } from "./internal";
import { migratePattern, pieceAtSize, validatePattern, type PatternDocument, type Piece } from "./pattern";

/** Linha do bolso: de B (cintura na lateral) para dentro, até D (barra no centro), curva. */
const bolso: InternalLine = {
  id: "l1",
  from: { anchor: "B", offset: { x: -40, y: 80 } },
  to: { anchor: "A", offset: { x: 60, y: 120 } },
  c1: { x: -10, y: 30 },
  c2: { x: 20, y: -10 },
  label: "bolso",
};
/** Furo da ponta da pence, preso a C (barra na lateral). */
const furo: Hole = { id: "h1", anchor: "C", offset: { x: -50, y: -400 }, diameter: 3 };

function comInternos(over: Partial<Piece> = {}): PatternDocument {
  return documento([{ ...saiaReta(), lines: [bolso], holes: [furo], ...over }]);
}

describe("formato 8", () => {
  it("documento do formato 7 sobe para o 8 sem mudar nada além do número", () => {
    const v7 = { ...documento(), schema: 7 };
    expect(migratePattern(v7)).toEqual({ ...v7, schema: 8 });
    expect(migratePattern({ ...documento(), schema: 7, seams: undefined })).toBeNull();
  });

  it("aceita linhas internas, furos, embebimento, tolerância, vínculo de pique e encolhimento", () => {
    const doc = comInternos({ notches: [{ id: "n1", segment: 1, t: 0.5, pairOf: { piece: "costas", notch: "n9" } }] });
    const costas: Piece = { ...saiaReta(), id: "costas", name: "Costas", notches: [{ id: "n9", segment: 1, t: 0.5, pairOf: { piece: "frente", notch: "n1" } }] };
    doc.pieces.push(costas);
    doc.seams = [{ id: "s1", a: { piece: "frente", segment: 1 }, b: { piece: "costas", segment: 1 }, direction: "opposite", ease: 15, tolerance: 2 }];
    doc.shrinkage = { warpPct: 3, weftPct: 5, fabricId: "tecido-1", appliedAt: "2026-12-16T20:00:00.000Z" };
    expect(validatePattern(doc)).toEqual([]);
  });

  it("um vínculo de pique cujo pique sumiu não trava o molde", () => {
    const doc = documento([{ ...saiaReta(), notches: [{ id: "n1", segment: 1, t: 0.5, pairOf: { piece: "costas", notch: "n9" } }] }]);
    expect(validatePattern(doc)).toEqual([]);
  });

  it("recusa linha ou furo malformados", () => {
    const erros = (over: Partial<Piece>) => validatePattern(comInternos(over));
    expect(erros({ lines: [{ ...bolso, from: { anchor: "Z", offset: { x: 0, y: 0 } } }] })).toEqual([
      "Frente: linha interna 1: início preso a um ponto que não existe.",
    ]);
    expect(erros({ lines: [{ ...bolso, c2: undefined }] })).toEqual(["Frente: linha interna 1: a curva precisa das duas alças."]);
    expect(erros({ lines: [{ ...bolso, to: { anchor: "A", offset: { x: Number.NaN, y: 0 } } }] })).toEqual([
      "Frente: linha interna 1: fim deslocamento inválido.",
    ]);
    expect(erros({ lines: [bolso, bolso] })).toEqual(["Frente: linha interna 2: id repetido (l1)."]);
    expect(erros({ lines: [{ ...bolso, label: "x".repeat(25) }] })).toEqual(["Frente: linha interna 1: rótulo inválido."]);
    expect(erros({ holes: [{ ...furo, diameter: 0.5 }] })).toEqual(["Frente: furo 1: diâmetro fora de 1 a 50 mm."]);
    expect(erros({ holes: [{ ...furo, anchor: "Z" }] })).toEqual(["Frente: furo 1: preso a um ponto que não existe."]);
  });

  it("recusa embebimento, tolerância, vínculo e encolhimento fora do lugar", () => {
    const doc = documento([saiaReta(), { ...saiaReta(), id: "costas", name: "Costas" }]);
    const seam = { id: "s1", a: { piece: "frente", segment: 1 }, b: { piece: "costas", segment: 1 }, direction: "opposite" as const };
    expect(validatePattern({ ...doc, seams: [{ ...seam, ease: 101 }] })).toEqual(["Costura 1: embebimento fora de ±100 mm."]);
    expect(validatePattern({ ...doc, seams: [{ ...seam, tolerance: -1 }] })).toEqual(["Costura 1: tolerância fora de 0 a 20 mm."]);

    const self = documento([{ ...saiaReta(), notches: [{ id: "n1", segment: 1, t: 0.5, pairOf: { piece: "frente", notch: "n1" } }] }]);
    expect(validatePattern(self)).toEqual(["Frente: pique 1: o pique não pode ser o par dele mesmo."]);

    const sh = (s: unknown) => validatePattern({ ...documento(), shrinkage: s as PatternDocument["shrinkage"] });
    expect(sh({ warpPct: 60, weftPct: 0, appliedAt: "2026-12-16" })).toEqual(["Encolhimento aplicado fora de 0 a 50%."]);
    expect(sh({ warpPct: 0, weftPct: 0, appliedAt: "2026-12-16" })).toEqual(["Encolhimento aplicado sem nenhum %."]);
    expect(sh({ warpPct: 3, weftPct: 5, appliedAt: "ontem" })).toEqual(["Data do encolhimento inválida."]);
  });

  it("embebimento e tolerância sobrevivem à renumeração dos segmentos", () => {
    const doc = documento([saiaReta(), { ...saiaReta(), id: "costas", name: "Costas" }]);
    doc.seams = [{ id: "s1", a: { piece: "frente", segment: 1 }, b: { piece: "costas", segment: 1 }, direction: "opposite", ease: 12, tolerance: 3 }];
    // Divide a cintura (segmento 0, não costurado): a lateral vira o segmento 2.
    const next = splitSegment(doc, "frente", 0, 0.5).doc;
    expect(next.seams).toEqual([{ ...doc.seams[0], a: { piece: "frente", segment: 2 } }]);
  });

  it("a parte aberta pela dobra e a cópia do par levam as linhas e os furos espelhados", () => {
    const flip = (p: { x: number; y: number }, c: number) => ({ x: 2 * c - p.x + 0, y: p.y });
    // Dobra no centro da frente (segmento 3, x = 0).
    const naDobra = { ...comInternos().pieces[0]!, fold: 3 };
    const aberta = unfoldPiece(naDobra).piece;
    expect(validatePattern(documento([aberta]))).toEqual([]);
    const linhas = internalLineShapes(aberta);
    const [orig] = internalLineShapes(naDobra);
    expect(linhas.map((l) => l.id)).toEqual(["l1", "l1~"]);
    expect(linhas[1]!.from).toEqual(flip(orig!.from, 0));
    expect(linhas[1]!.to).toEqual(flip(orig!.to, 0));
    expect(linhas[1]!.c1).toEqual(flip(orig!.c1!, 0));
    expect(holeShapes(aberta).map((h) => h.center)).toEqual([{ x: 150, y: 200 }, { x: -150, y: 200 }]);
    // Furo em cima da dobra não se repete.
    const naLinha = unfoldPiece({ ...naDobra, holes: [{ id: "h2", anchor: "A", offset: { x: 0, y: 100 }, diameter: 3 }] }).piece;
    expect(naLinha.holes?.map((h) => h.id)).toEqual(["h2"]);
    // Par: espelhado pelo meio da caixa (x = 100).
    const par = pairCopy({ ...comInternos().pieces[0]!, cutPair: true }).piece;
    expect(internalLineShapes(par)[0]!.from).toEqual(flip(orig!.from, 100));
    expect(holeShapes(par)[0]!.center).toEqual({ x: 50, y: 200 });
    expect(garmentAtSize(comInternos(), "M").pieces.length).toBe(1);
  });

  it("linhas e furos seguem a gradação dos pontos onde estão presos", () => {
    const piece = comInternos().pieces[0]!;
    const g = pieceAtSize(piece, "G"); // B anda x+10, C anda (10, 15), A fica
    const [linha] = internalLineShapes(g);
    expect(linha!.from).toEqual({ x: 200 + 10 - 40, y: 80 });
    expect(linha!.to).toEqual({ x: 60, y: 120 });
    expect(linha!.c1).toEqual({ x: 170 - 10, y: 110 });
    expect(linha!.c2).toEqual({ x: 80, y: 110 });
    expect(holeShapes(g)).toEqual([{ id: "h1", center: { x: 210 - 50, y: 615 - 400 }, diameter: 3 }]);
  });

  it("andam com o ponto e com a parte", () => {
    const moved = movePoint(comInternos(), "frente", "C", { x: 220, y: 600 });
    expect(holeShapes(moved.pieces[0]!)[0]!.center).toEqual({ x: 170, y: 200 });
    const shifted = translatePiece(comInternos(), "frente", { x: 5, y: -5 });
    expect(holeShapes(shifted.pieces[0]!)[0]!.center).toEqual({ x: 155, y: 195 });
    expect(internalLineShapes(shifted.pieces[0]!)[0]!.from).toEqual({ x: 165, y: 75 });
  });

  it("apagar o ponto tira a linha e o furo presos a ele, e só eles", () => {
    const doc = comInternos({ lines: [bolso, { id: "l2", from: { anchor: "A", offset: { x: 10, y: 10 } }, to: { anchor: "D", offset: { x: 10, y: -10 } } }] });
    const semC = removePoint(doc, "frente", "C").pieces[0]!;
    expect(semC.holes).toBeUndefined();
    expect(semC.lines?.map((l) => l.id)).toEqual(["l1", "l2"]);
    const semB = removePoint(doc, "frente", "B").pieces[0]!;
    expect(semB.lines?.map((l) => l.id)).toEqual(["l2"]);
    expect(validatePattern({ ...doc, pieces: [semB] })).toEqual([]);
  });

  it("o encolhimento leva linhas e furos para onde o tecido os leva", () => {
    // Parte sem fio: urdume em Y. 10% no urdume, 0% na trama.
    const doc = documento([{ ...saiaCurva(), holes: [furo] }]);
    const before = holeShapes(doc.pieces[0]!)[0]!.center; // (150, 200)
    const after = applyShrinkageCompensation(doc, 10, 0);
    const k = 1 / 0.9;
    const cy = 300; // centro da caixa dos pontos (0..600)
    const expected = { x: before.x, y: cy + (before.y - cy) * k };
    const got = holeShapes(after.pieces[0]!)[0]!.center;
    expect(got.x).toBeCloseTo(expected.x, 0);
    expect(got.y).toBeCloseTo(expected.y, 0);
  });
});
