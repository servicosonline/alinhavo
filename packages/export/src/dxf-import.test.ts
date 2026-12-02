import { flattenOutline, type PatternDocument } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { exportDxfAama } from "./dxf";
import { importDxfAama } from "./dxf-import";

const samplePattern: PatternDocument = {
  schema: 7,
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

  it("rejeita conteúdo inválido com mensagem clara", () => {
    const res = importDxfAama("nao e um dxf");
    expect(res.ok).toBe(false);
  });
});
