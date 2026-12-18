import { describe, expect, it } from "vitest";
import { cutPiece, cutPieceByLine, joinPieces } from "./cut-join";
import { documento, saiaCurva, saiaReta } from "./fixtures";
import { addInternalLine, addHole } from "./internal-edit";
import { flattenOutline, pieceAtSize, segmentLengths, validatePattern, type PatternDocument, type Piece } from "./pattern";
import { polygonArea, type Point } from "./polygon";
import { seamIssuesAcrossSizes } from "./seams";

const area = (p: Piece, size?: string) => polygonArea(flattenOutline(size ? pieceAtSize(p, size) : p, 0.05).polygon);
const byId = (d: PatternDocument, id: string) => d.pieces.find((p) => p.id === id)!;

function distToPolyline(p: Point, poly: readonly Point[]) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const u = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(a.x + dx * u - p.x, a.y + dy * u - p.y));
  }
  return best;
}

/** Os dois contornos passam pelos mesmos lugares (cada vértice de um está a menos de `tol` mm do outro). */
function sameOutline(a: Piece, b: Piece, tol = 0.5) {
  const pa = flattenOutline(a, 0.05).polygon;
  const pb = flattenOutline(b, 0.05).polygon;
  return Math.max(...pa.map((p) => distToPolyline(p, pb)), ...pb.map((p) => distToPolyline(p, pa)));
}

/** Frente na dobra (centro), com pique e zíper na lateral e costurada às costas pela lateral. */
function frenteNaDobra(): PatternDocument {
  const frente = saiaReta();
  frente.fold = 3;
  frente.notches = [{ id: "n1", segment: 1, t: 0.5, label: "quadril" }];
  frente.finishes = [
    { id: "z1", kind: "ziper", segment: 1, from: 0.05, to: 0.2 },
    { id: "pp", kind: "pesponto", segment: 1, distance: 6, rows: 2 },
  ];
  const costas = { ...saiaReta(), id: "costas", name: "Costas", fold: 3 };
  return {
    ...documento([frente, costas]),
    seams: [{ id: "costura1", a: { piece: "frente", segment: 1 }, b: { piece: "costas", segment: 1 }, direction: "same" }],
  };
}

