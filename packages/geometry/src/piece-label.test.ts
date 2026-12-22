import { describe, expect, it } from "vitest";
import type { Piece } from "./pattern";
import { cutText, LABEL_CHAR_WIDTH, LABEL_LINE_HEIGHT, labelObstacles, labelSizeText, labelSpot, pieceLabel } from "./piece-label";

const frente: Piece = {
  id: "frente",
  name: "Frente",
  points: { A: { x: 0, y: 0 }, B: { x: 200, y: 0 }, C: { x: 200, y: 600 }, D: { x: 0, y: 600 } },
  start: "A",
  outline: [
    { kind: "line", to: "B" },
    { kind: "line", to: "C" },
    { kind: "line", to: "D" },
    { kind: "line", to: "A" },
  ],
  seamAllowance: 10,
  grainline: { from: { x: 100, y: 100 }, to: { x: 100, y: 500 } },
};
const ret = (w: number, h: number) => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
];

describe("pieceLabel", () => {
  it("referência, parte, tamanho, tecido e quantas cortar", () => {
    expect(pieceLabel({ ...frente, fold: 3 }, ["M"], { reference: "SA-01", fabricName: "Linho cru", title: "Saia" })).toEqual([
      "Ref. SA-01",
      "Frente",
      "Tamanho M",
      "Tecido: Linho cru",
      "Cortar 1 na dobra",
    ]);
  });

  it("sem referência, o nome do molde; o tecido do produto não vale para o forro", () => {
    const l = pieceLabel({ ...frente, cutPair: true, fabricRole: "forro" }, ["P", "M"], { fabricName: "Linho", title: "Calça" });
    expect(l).toEqual(["Calça", "Frente", "Tamanhos P, M", "Tecido 2 · Forro", "Cortar 2 (par espelhado)"]);
    expect(pieceLabel(frente, ["M"])).toEqual(["Frente", "Tamanho M", "Tecido 1 · Principal", "Cortar 1"]);
  });

  it("grade comprida e nome comprido cabem numa linha", () => {
    expect(labelSizeText(["36", "38", "40", "42", "44"])).toBe("Tamanhos 36 a 44");
    expect(pieceLabel({ ...frente, name: "x".repeat(80) }, ["M"])[0]!.length).toBe(36);
    expect(cutText(frente)).toBe("Cortar 1");
  });
});

describe("labelSpot", () => {
  const lines = pieceLabel(frente, ["M"], { reference: "SA-01" });
  const box = (s: ReturnType<typeof labelSpot>) => {
    const a = (Math.max(...lines.map((l) => l.length)) * LABEL_CHAR_WIDTH * s.height) / 2;
    const b = (lines.length * LABEL_LINE_HEIGHT * s.height) / 2;
    const [hw, hh] = s.angle === 0 ? [a, b] : [b, a];
    return { x0: s.center.x - hw, x1: s.center.x + hw, y0: s.center.y - hh, y1: s.center.y + hh };
  };

  it("fica dentro da parte e não cobre o fio", () => {
    const s = labelSpot(ret(200, 600), lines, labelObstacles(frente));
    const b = box(s);
    expect(s.fits).toBe(true);
    expect(b.x0 > 100 || b.x1 < 100 || b.y0 > 500 || b.y1 < 100).toBe(true);
    expect(b.x0).toBeGreaterThanOrEqual(0);
    expect(b.x1).toBeLessThanOrEqual(200);
  });

  it("parte estreita e comprida: texto de pé", () => {
    const s = labelSpot(ret(45, 800), lines);
    expect([s.fits, s.angle]).toEqual([true, 90]);
  });

  it("contorno em L: não cai no vão", () => {
    const L = [
      { x: 0, y: 0 },
      { x: 120, y: 0 },
      { x: 120, y: 400 },
      { x: 500, y: 400 },
      { x: 500, y: 520 },
      { x: 0, y: 520 },
    ];
    const b = box(labelSpot(L, lines));
    expect(b.x1 <= 120 || b.y0 >= 400).toBe(true);
  });

  it("só cabe por cima dos obstáculos: sai mesmo assim (papel), e diz que não está livre", () => {
    const wall = Array.from({ length: 121 }, (_, i) => [{ x: 0, y: i * 5 }, { x: 200, y: i * 5 }] as const);
    expect(labelSpot(ret(200, 600), lines, wall)).toMatchObject({ fits: true, clear: false });
    expect(labelSpot(ret(200, 600), lines, labelObstacles(frente)).clear).toBe(true);
    expect(labelSpot(ret(200, 600), lines).clear).toBe(true);
  });

  it("parte minúscula: avisa que não coube e fica dentro dela", () => {
    const s = labelSpot(ret(12, 12), lines);
    expect([s.fits, s.clear]).toEqual([false, false]);
    expect(s.center.x).toBeGreaterThan(0);
    expect(s.center.x).toBeLessThan(12);
  });
});
