import { flattenOutline, holeShapes, internalLineShapes, pieceAtSize, type PatternDocument } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { exportDxfAama } from "./dxf";
import { importDxfAama } from "./dxf-import";

const samplePattern: PatternDocument = {
  schema: 8,
  unit: "mm",
  sizes: ["P", "M", "G"],
  baseSize: "M",
  pieces: [
    {
      id: "frente",
      name: "Frente Corpo",
      points: {
        a: { x: 0, y: 0 },
        b: { x: 240, y: 0 },
        c: { x: 240, y: 500 },
        d: { x: 0, y: 500 },
      },
      start: "a",
      outline: [
        { kind: "line", to: "b" },
        { kind: "line", to: "c" },
        { kind: "line", to: "d" },
        { kind: "line", to: "a" },
      ],
      seamAllowance: 10,
      grainline: { from: { x: 120, y: 80 }, to: { x: 120, y: 420 } },
      notches: [{ id: "n1", segment: 1, t: 0.5 }],
      cutPair: true,
      fabricRole: "forro",
      grading: {
        b: { P: { x: -10, y: 0 }, G: { x: 10, y: 0 } },
        c: { P: { x: -10, y: -15 }, G: { x: 10, y: 15 } },
        d: { P: { x: 0, y: -15 }, G: { x: 0, y: 15 } },
      },
    },
  ],
  seams: [],
};

const bbox = (pts: { x: number; y: number }[]) => ({
  width: Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)),
  height: Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y)),
});

describe("importDxfAama", () => {
  it("faz round-trip de um DXF-AAMA exportado com múltiplos tamanhos, margem, fio, piques e tecido", () => {
    const dxf = exportDxfAama(samplePattern, { styleName: "Blusa Teste", sizes: ["P", "M", "G"] });
    const res = importDxfAama(dxf);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.styleName).toBe("Blusa Teste");
    expect(res.doc.sizes).toEqual(["P", "M", "G"]);
    expect(res.doc.baseSize).toBe("M");
    expect(res.doc.pieces).toHaveLength(1);

    const p = res.doc.pieces[0]!;
    expect(p.name).toBe("Frente Corpo");
    expect(p.cutPair).toBe(true);
    expect(p.fabricRole).toBe("forro");
    expect(Math.abs(p.seamAllowance - 10)).toBeLessThanOrEqual(0.5);
    expect(p.grainline).toBeDefined();
    expect(p.notches).toHaveLength(1);

    const bb = bbox(flattenOutline(p).polygon);
    expect(Math.abs(bb.width - 240)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(bb.height - 500)).toBeLessThanOrEqual(0.5);

    expect(p.grading).toBeDefined();
    const gValues = Object.values(p.grading!);
    expect(gValues.some((rule) => rule.G?.x === 10 && rule.P?.x === -10)).toBe(true);
  });

  it("converte automaticamente polegadas ($INSUNITS=1) para milímetros", () => {
    const inchDxf = [
      "0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "1", "0", "ENDSEC",
      "0", "SECTION", "2", "ENTITIES",
      "0", "LWPOLYLINE", "8", "1", "70", "1",
      "10", "0", "20", "0",
      "10", "10", "20", "0",
      "10", "10", "20", "-20",
      "10", "0", "20", "-20",
      "0", "ENDSEC", "0", "EOF",
    ].join("\n");
    const res = importDxfAama(inchDxf);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.warnings).toHaveLength(1);
    const bb = bbox(flattenOutline(res.doc.pieces[0]!).polygon);
    expect(Math.abs(bb.width - 254)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(bb.height - 508)).toBeLessThanOrEqual(0.5);
  });

  it("linhas internas (camada 8) e furos (camada 13) vão e voltam, graduados pelo ponto", () => {
    const withInternals: PatternDocument = {
      ...samplePattern,
      pieces: [
        {
          ...samplePattern.pieces[0]!,
          lines: [
            { id: "L1", from: { anchor: "a", offset: { x: 40, y: 100 } }, to: { anchor: "b", offset: { x: -40, y: 100 } } },
            { id: "L2", from: { anchor: "d", offset: { x: 30, y: -120 } }, to: { anchor: "c", offset: { x: -30, y: -120 } }, c1: { x: 60, y: 60 }, c2: { x: -60, y: 60 } },
          ],
          holes: [{ id: "F1", anchor: "c", offset: { x: -60, y: -200 }, diameter: 4 }],
        },
      ],
    };
    const dxf = exportDxfAama(withInternals, { styleName: "Teste", date: new Date(2026, 11, 16) });
    const res = importDxfAama(dxf);
    if (!res.ok) throw new Error(res.error);
    const piece = res.doc.pieces[0]!;
    const want = withInternals.pieces[0]!;
    for (const size of ["M", "G"]) {
      const got = internalLineShapes(pieceAtSize(piece, size));
      const exp = internalLineShapes(pieceAtSize(want, size));
      expect(got).toHaveLength(2);
      for (let i = 0; i < 2; i++) {
        expect(got[i]!.from.x).toBeCloseTo(exp[i]!.from.x, 0);
        expect(got[i]!.from.y).toBeCloseTo(exp[i]!.from.y, 0);
        expect(got[i]!.to.x).toBeCloseTo(exp[i]!.to.x, 0);
        expect(got[i]!.to.y).toBeCloseTo(exp[i]!.to.y, 0);
      }
      expect(Boolean(got[1]!.c1)).toBe(true);
      const [h] = holeShapes(pieceAtSize(piece, size));
      const [hw] = holeShapes(pieceAtSize(want, size));
      expect(h!.center.x).toBeCloseTo(hw!.center.x, 0);
      expect(h!.center.y).toBeCloseTo(hw!.center.y, 0);
    }
    // O contorno continua o mesmo (a camada 8 não vira mais contorno).
    expect(Object.keys(piece.points)).toHaveLength(4);
  });

  it("rejeita conteúdo inválido com mensagem clara", () => {
    const res = importDxfAama("nao e um dxf");
    expect(res.ok).toBe(false);
  });
});