describe("cortar uma parte", () => {
  it("corta o pala: área conservada em todos os tamanhos, dobra nas duas metades, piques e zíper no lugar", () => {
    const doc = frenteNaDobra();
    // Lateral (B→C) a 150 mm do alto e centro (D→A) na mesma altura.
    const r = cutPiece(doc, "frente", { segment: 1, t: 0.25 }, { segment: 3, t: 0.75 });
    expect(r.error).toBeUndefined();
    expect(r.pieces).toEqual(["frente", "frente-2"]);
    expect(validatePattern(r.doc)).toEqual([]);
    const [h1, h2] = [byId(r.doc, "frente"), byId(r.doc, "frente-2")];
    expect(h1.name).toBe("Frente (parte 1)");
    for (const size of ["P", "M", "G"]) {
      expect(area(h1, size) + area(h2, size)).toBeCloseTo(area(byId(doc, "frente"), size), 0);
    }
    expect(area(h1)).toBeCloseTo(200 * 450, 0);
    expect(area(h2)).toBeCloseTo(200 * 150, 0);
    // As duas metades continuam na dobra (cada uma com o seu pedaço do centro).
    expect(h1.fold).toBeDefined();
    expect(h2.fold).toBeDefined();
    expect(segmentLengths(h1)[h1.fold!]).toBeCloseTo(450, 5);
    expect(segmentLengths(h2)[h2.fold!]).toBeCloseTo(150, 5);
    // O pique do quadril (300 mm) fica na de baixo, a 1/3 do pedaço da lateral; o zíper (30–120 mm) na de cima.
    expect(h1.notches).toEqual([{ id: "n1", segment: 0, t: 0.333, label: "quadril" }]);
    const z = h2.finishes!.find((f) => f.id === "z1")!;
    // Metade de cima: centro (0), cintura (1), lateral (2).
    expect(z).toMatchObject({ segment: 2, from: 0.2, to: 0.8 });
    // O pesponto da lateral vai nos dois pedaços.
    expect(h1.finishes!.filter((f) => f.kind === "pesponto")).toHaveLength(1);
    expect(h2.finishes!.filter((f) => f.kind === "pesponto")).toHaveLength(1);
    // A costura da lateral se desfaz (com aviso) e a nova liga as metades sem diferença em nenhum tamanho.
    expect(r.warnings.some((w) => w.includes("costura"))).toBe(true);
    expect(r.doc.seams.map((s) => s.id)).toEqual([r.seamId]);
    expect(seamIssuesAcrossSizes(r.doc)).toEqual([]);
  });

  it("recusa o corte por cima de uma borda e o que sai da parte", () => {
    const doc = documento([saiaReta()]);
    expect(cutPiece(doc, "frente", { segment: 0, t: 0.2 }, { segment: 0, t: 0.7 }).error).toMatch(/mesma borda/);
    expect(cutPiece(doc, "frente", { segment: 0, t: 0 }, { segment: 0, t: 1 }).error).toMatch(/borda/);
    expect(cutPiece(doc, "nada", { segment: 0, t: 0.2 }, { segment: 2, t: 0.5 }).error).toBeDefined();
  });

  it("corta por uma linha interna prolongada até o contorno; furos vão para a metade onde estão", () => {
    let doc = documento([saiaReta()]);
    // Linha no meio da parte, sem tocar as bordas, a 200 mm do alto.
    const l = addInternalLine(doc, "frente", { from: { anchor: "A", offset: { x: 40, y: 200 } }, to: { anchor: "B", offset: { x: -40, y: 200 } } });
    doc = l.doc;
    doc = addHole(doc, "frente", { anchor: "A", offset: { x: 100, y: 100 } }).doc;
    doc = addHole(doc, "frente", { anchor: "D", offset: { x: 100, y: -100 } }).doc;
    const r = cutPieceByLine(doc, "frente", l.lineId!);
    expect(r.error).toBeUndefined();
    expect(validatePattern(r.doc)).toEqual([]);
    const [h1, h2] = r.pieces!.map((id) => byId(r.doc, id));
    expect(area(h1!) + area(h2!)).toBeCloseTo(200 * 600, 0);
    const top = [h1!, h2!].find((p) => area(p) < 50000)!;
    const bottom = [h1!, h2!].find((p) => p !== top)!;
    expect(area(top)).toBeCloseTo(200 * 200, 0);
    expect(top.holes).toHaveLength(1);
    expect(bottom.holes).toHaveLength(1);
    // A linha usada vira a borda nova.
    expect(top.lines).toBeUndefined();
    expect(bottom.lines).toBeUndefined();
  });

  it("recusa cortar por linha curva", () => {
    const doc = documento([saiaReta()]);
    const l = addInternalLine(doc, "frente", { from: { anchor: "A", offset: { x: 0, y: 200 } }, to: { anchor: "B", offset: { x: 0, y: 200 } }, c1: { x: 50, y: 30 }, c2: { x: -50, y: 30 } });
    expect(cutPieceByLine(l.doc, "frente", l.lineId!).error).toMatch(/reta/);
  });
});

