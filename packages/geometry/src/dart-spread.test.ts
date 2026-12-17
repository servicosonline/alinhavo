import { describe, expect, it } from "vitest";
import { evenSpreadCuts, spreadPiece, transferDart } from "./dart-spread";
import { documento, saiaCurva, saiaReta } from "./fixtures";
import { dartShapes } from "./notches-darts";
import { segmentLengths, validatePattern, type PatternDocument, type Piece } from "./pattern";

const frente = (d: PatternDocument) => d.pieces.find((p) => p.id === "frente")!;

/** Frente com uma pence na cintura: boca 3 cm no meio, 10 cm de profundidade. */
function comPence(base: Piece = saiaReta()): PatternDocument {
  return documento([{ ...base, darts: [{ id: "d1", segment: 0, t: 0.5, width: 30, depth: 100 }] }]);
}

const angleOf = (width: number, depth: number) => 2 * Math.atan(width / 2 / depth);

/** Contorno de fora: o perímetro sem as bocas das pences. */
function outerLength(p: Piece) {
  const total = segmentLengths(p).reduce((a, b) => a + b, 0);
  return total - (p.darts ?? []).reduce((a, d) => a + d.width, 0);
}

describe("transferir pence", () => {
  it("leva a pence da cintura para a lateral: mesmo ângulo, mesma ponta e o contorno de fora igual", () => {
    for (const base of [saiaReta(), saiaCurva()]) {
      const doc = comPence(base);
      const before = frente(doc);
      const apex = dartShapes(before)[0]!.apex;
      const r = transferDart(doc, "frente", "d1", { segment: 1, t: 0.3 });
      expect(r.error).toBeUndefined();
      expect(validatePattern(r.doc)).toEqual([]);
      const after = frente(r.doc);
      expect(after.darts).toHaveLength(1);
      const d = after.darts![0]!;
      expect(angleOf(d.width, d.depth)).toBeCloseTo(angleOf(30, 100), 2);
      const shape = dartShapes(after)[0]!;
      expect(shape.apex.x).toBeCloseTo(apex.x, 0);
      expect(shape.apex.y).toBeCloseTo(apex.y, 0);
      // A boca nova é um segmento reto próprio, a pence no meio dele.
      expect(after.outline[d.segment]!.kind).toBe("line");
      expect(d.t).toBe(0.5);
      expect(outerLength(after)).toBeCloseTo(outerLength(before), 0);
    }
  });

  it("as pernas desenhadas da pence batem nas pontas da boca nova", () => {
    const r = transferDart(comPence(), "frente", "d1", { segment: 1, t: 0.3 });
    const after = frente(r.doc);
    const d = after.darts![0]!;
    const shape = dartShapes(after)[0]!;
    const from = after.points[d.segment === 0 ? after.start : after.outline[d.segment - 1]!.to]!;
    const to = after.points[after.outline[d.segment]!.to]!;
    expect(Math.hypot(shape.left.x - from.x, shape.left.y - from.y)).toBeLessThan(0.1);
    expect(Math.hypot(shape.right.x - to.x, shape.right.y - to.y)).toBeLessThan(0.1);
  });

  it("transferir e voltar: mesmo ângulo, mesmo contorno de fora, a parte volta ao desenho e nenhum segmento minúsculo", () => {
    const doc = comPence();
    const before = frente(doc);
    const ida = transferDart(doc, "frente", "d1", { segment: 1, t: 0.3 }, "after");
    const meio = frente(ida.doc);
    // A pence volta para o ponto onde ela fechou na cintura (começo do contorno agora).
    const volta = transferDart(ida.doc, "frente", "d1", { segment: 0, t: 0 }, "before");
    expect(volta.error).toBeUndefined();
    expect(validatePattern(volta.doc)).toEqual([]);
    const after = frente(volta.doc);
    const d = after.darts![0]!;
    expect(angleOf(d.width, d.depth)).toBeCloseTo(angleOf(30, 100), 2);
    expect(outerLength(after)).toBeCloseTo(outerLength(before), 0);
    expect(outerLength(meio)).toBeCloseTo(outerLength(before), 0);
    expect(Math.min(...segmentLengths(after))).toBeGreaterThan(1);
    expect(after.points.B!.x).toBeCloseTo(200, 0);
    expect(after.points.B!.y).toBeCloseTo(0, 0);
  });

  it("gira o lado sem a dobra e não deixa a pence ir para a dobra nem para dentro da boca", () => {
    const doc = comPence({ ...saiaReta(), fold: 3 });
    const r = transferDart(doc, "frente", "d1", { segment: 1, t: 0.3 });
    expect(r.error).toBeUndefined();
    const after = frente(r.doc);
    // A dobra (centro da frente, x = 0) não sai do lugar.
    const fold = after.fold!;
    const a = after.points[after.fold === 0 ? after.start : after.outline[fold - 1]!.to]!;
    const b = after.points[after.outline[fold]!.to]!;
    expect(a.x).toBe(0);
    expect(b.x).toBe(0);
    expect(segmentLengths(after)[fold]).toBeCloseTo(600, 5);
    expect(transferDart(doc, "frente", "d1", { segment: 3, t: 0.5 }).error).toMatch(/dobra/);
    expect(transferDart(doc, "frente", "d1", { segment: 0, t: 0.5 }).error).toMatch(/boca/);
  });

  it("escolher o outro lado dá a mesma pence, com a outra parte girada", () => {
    const doc = comPence();
    const a = transferDart(doc, "frente", "d1", { segment: 1, t: 0.3 }, "after");
    const b = transferDart(doc, "frente", "d1", { segment: 1, t: 0.3 }, "before");
    for (const r of [a, b]) {
      expect(r.error).toBeUndefined();
      expect(validatePattern(r.doc)).toEqual([]);
      const d = frente(r.doc).darts![0]!;
      expect(angleOf(d.width, d.depth)).toBeCloseTo(angleOf(30, 100), 2);
    }
  });
});

