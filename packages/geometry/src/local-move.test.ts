import { describe, expect, it } from "vitest";
import { moveEdgesAt } from "./local-move";
import { CURRENT_SCHEMA, pieceAtSize, segmentLengths, validatePattern, type PatternDocument, type Piece } from "./pattern";

const line = (to: string) => ({ kind: "line" as const, to });

/** Frente: cintura (0), lateral (1, de cima para baixo), barra (2), centro (3). */
function frente(): Piece {
  return {
    id: "frente",
    name: "Frente",
    points: { A: { x: 0, y: 0 }, B: { x: 200, y: 0 }, C: { x: 200, y: 800 }, D: { x: 0, y: 800 } },
    start: "A",
    outline: [line("B"), line("C"), line("D"), line("A")],
    seamAllowance: 10,
    grading: { C: { P: { x: -10, y: -20 }, G: { x: 10, y: 20 } } },
  };
}

/** Costas: lateral (3, de baixo para cima, então a costura é oposta), curva no quadril. */
function costas(): Piece {
  return {
    id: "costas",
    name: "Costas",
    points: { P: { x: 300, y: 0 }, Q: { x: 520, y: 0 }, R: { x: 520, y: 800 }, S: { x: 300, y: 800 } },
    start: "P",
    outline: [line("Q"), line("R"), line("S"), { kind: "cubic", c1: { x: 280, y: 530 }, c2: { x: 290, y: 260 }, to: "P" }],
    seamAllowance: 10,
  };
}

function doc(): PatternDocument {
  return {
    schema: CURRENT_SCHEMA,
    unit: "mm",
    sizes: ["P", "M", "G"],
    baseSize: "M",
    pieces: [frente(), costas()],
    seams: [{ id: "lateral", a: { piece: "frente", segment: 1 }, b: { piece: "costas", segment: 3 }, direction: "opposite" }],
  };
}

const piece = (d: PatternDocument, id: string) => d.pieces.find((p) => p.id === id)!;