describe("juntar partes", () => {
  it("cortar e juntar volta ao contorno original (reta e curva, em todos os tamanhos)", () => {
    for (const piece of [saiaReta(), saiaCurva()]) {
      const doc = documento([piece]);
      const cut = cutPiece(doc, "frente", { segment: 1, t: 0.4 }, { segment: 3, t: 0.3 });
      expect(cut.error).toBeUndefined();
      const joined = joinPieces(cut.doc, cut.seamId!);
      expect(joined.error).toBeUndefined();
      expect(validatePattern(joined.doc)).toEqual([]);
      expect(joined.doc.pieces).toHaveLength(1);
      const back = byId(joined.doc, "frente");
      expect(back.name).toBe("Frente");
      for (const size of ["P", "M", "G"]) {
        expect(sameOutline(pieceAtSize(back, size), pieceAtSize(piece, size))).toBeLessThan(0.5);
        // As alças das curvas divididas ficam no décimo de mm: a área muda menos de 0,1%.
        expect(Math.abs(area(back, size) - area(piece, size)) / area(piece, size)).toBeLessThan(1e-3);
      }
      expect(joined.doc.seams).toEqual([]);
      // As bordas retas cortadas voltam a ser uma só; a curva fica em dois pedaços (o contorno é o mesmo).
      expect(back.outline).toHaveLength(piece.outline.length + (piece.outline[1]!.kind === "cubic" ? 1 : 0));
    }
  });

  it("o pala cortado na dobra volta com uma dobra só, inteira", () => {
    const doc = frenteNaDobra();
    const cut = cutPiece(doc, "frente", { segment: 1, t: 0.25 }, { segment: 3, t: 0.75 });
    const joined = joinPieces(cut.doc, cut.seamId!);
    expect(joined.error).toBeUndefined();
    expect(validatePattern(joined.doc)).toEqual([]);
    const back = byId(joined.doc, "frente");
    expect(back.fold).toBeDefined();
    expect(segmentLengths(back)[back.fold!]).toBeCloseTo(600, 5);
    expect(sameOutline(back, byId(doc, "frente"))).toBeLessThan(0.1);
    // O pique do quadril volta para a lateral (que fica em dois pedaços: tinha pique e zíper).
    expect(back.notches).toHaveLength(1);
  });

  it("junta duas partes separadas girando a segunda até a borda", () => {
    // Costas deitadas ao lado (giradas 90°), no mesmo sentido da frente: a borda A→B delas encosta na lateral da frente.
    const frente = saiaReta();
    frente.grading = undefined;
    const costas: Piece = {
      id: "costas",
      name: "Costas",
      points: { A: { x: 500, y: 0 }, B: { x: 1100, y: 0 }, C: { x: 1100, y: 200 }, D: { x: 500, y: 200 } },
      start: "A",
      outline: [
        { kind: "line", to: "B" },
        { kind: "line", to: "C" },
        { kind: "line", to: "D" },
        { kind: "line", to: "A" },
      ],
      seamAllowance: 10,
      notches: [{ id: "n1", segment: 2, t: 0.5 }],
    };
    const doc: PatternDocument = {
      ...documento([frente, costas]),
      seams: [{ id: "lat", a: { piece: "frente", segment: 1 }, b: { piece: "costas", segment: 0 }, direction: "opposite" }],
    };
    const r = joinPieces(doc, "lat");
    expect(r.error).toBeUndefined();
    expect(validatePattern(r.doc)).toEqual([]);
    const merged = byId(r.doc, "frente");
    expect(area(merged)).toBeCloseTo(200 * 600 * 2, 0);
    expect(Object.keys(merged.points).sort()).toEqual(["A", "C", "Cb", "D", "Db"]);
    // Desenhadas em sentidos contrários, recusa (juntar sobreporia as duas).
    const contrario: Piece = { ...costas, outline: [{ kind: "line", to: "D" }, { kind: "line", to: "C" }, { kind: "line", to: "B" }, { kind: "line", to: "A" }] };
    const doc2: PatternDocument = { ...doc, pieces: [frente, contrario], seams: [{ id: "lat", a: { piece: "frente", segment: 1 }, b: { piece: "costas", segment: 1 }, direction: "opposite" }] };
    expect(joinPieces(doc2, "lat").error).toMatch(/sentidos contrários/);
    expect(merged.notches).toHaveLength(1);
    // A cintura da frente e a borda de cima das costas ficam na mesma reta: viram um segmento só.
    expect(merged.outline).toHaveLength(5);
  });

  it("recusa bordas de comprimentos diferentes, sentido igual e duas dobras", () => {
    const doc = frenteNaDobra();
    expect(joinPieces(doc, "costura1").error).toMatch(/sentido/);
    const opposite: PatternDocument = { ...doc, seams: [{ ...doc.seams[0]!, direction: "opposite" }] };
    expect(joinPieces(opposite, "costura1").error).toMatch(/dobra/);
    const short = { ...saiaReta(), id: "curta", name: "Curta" };
    short.points = { ...short.points, C: { x: 200, y: 500 }, D: { x: 0, y: 500 } };
    const diff: PatternDocument = {
      ...documento([saiaReta(), short]),
      seams: [{ id: "s", a: { piece: "frente", segment: 1 }, b: { piece: "curta", segment: 3 }, direction: "opposite" }],
    };
    expect(joinPieces(diff, "s").error).toMatch(/comprimentos/);
  });
});
