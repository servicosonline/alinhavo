import { describe, expect, it } from "vitest";
import { cutPiece } from "./cut-join";
import { emptyDocument } from "./edit";
import { garmentMeasurements, washedPattern } from "./garment-measurements";
import { stepGrading, type PatternDocument, type Piece } from "./pattern";
import { addSeam, seamAt } from "./seams";
import { applyShrinkage } from "./shrinkage";

const SIZES = ["P", "M", "G"];
const line = (to: string) => ({ kind: "line" as const, to });
const g = (x: number, y = 0) => stepGrading(SIZES, "M", { x, y });

/**
 * Perna de contas exatas. Gancho: reta de (0,0) a (-50,280). Entreperna reta em
 * x = -50. Lateral reta em x = w. `dy` desloca o desenho (as costas noutra altura da mesa).
 */
function perna(side: "frente" | "costas", w: number, dy = 0): Piece {
  const p = (x: number, y: number) => ({ x, y: y + dy });
  return {
    id: side,
    name: `Perna ${side}`,
    points: { A: p(0, 0), B: p(w, 0), F: p(w, 1000), G: p(-50, 1000), E: p(-50, 280) },
    start: "A",
    outline: [line("B"), line("F"), line("G"), line("E"), line("A")],
    grading: { B: g(10), F: g(10) },
    seamAllowance: 10,
    cutPair: true,
    placement: { side, anchor: "cintura", offset: 0, leg: "esquerda" },
  };
}
const SEAMS = [
  { id: "lat", a: { piece: "frente", segment: 1 }, b: { piece: "costas", segment: 1 }, direction: "same" as const },
  { id: "ent", a: { piece: "frente", segment: 3 }, b: { piece: "costas", segment: 3 }, direction: "same" as const },
  { id: "gf", a: { piece: "frente", segment: 4 }, b: { piece: "frente", segment: 4 }, direction: "same" as const },
  { id: "gc", a: { piece: "costas", segment: 4 }, b: { piece: "costas", segment: 4 }, direction: "same" as const },
];
function calca(): PatternDocument {
  return { ...emptyDocument(SIZES, "M"), pieces: [perna("frente", 200), perna("costas", 240, 130)], seams: SEAMS };
}

function saia(): PatternDocument {
  const parte = (side: "frente" | "costas"): Piece => ({
    id: side,
    name: side,
    points: { A: { x: 0, y: 0 }, B: { x: 200, y: 0 }, C: { x: 250, y: 600 }, D: { x: 0, y: 600 } },
    start: "A",
    outline: [line("B"), line("C"), line("D"), line("A")],
    fold: 3,
    grading: { B: g(10), C: g(10) },
    seamAllowance: 10,
    placement: { side, anchor: "cintura", offset: 0 },
  });
  return {
    ...emptyDocument(SIZES, "M"),
    pieces: [parte("frente"), parte("costas")],
    seams: [{ id: "lat", a: { piece: "frente", segment: 1 }, b: { piece: "costas", segment: 1 }, direction: "same" }],
  };
}

/** Refaz a lateral e o gancho das partes cortadas em dois: cada pedaço com o do outro lado que está na mesma altura. */
function resew(doc: PatternDocument): PatternDocument {
  let next = doc;
  const steep = (p: Piece, i: number) => {
    const ids = [p.start, ...p.outline.map((x) => x.to)];
    const [a, b] = [p.points[ids[i]!]!, p.points[ids[i + 1]!]!];
    return { x: (a.x + b.x) / 2, tall: Math.abs(b.y - a.y) > Math.abs(b.x - a.x) };
  };
  const open = (p: Piece, right: boolean) => p.outline.findIndex((_, i) => !seamAt(next, { piece: p.id, segment: i }) && steep(p, i).tall && steep(p, i).x > 100 === right);
  const find = (id: string) => next.pieces.find((p) => p.id === id)!;
  for (const tail of ["", "-2"]) {
    const [f, c] = [find(`frente${tail}`), find(`costas${tail}`)];
    next = addSeam(next, { piece: f.id, segment: open(f, true) }, { piece: c.id, segment: open(c, true) }).doc;
    for (const p of [f, c]) next = addSeam(next, { piece: p.id, segment: open(p, false) }, { piece: p.id, segment: open(p, false) }, "same").doc;
  }
  return next;
}