describe("abrir e girar", () => {
  it("abre a barra do godê presa na cintura: a dobra fica parada, a lateral não muda e a barra cresce", () => {
    const piece = { ...saiaReta(), fold: 3 };
    const doc = documento([piece]);
    const r = spreadPiece(doc, "frente", { segment: 2, pivotSegment: 0, cuts: evenSpreadCuts(3, 40) });
    expect(r.error).toBeUndefined();
    expect(validatePattern(r.doc)).toEqual([]);
    const after = frente(r.doc);
    // 3 cortes dividem a barra e a cintura em 4 pedaços cada.
    expect(after.outline).toHaveLength(4 + 2 * 3);
    // A dobra (A e D) não anda.
    expect(after.points.A).toEqual({ x: 0, y: 0 });
    expect(after.points.D).toEqual({ x: 0, y: 600 });
    const lens = segmentLengths(after);
    expect(lens[after.fold!]).toBeCloseTo(600, 5);
    // A lateral só gira: o comprimento é o mesmo.
    const lateral = after.outline.findIndex((s) => s.to === "C");
    expect(lens[lateral]).toBeCloseTo(600, 0);
    // A barra cresce cerca de 3 × 4 cm; a cintura fica quase igual.
    const hemStart = after.outline.findIndex((s, i) => (i === 0 ? after.start : after.outline[i - 1]!.to) === "C");
    const hem = lens.slice(hemStart, hemStart + 4).reduce((a, b) => a + b, 0);
    expect(hem).toBeGreaterThan(200 + 100);
    expect(hem).toBeLessThan(200 + 140);
    const waist = lens.slice(0, 4).reduce((a, b) => a + b, 0);
    expect(Math.abs(waist - 200)).toBeLessThan(2);
    expect(r.warnings.some((w) => w.includes("abriu"))).toBe(true);
  });

  it("sem dobra, a fatia do começo da barra fica parada e a outra ponta gira", () => {
    const doc = documento([saiaReta()]);
    const r = spreadPiece(doc, "frente", { segment: 2, pivotSegment: 0, cuts: evenSpreadCuts(2, 30) });
    expect(r.error).toBeUndefined();
    expect(validatePattern(r.doc)).toEqual([]);
    const after = frente(r.doc);
    expect(after.points.B).toEqual({ x: 200, y: 0 });
    expect(after.points.C).toEqual({ x: 200, y: 600 });
    // O centro (D→A) girou junto da última fatia, sem mudar de comprimento.
    const centro = after.outline.findIndex((s) => s.to === "A");
    expect(segmentLengths(after)[centro]).toBeCloseTo(600, 0);
    expect(after.points.D!.x).toBeLessThan(-20);
  });

  it("cada corte abre a sua medida; a cabeça da manga (dois segmentos) abre presa na barra", () => {
    // Manga simples: cabeça em duas curvas (A→T→B), barra C→D.
    const manga: Piece = {
      id: "frente",
      name: "Manga",
      points: { A: { x: 0, y: 150 }, T: { x: 200, y: 0 }, B: { x: 400, y: 150 }, C: { x: 350, y: 600 }, D: { x: 50, y: 600 } },
      start: "A",
      outline: [
        { kind: "cubic", c1: { x: 60, y: 40 }, c2: { x: 140, y: 0 }, to: "T" },
        { kind: "cubic", c1: { x: 260, y: 0 }, c2: { x: 340, y: 40 }, to: "B" },
        { kind: "line", to: "C" },
        { kind: "line", to: "D" },
        { kind: "line", to: "A" },
      ],
      seamAllowance: 10,
    };
    const doc = documento([manga]);
    const cuts = [
      { at: 0.25, pivotAt: 0.75, amount: 20 },
      { at: 0.5, pivotAt: 0.5, amount: 40 },
      { at: 0.75, pivotAt: 0.25, amount: 20 },
    ];
    const r = spreadPiece(doc, "frente", { segment: 0, segmentCount: 2, pivotSegment: 3, cuts });
    expect(r.error).toBeUndefined();
    expect(validatePattern(r.doc)).toEqual([]);
    expect(r.openings!.map((x) => Math.round(x))).toEqual([20, 40, 20]);
    const capBefore = segmentLengths(manga).slice(0, 2).reduce((a, b) => a + b, 0);
    const after = frente(r.doc);
    const lens = segmentLengths(after);
    // A cabeça vai do começo (A) até o segmento que chega em B.
    const capEnd = after.outline.findIndex((x) => x.to === "B");
    const capAfter = lens.slice(0, capEnd + 1).reduce((a, b) => a + b, 0);
    expect(capAfter - capBefore).toBeGreaterThan(60);
    expect(capAfter - capBefore).toBeLessThan(100);
    // A borda da esquerda (fatia parada) não anda.
    expect(after.points.A).toEqual({ x: 0, y: 150 });
    expect(after.points.D).toEqual({ x: 50, y: 600 });
    // Cortes que se cruzam são recusados.
    expect(spreadPiece(doc, "frente", { segment: 0, segmentCount: 2, pivotSegment: 3, cuts: [{ at: 0.3, pivotAt: 0.3, amount: 20 }, { at: 0.6, pivotAt: 0.6, amount: 20 }] }).error).toMatch(/cruzam/);
  });

  it("recusa bordas iguais, a dobra e quantidades fora da faixa", () => {
    const doc = documento([{ ...saiaReta(), fold: 3 }]);
    expect(spreadPiece(doc, "frente", { segment: 2, pivotSegment: 2, cuts: evenSpreadCuts(3, 40) }).error).toBeDefined();
    expect(spreadPiece(doc, "frente", { segment: 3, pivotSegment: 1, cuts: evenSpreadCuts(3, 40) }).error).toMatch(/dobra/);
    expect(spreadPiece(doc, "frente", { segment: 2, pivotSegment: 0, cuts: [] }).error).toBeDefined();
    expect(spreadPiece(doc, "frente", { segment: 2, pivotSegment: 0, cuts: evenSpreadCuts(3, 0) }).error).toBeDefined();
  });
});
