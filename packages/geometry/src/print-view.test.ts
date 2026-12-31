import { describe, expect, it } from "vitest";
import { finishArea } from "./area-edit";
import { emptyDocument } from "./edit";
import { validatePattern, type PairMode, type PatternDocument, type Piece } from "./pattern";
import type { Point } from "./polygon";
import {
  addPrint,
  alignPrint,
  duplicatePrint,
  movePrint,
  movePrintLayer,
  printsOf,
  printSpot,
  printViews,
  renamePrint,
  resizePrint,
  rotatePrint,
  scalePrint,
  setPrintHidden,
  setPrintSpot,
  spotCorners,
  turnPrint,
  viewPrints,
} from "./print-view";
import { garmentAtSize } from "./unfold";

const IMAGE = { data: "data:image/png;base64,iVBORw0KGgo=" };
const SIZES = ["P", "M", "G"];
const by = (x: number, y = 0) => ({ P: { x: -x, y: -y }, M: { x: 0, y: 0 }, G: { x, y } });
const line = (to: string) => ({ kind: "line" as const, to });

/** Meia frente na dobra (x = 0), com a lateral e a barra andando na gradação. */
const front = (): Piece => ({
  id: "frente",
  name: "Frente",
  points: { N: { x: 0, y: 100 }, S: { x: 85, y: 0 }, A: { x: 232, y: 200 }, L: { x: 252, y: 640 }, C: { x: 0, y: 640 } },
  start: "N",
  outline: [line("S"), line("A"), line("L"), line("C"), line("N")],
  grading: { S: by(5), A: by(10, 5), L: by(10, 20), C: by(0, 20) },
  seamAllowance: 10,
  fold: 4,
  placement: { side: "frente", anchor: "ombro", offset: 0 },
});
/** Manga em par, torta de propósito: a cópia não é igual à desenhada. */
const sleeve = (): Piece => ({
  id: "manga",
  name: "Manga",
  points: { T: { x: 900, y: 0 }, B1: { x: 1075, y: 95 }, C1: { x: 1050, y: 220 }, C2: { x: 735, y: 230 }, B2: { x: 725, y: 90 } },
  start: "T",
  outline: [line("B1"), line("C1"), line("C2"), line("B2"), line("T")],
  grading: { B1: by(3, 2), C1: by(6), C2: by(-3), B2: by(-1.5, 2) },
  seamAllowance: 10,
  cutPair: true,
  placement: { side: "esquerda", anchor: "ombro", offset: 0, arm: "esquerda" },
});
const base = (): PatternDocument => ({ ...emptyDocument(SIZES, "M"), pieces: [front(), sleeve()] });
const viewOf = (doc: PatternDocument, key: string, size = "M") => printViews(doc, size).find((v) => v.key === key)!;
const near = (a: Point, b: Point) => {
  expect(a.x).toBeCloseTo(b.x, 1);
  expect(a.y).toBeCloseTo(b.y, 1);
};

/** Os lugares do teste: as duas metades da dobra, a parte de par e a cópia. */
const SPOTS = [
  { where: "metade desenhada da dobra", key: "frente", center: { x: 90, y: 210 } },
  { where: "metade espelhada da dobra", key: "frente", center: { x: -90, y: 210 } },
  { where: "perto da barra, na metade espelhada", key: "frente", center: { x: -40, y: 590 } },
  { where: "parte de par desenhada", key: "manga", center: { x: 930, y: 120 } },
  { where: "cópia do par", key: "manga~par", center: { x: 930, y: 120 } },
] as const;
const spotAt = (center: Point) => ({ center: { ...center }, width: 120, height: 60, rotation: 20 });
function put(key: string, center: Point, pairMode?: PairMode, size = "M") {
  const empty = base();
  const r = addPrint(empty, viewOf(empty, key, size), spotAt(center), IMAGE, { pairMode });
  return { doc: r.doc, id: r.finishId! };
}

describe("as peças abertas", () => {
  it("a dobra aparece inteira e o par, nas duas peças, com o lado do corpo", () => {
    const views = printViews(base(), "M");
    expect(views.map((v) => [v.key, v.name])).toEqual([
      ["frente", "Frente"],
      ["manga", "Manga (esquerda)"],
      ["manga~par", "Manga (direita)"],
    ]);
    expect(views[0]!.box).toEqual({ minX: -252, minY: 0, maxX: 252, maxY: 640 });
    expect(views[0]!.centerX).toBe(0);
  });

  it("a peça interna só aparece se já tem estampa", () => {
    const { doc } = put("frente", { x: 0, y: 200 });
    const inner = { ...doc, pieces: doc.pieces.map((p) => ({ ...p, internal: true as const })) };
    expect(printViews(inner, "M").map((v) => v.key)).toEqual(["frente"]);
  });
});