describe("medidas da peça pronta (12.11)", () => {
  it("calça: volta do corpo nas quatro partes, volta da perna numa só", () => {
    const { values, warnings } = garmentMeasurements(calca());
    expect(warnings).toEqual([]);
    expect(values.cintura).toBeCloseTo(2 * (200 + 240), 1);
    // Quadril a 70% de 280 = 196 mm: o gancho já avançou 50 × 0,7 = 35 mm em cada parte.
    expect(values.quadril).toBeCloseTo(2 * (235 + 275), 1);
    expect(values.coxa).toBeCloseTo(250 + 290, 1);
    expect(values.joelho).toBeCloseTo(250 + 290, 1);
    expect(values.boca).toBeCloseTo(250 + 290, 1);
    expect(values.gancho_frente).toBeCloseTo(Math.hypot(50, 280), 1);
    expect(values.gancho_costas).toBeCloseTo(Math.hypot(50, 280), 1);
    expect(values.entrepernas).toBeCloseTo(720, 1);
    expect(values.lateral).toBeCloseTo(1000, 1);
    expect(values.barra).toBeUndefined();
  });

  it("cós em parte separada (13.14): a altura conta do alto do cós e as medidas são as da calça inteira", () => {
    const whole = calca();
    let cut = whole;
    for (const id of ["frente", "costas"]) {
      // A 40 mm do alto, na lateral (segmento 1, reta) e no gancho (segmento 4, de baixo para cima).
      const r = cutPiece(cut, id, { segment: 1, t: 0.04 }, { segment: 4, t: 1 - 40 / 280 });
      expect(r.error).toBeUndefined();
      cut = r.doc;
    }
    cut = resew(cut);
    const a = garmentMeasurements(whole);
    const b = garmentMeasurements(cut);
    expect(b.warnings).toEqual([]);
    for (const k of ["cintura", "quadril", "coxa", "joelho", "boca", "lateral", "gancho_frente"] as const) expect(Math.abs(b.values[k]! - a.values[k]!), k).toBeLessThan(0.5);
  });

  it("cós costurado mas ainda sem posição: a altura fica sem começo, com o aviso", () => {
    const base = calca();
    const cos: Piece = { id: "cos", name: "Cós", points: { A: { x: 0, y: -60 }, B: { x: 200, y: -60 }, C: { x: 200, y: -20 }, D: { x: 0, y: -20 } }, start: "A", outline: [line("B"), line("C"), line("D"), line("A")], seamAllowance: 10 };
    const r = garmentMeasurements({ ...base, pieces: [...base.pieces, cos], seams: [...base.seams, { id: "c", a: { piece: "cos", segment: 2 }, b: { piece: "frente", segment: 0 }, direction: "opposite" }] });
    expect(r.values.quadril).toBeUndefined();
    expect(r.warnings.join()).toContain("a cintura no molde");
  });

  it("cada tamanho cresce o passo da gradação: 4 partes no corpo, 2 na perna", () => {
    const [p, m, gg] = SIZES.map((s) => garmentMeasurements(calca(), s).values);
    for (const [a, b] of [[p!, m!], [m!, gg!]] as const) {
      expect(b.cintura! - a.cintura!).toBeCloseTo(40, 1);
      expect(b.quadril! - a.quadril!).toBeCloseTo(40, 1);
      expect(b.coxa! - a.coxa!).toBeCloseTo(20, 1);
      expect(b.entrepernas).toBe(a.entrepernas);
    }
  });

  it("as duas pernas desenhadas, sem cortar par: cintura e boca iguais; o que depende do gancho fica de fora", () => {
    const doc = calca();
    const uma = garmentMeasurements(doc).values;
    const solta = (p: Piece, leg: "esquerda" | "direita"): Piece => {
      const q: Piece = { ...p, id: `${p.id}-${leg}`, placement: { ...p.placement!, leg } };
      delete q.cutPair;
      return q;
    };
    const ref = (piece: string, leg: string, segment: number) => ({ piece: `${piece}-${leg}`, segment });
    const duas: PatternDocument = {
      ...doc,
      pieces: doc.pieces.flatMap((p) => [solta(p, "esquerda"), solta(p, "direita")]),
      seams: ["esquerda", "direita"].flatMap((leg) =>
        SEAMS.slice(0, 2).map((s) => ({ ...s, id: `${s.id}-${leg}`, a: ref(s.a.piece, leg, s.a.segment), b: ref(s.b.piece, leg, s.b.segment) })),
      ),
    };
    const r = garmentMeasurements(duas);
    expect(r.values).toEqual({ cintura: uma.cintura, boca: uma.boca });
    expect(r.warnings.join()).toContain("gancho não foi reconhecido");
  });

  it("pence fecha na cintura e some abaixo da ponta", () => {
    const doc = calca();
    doc.pieces[1]!.darts = [{ id: "d1", segment: 0, t: 0.5, width: 20, depth: 100 }];
    const { values } = garmentMeasurements(doc);
    expect(values.cintura).toBeCloseTo(2 * (200 + 220), 1);
    expect(values.quadril).toBeCloseTo(2 * (235 + 275), 1);
    // A pence que passa do quadril tira dali só o que ainda está aberto (metade a 196 de 392).
    doc.pieces[1]!.darts = [{ id: "d1", segment: 0, t: 0.5, width: 20, depth: 392 }];
    expect(garmentMeasurements(doc).values.quadril).toBeCloseTo(2 * (235 + 265), 1);
  });

  it("forro e parte sem posição ficam de fora, com aviso", () => {
    const doc = calca();
    const base = garmentMeasurements(doc).values;
    const bolso: Piece = { ...perna("frente", 100), id: "bolso", name: "Saco do bolso" };
    delete bolso.placement;
    doc.pieces.push({ ...perna("frente", 200), id: "forro", name: "Forro", fabricRole: "forro" }, bolso);
    const r = garmentMeasurements(doc);
    expect(r.values).toEqual(base);
    expect(r.warnings[0]).toContain("Forro, Saco do bolso");
  });

  it("perna curta: sem joelho, com aviso", () => {
    const doc = calca();
    for (const p of doc.pieces) {
      const dy = p.points.A!.y;
      p.points.F!.y = 400 + dy;
      p.points.G!.y = 400 + dy;
    }
    const r = garmentMeasurements(doc);
    expect(r.values.joelho).toBeUndefined();
    expect(r.values.coxa).toBeGreaterThan(0);
    expect(r.warnings.join()).toContain("Joelho");
  });

  it("saia na dobra: cintura e barra inteiras; o quadril não tem altura segura", () => {
    const r = garmentMeasurements(saia());
    expect(r.values.cintura).toBeCloseTo(800, 1);
    expect(r.values.barra).toBeCloseTo(1000, 1);
    expect(r.values.quadril).toBeUndefined();
    expect(r.warnings.join()).toContain("Quadril");
  });

  it("só a frente no molde: a volta não sai pela metade", () => {
    const doc = saia();
    doc.pieces.pop();
    doc.seams = [];
    const r = garmentMeasurements(doc);
    expect(r.values.cintura).toBeUndefined();
    expect(r.warnings.join()).toContain("falta a frente ou as costas");
  });

  it("partes ainda sem costura continuam uma roupa só", () => {
    const doc = saia();
    doc.seams = [];
    expect(garmentMeasurements(doc).values.cintura).toBeCloseTo(800, 1);
  });

  it("depois da lavanderia: volta pela trama, comprimento pelo urdume, pence junto", () => {
    const doc = calca();
    doc.pieces[1]!.darts = [{ id: "d1", segment: 0, t: 0.5, width: 20, depth: 100 }];
    const antes = garmentMeasurements(doc).values;
    const depois = garmentMeasurements(washedPattern(doc, 3, 10)).values;
    expect(depois.cintura! / antes.cintura!).toBeCloseTo(0.9, 3);
    expect(depois.boca! / antes.boca!).toBeCloseTo(0.9, 3);
    expect(depois.entrepernas! / antes.entrepernas!).toBeCloseTo(0.97, 3);
  });

  it("molde compensado volta, lavado, às medidas de antes da compensação", () => {
    const doc = calca();
    // Fio inclinado nas costas: cada parte encolhe no seu.
    doc.pieces[1]!.grainline = { from: { x: 0, y: 0 }, to: { x: 60, y: 400 } };
    const alvo = garmentMeasurements(doc, "G").values;
    const { doc: ampliado, error } = applyShrinkage(doc, { warpPct: 3, weftPct: 8 }, "2026-12-18T00:00:00Z");
    expect(error).toBeUndefined();
    const lavado = garmentMeasurements(washedPattern(ampliado, 3, 8), "G").values;
    expect(Object.keys(lavado)).toEqual(Object.keys(alvo));
    for (const [k, v] of Object.entries(alvo)) expect(Math.abs(lavado[k as keyof typeof lavado]! - v)).toBeLessThanOrEqual(0.6);
  });
});