describe("mover só um trecho da borda", () => {
  it("põe um ponto na altura pedida e move só ele: as pontas da borda ficam no lugar", () => {
    const before = doc();
    const { doc: after, applied, skipped } = moveEdgesAt(before, [{ edge: { piece: "frente", segment: 1 }, at: 0.6, mm: -15 }]);
    expect(applied).toHaveLength(1);
    expect(skipped).toHaveLength(0);
    const f = piece(after, "frente");
    expect(f.outline).toHaveLength(5);
    expect(f.points.B).toEqual({ x: 200, y: 0 });
    expect(f.points.C).toEqual({ x: 200, y: 800 });
    const mid = f.outline[1]!.to;
    expect(f.points[mid]).toEqual({ x: 185, y: 480 });
    expect(validatePattern(after)).toEqual([]);
  });

  it("a borda costurada ganha o ponto no mesmo lugar pelo comprimento, e a costura vira duas", () => {
    const before = doc();
    const lenBefore = segmentLengths(piece(before, "costas"))[3]!;
    const { doc: after } = moveEdgesAt(before, [{ edge: { piece: "frente", segment: 1 }, at: 0.6, mm: -15 }]);
    const c = piece(after, "costas");
    expect(c.outline).toHaveLength(5);
    const lens = segmentLengths(c);
    // Oposta: 60% da frente, de cima, casa com os 60% de cima das costas, que é a segunda metade dela (de baixo para cima).
    expect(lens[3]! / lenBefore).toBeCloseTo(0.4, 2);
    expect(lens[4]! / lenBefore).toBeCloseTo(0.6, 2);
    expect(after.seams).toHaveLength(2);
    const keys = after.seams.map((s) => [`${s.a.piece}#${s.a.segment}`, `${s.b.piece}#${s.b.segment}`, s.direction]);
    expect(keys).toEqual(
      expect.arrayContaining([
        ["frente#1", "costas#4", "opposite"],
        ["frente#2", "costas#3", "opposite"],
      ]),
    );
    // Quem guardou o id da costura continua achando uma delas.
    expect(after.seams.some((s) => s.id === "lateral")).toBe(true);
  });

  it("as duas bordas da costura no mesmo pedido: a segunda usa o ponto que ganhou pela primeira", () => {
    const before = doc();
    const { doc: after, applied } = moveEdgesAt(before, [
      { edge: { piece: "frente", segment: 1 }, at: 0.6, mm: -15 },
      // A mesma altura vista das costas (de baixo para cima): 0,4, com a diferença que a Prova pode dar.
      { edge: { piece: "costas", segment: 3 }, at: 0.41, mm: -15 },
    ]);
    expect(applied).toHaveLength(2);
    expect(piece(after, "frente").outline).toHaveLength(5);
    expect(piece(after, "costas").outline).toHaveLength(5);
    expect(after.seams).toHaveLength(2);
  });

  it("repetir o ajuste perto do mesmo lugar não põe outro ponto", () => {
    const once = moveEdgesAt(doc(), [{ edge: { piece: "frente", segment: 1 }, at: 0.6, mm: -10 }]).doc;
    // Na versão nova a lateral de cima acaba no ponto: a Prova acha o joelho perto do fim dela.
    const twice = moveEdgesAt(once, [{ edge: { piece: "frente", segment: 1 }, at: 0.98, mm: -5 }]).doc;
    const f = piece(twice, "frente");
    expect(f.outline).toHaveLength(5);
    expect(f.points[f.outline[1]!.to]).toEqual({ x: 185, y: 480 });
  });

  it("o ponto novo segue a gradação entre as pontas, e os outros tamanhos continuam válidos", () => {
    const { doc: after } = moveEdgesAt(doc(), [{ edge: { piece: "frente", segment: 1 }, at: 0.5, mm: -10 }]);
    const f = piece(after, "frente");
    const mid = f.outline[1]!.to;
    expect(f.grading?.[mid]).toEqual({ P: { x: -5, y: -10 }, G: { x: 5, y: 10 } });
    for (const size of ["P", "G"]) expect(pieceAtSize(f, size).points[mid]).toBeDefined();
  });

  it("recusa a borda com acabamento ou pence (dividir os desfaria) e a dobra, dizendo o motivo", () => {
    const withFinish = doc();
    withFinish.pieces[0] = { ...frente(), finishes: [{ id: "p1", kind: "pesponto", segment: 1, distance: 6, rows: 1 }] };
    expect(moveEdgesAt(withFinish, [{ edge: { piece: "frente", segment: 1 }, at: 0.5, mm: -10 }]).skipped.map((m) => m.reason)).toEqual(["acabamento"]);

    // Pesponto na borda costurada também recusa: dividir só um lado deixaria a costura sem o par.
    const partnerFinish = doc();
    partnerFinish.pieces[1] = { ...costas(), finishes: [{ id: "p1", kind: "pesponto", segment: 3, distance: 6, rows: 1 }] };
    expect(moveEdgesAt(partnerFinish, [{ edge: { piece: "frente", segment: 1 }, at: 0.5, mm: -10 }]).skipped.map((m) => m.reason)).toEqual(["acabamento"]);

    const folded = doc();
    folded.pieces[0] = { ...frente(), fold: 3 };
    const r = moveEdgesAt(folded, [{ edge: { piece: "frente", segment: 3 }, at: 0.5, mm: 10 }]);
    expect(r.skipped.map((m) => m.reason)).toEqual(["dobra"]);
    expect(r.doc).toBe(folded);
  });

  it("o pique vai junto para a metade em que cai, no mesmo lugar", () => {
    const d = doc();
    // Pique do joelho a 70% da lateral das costas (de baixo para cima) e um a 20%.
    d.pieces[1] = { ...costas(), notches: [{ id: "n1", segment: 3, t: 0.7, label: "joelho" }, { id: "n2", segment: 3, t: 0.2 }] };
    const { doc: after, applied } = moveEdgesAt(d, [{ edge: { piece: "frente", segment: 1 }, at: 0.6, mm: -10 }]);
    expect(applied).toHaveLength(1);
    // Nas costas o ponto fica a 40% (costura oposta): 20% cai na primeira metade, 70% na segunda.
    const notches = piece(after, "costas").notches!;
    expect(notches.find((n) => n.id === "n2")).toMatchObject({ segment: 3, t: 0.5 });
    expect(notches.find((n) => n.id === "n1")).toMatchObject({ segment: 4, t: 0.5, label: "joelho" });
    expect(validatePattern(after)).toEqual([]);
  });

  it("perto de um canto não é trecho: recusa (ali o canto se move, e com ele a borda vizinha)", () => {
    // C é o canto da lateral com a barra (90°).
    const r = moveEdgesAt(doc(), [{ edge: { piece: "frente", segment: 1 }, at: 0.99, mm: -10 }]);
    expect(r.skipped.map((m) => m.reason)).toEqual(["ponta"]);
  });

  it("recusa o gancho costurado com o próprio par", () => {
    const d = doc();
    d.pieces[0] = { ...frente(), cutPair: true };
    d.seams = [{ id: "gancho", a: { piece: "frente", segment: 3 }, b: { piece: "frente", segment: 3 }, direction: "same" }];
    expect(moveEdgesAt(d, [{ edge: { piece: "frente", segment: 3 }, at: 0.5, mm: 10 }]).skipped.map((m) => m.reason)).toEqual(["gancho"]);
  });

  it("numa curva, divide pela fração do comprimento (a conta das costuras), não pelo parâmetro", () => {
    const d = doc();
    d.seams = [];
    const lenBefore = segmentLengths(piece(d, "costas"))[3]!;
    const { doc: after } = moveEdgesAt(d, [{ edge: { piece: "costas", segment: 3 }, at: 0.3, mm: 5 }]);
    const lens = segmentLengths(piece(after, "costas"));
    // Antes de mover, o ponto estava a 30%; mover 5 mm mexe pouco nisso.
    expect(lens[3]! / (lens[3]! + lens[4]!)).toBeCloseTo(0.3, 1);
    expect(lens[3]! + lens[4]!).toBeGreaterThan(lenBefore - 1);
  });
});