describe("ida e volta do lugar na peça aberta", () => {
  for (const { where, key, center } of SPOTS)
    it.each(SIZES)(`${where}, posta no %s`, (size) => {
      const { doc, id } = put(key, center, undefined, size);
      expect(validatePattern(doc)).toEqual([]);
      const view = viewOf(doc, key, size);
      const spot = printSpot(view, id)!;
      near(spot.center, center);
      expect([spot.width, spot.height, spot.rotation]).toEqual([120, 60, 20]);
      // Pôr de novo no mesmo lugar não muda nada: nem o ponto, nem o deslocamento.
      expect(setPrintSpot(doc, view, id, spot)).toBe(doc);
    });

  it.each(SPOTS)("$where: sai no mesmo lugar que na Prova, em P, M e G, em todo modo do par", ({ key, center }) => {
    for (const mode of [undefined, "espelhar", "esquerda", "direita"] as const) {
      const { doc, id } = put(key, center, mode);
      for (const size of SIZES) {
        const worn = garmentAtSize(doc, size).finishes;
        for (const view of printViews(doc, size)) {
          const seen = viewPrints(view).some((f) => f.id === id);
          const shape = worn.find((f) => f.piece === view.key && f.finishId === id)?.shape;
          expect(seen).toBe(!!shape);
          if (!seen || !shape || !("corners" in shape)) continue;
          const spot = printSpot(view, id)!;
          const c = spotCorners(spot);
          const drawn = spot.flipped ? [c[1], c[0], c[3], c[2]] : c;
          drawn.forEach((p, i) => near(p, shape.corners[i]!));
          expect(spot.flipped).toBe(mode === "espelhar" && view.copy);
        }
      }
    }
  });
});

describe("a que ponto a arte se prende", () => {
  it("na dobra, o logo fica à mesma distância do centro em P, M e G, nas duas metades", () => {
    for (const x of [100, -100]) {
      const { doc, id } = put("frente", { x, y: 190 });
      expect(finishArea(doc.pieces[0], id)!.anchor).toBe("N");
      for (const size of SIZES) {
        const view = viewOf(doc, "frente", size);
        expect(printSpot(view, id)!.center.x - view.centerX).toBeCloseTo(x, 6);
      }
    }
  });

  it("perto da barra segue a barra: a distância até ela não muda na gradação", () => {
    const { doc, id } = put("frente", { x: 0, y: 580 });
    for (const size of SIZES) {
      const view = viewOf(doc, "frente", size);
      expect(view.source.points.C!.y - printSpot(view, id)!.center.y).toBeCloseTo(60, 6);
    }
  });

  it("levar a arte do peito à barra troca o ponto, sem tirá-la de onde foi solta", () => {
    const { doc, id } = put("frente", { x: 0, y: 200 });
    const moved = movePrint(doc, viewOf(doc, "frente"), id, { x: 0, y: 380 });
    expect(finishArea(moved.pieces[0], id)!.anchor).toBe("C");
    near(printSpot(viewOf(moved, "frente"), id)!.center, { x: 0, y: 580 });
  });

  it("arte antiga presa à cava só passa para a dobra quando mexem nela", () => {
    const { doc, id } = put("frente", { x: -60, y: 200 });
    const old = { ...doc, pieces: doc.pieces.map((p) => (p.id === "frente" ? { ...p, finishes: p.finishes!.map((f) => ({ ...f, anchor: "A", offset: { x: -292, y: 0 } })) } : p)) } as PatternDocument;
    near(printSpot(viewOf(old, "frente"), id)!.center, { x: -60, y: 200 });
    const next = turnPrint(old, viewOf(old, "frente"), id);
    expect(finishArea(next.pieces[0], id)!.anchor).toBe("N");
    near(printSpot(viewOf(next, "frente"), id)!.center, { x: -60, y: 200 });
  });
});

describe("gestos: a arte vai para onde o ponteiro foi, também na cópia do par", () => {
  it.each(SPOTS)("$where", ({ key, center }) => {
    const { doc, id } = put(key, center);
    const view = viewOf(doc, key);
    const spot = printSpot(view, id)!;
    const after = (next: PatternDocument) => printSpot(viewOf(next, key), id)!;

    const moved = after(movePrint(doc, view, id, { x: 12, y: -8 }));
    expect(Math.abs(moved.center.x - (center.x + 12))).toBeLessThanOrEqual(0.51);
    expect(Math.abs(moved.center.y - (center.y - 8))).toBeLessThanOrEqual(0.51);

    // Um canto puxado: o oposto fica parado, e a arte cresce para o lado do ponteiro.
    for (const c of [0, 1, 2, 3] as const) {
      const before = spotCorners(spot);
      const away = { x: before[c].x - spot.center.x, y: before[c].y - spot.center.y };
      const big = after(resizePrint(doc, view, id, c, away));
      near(spotCorners(big)[(c + 2) % 4]!, before[(c + 2) % 4]!);
      expect(big.width).toBeGreaterThan(spot.width);
      expect(big.width / big.height).toBeCloseTo(2, 6);
    }

    // Um quarto de volta com o ponteiro, no sentido do relógio.
    const from = { x: spot.center.x, y: spot.center.y - 100 };
    const to = { x: spot.center.x + 100, y: spot.center.y };
    expect(after(rotatePrint(doc, view, id, from, to)).rotation).toBeCloseTo(110, 6);
    expect(after(turnPrint(doc, view, id)).rotation).toBe(110);
  });

  it("encaixa no meio só quando passa perto, e a seta de lado não mexe na altura", () => {
    const { doc, id } = put("frente", { x: 30, y: 200.4 });
    const view = viewOf(doc, "frente");
    const x = (next: PatternDocument) => printSpot(viewOf(next, "frente"), id)!.center.x;
    expect(x(movePrint(doc, view, id, { x: -26, y: 0 }, 5))).toBe(0);
    expect(x(movePrint(doc, view, id, { x: -20, y: 0 }, 5))).toBe(10);
    expect(printSpot(viewOf(movePrint(doc, view, id, { x: 1, y: 0 }), "frente"), id)!.center.y).toBeCloseTo(200.4, 6);
  });

  it("não deixa a arte sumir para fora da peça", () => {
    const { doc, id } = put("frente", { x: 0, y: 200 });
    const far = printSpot(viewOf(movePrint(doc, viewOf(doc, "frente"), id, { x: 9000, y: -9000 }), "frente"), id)!;
    expect(far.center.x).toBeLessThan(400);
    expect(far.center.y).toBeGreaterThan(-100);
  });

  it("alinha pela arte girada, e o lado é o que se vê na cópia", () => {
    for (const key of ["frente", "manga~par"]) {
      const { doc, id } = put(key, key === "frente" ? { x: 30, y: 200 } : { x: 900, y: 120 });
      const view = viewOf(doc, key);
      const box = (to: Parameters<typeof alignPrint>[3]) => {
        const c = spotCorners(printSpot(viewOf(alignPrint(doc, view, id, to), key), id)!);
        return { x0: Math.min(...c.map((p) => p.x)), x1: Math.max(...c.map((p) => p.x)), y0: Math.min(...c.map((p) => p.y)), y1: Math.max(...c.map((p) => p.y)) };
      };
      expect(box("esquerda").x0).toBeCloseTo(view.box.minX, 1);
      expect(box("direita").x1).toBeCloseTo(view.box.maxX, 1);
      expect(box("alto").y0).toBeCloseTo(view.box.minY, 1);
      expect(box("baixo").y1).toBeCloseTo(view.box.maxY, 1);
      const middle = box("meio");
      expect((middle.x0 + middle.x1) / 2).toBeCloseTo(view.centerX, 1);
    }
  });

  it("a medida digitada guarda a proporção e o centro", () => {
    const { doc, id } = put("frente", { x: -30, y: 200 });
    const spot = printSpot(viewOf(scalePrint(doc, viewOf(doc, "frente"), id, "height", 90), "frente"), id)!;
    expect([spot.width, spot.height]).toEqual([180, 90]);
    near(spot.center, { x: -30, y: 200 });
  });
});

describe("camadas", () => {
  const two = () => {
    const a = put("frente", { x: 0, y: 200 });
    const b = addPrint(a.doc, viewOf(a.doc, "frente"), spotAt({ x: 0, y: 300 }), IMAGE, { name: "Faixa" });
    return { doc: b.doc, a: a.id, b: b.finishId! };
  };
  const drawn = (doc: PatternDocument) => garmentAtSize(doc, "M").finishes.map((f) => f.finishId);

  it("trocar de lugar muda a ordem do desenho, e a de cima para no alto", () => {
    const { doc, a, b } = two();
    expect(drawn(doc)).toEqual([a, b]);
    const up = movePrintLayer(doc, "frente", a, "cima");
    expect(drawn(up)).toEqual([b, a]);
    expect(movePrintLayer(up, "frente", a, "cima")).toBe(up);
  });

  it("escondida sai da Prova e da tela, e volta igual", () => {
    const { doc, a, b } = two();
    const off = setPrintHidden(doc, "frente", a, true);
    expect(validatePattern(off)).toEqual([]);
    expect(drawn(off)).toEqual([b]);
    expect(viewPrints(viewOf(off, "frente")).map((f) => f.id)).toEqual([b]);
    expect(setPrintHidden(off, "frente", a, false)).toEqual(doc);
  });

  it("a cópia usa a mesma imagem e fica por cima", () => {
    const { doc, b } = two();
    const r = duplicatePrint(doc, viewOf(doc, "frente"), b);
    expect(r.doc.images).toHaveLength(1);
    expect(printsOf(r.doc.pieces[0]).at(-1)).toMatchObject({ id: r.finishId, name: "Faixa" });
    near(printSpot(viewOf(r.doc, "frente"), r.finishId!)!.center, { x: 10, y: 310 });
  });

  it("nome vazio tira o nome", () => {
    const { doc, b } = two();
    expect(printsOf(renamePrint(doc, "frente", b, "  ").pieces[0])[1]!.name).toBeUndefined();
  });
});

