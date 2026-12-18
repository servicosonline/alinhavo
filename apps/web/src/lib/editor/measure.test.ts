import { describe, expect, it } from "vitest";
import { exampleDocument } from "../examples";
import { measureReading, measureText, nextPicks } from "./measure";

describe("ferramenta Medir", () => {
  it("o terceiro clique começa outra medida; o mesmo ponto duas vezes não conta", () => {
    const a = { pieceId: "p", pointId: "A" };
    const b = { pieceId: "p", pointId: "B" };
    const c = { pieceId: "q", pointId: "C" };
    expect(nextPicks([], a)).toEqual([a]);
    expect(nextPicks([a], a)).toEqual([a]);
    expect(nextPicks([a], b)).toEqual([a, b]);
    expect(nextPicks([a, b], c)).toEqual([c]);
  });

  it("mede reta e contorno na mesma parte, no tamanho da tela", () => {
    const doc = exampleDocument("saia");
    const piece = doc.pieces[0]!;
    const [p1, p2] = Object.keys(piece.points);
    const picks = [
      { pieceId: piece.id, pointId: p1! },
      { pieceId: piece.id, pointId: p2! },
    ];
    const base = measureReading(doc, doc.baseSize, picks)!;
    expect(base.straight!.distance).toBeGreaterThan(0);
    expect(base.outline!.forward + base.outline!.backward).toBeGreaterThan(base.straight!.distance);
    expect(measureText(base)).toMatch(/^Reta .* cm · ΔX .* · ΔY .* · Pelo contorno .* cm \(ou .* cm pelo outro lado\)$/);
    const other = doc.sizes.find((s) => s !== doc.baseSize)!;
    expect(measureReading(doc, other, picks)).not.toEqual(base);
  });

  it("entre partes diferentes, só a reta", () => {
    const doc = exampleDocument("calca");
    const [a, b] = doc.pieces;
    const r = measureReading(doc, doc.baseSize, [
      { pieceId: a!.id, pointId: Object.keys(a!.points)[0]! },
      { pieceId: b!.id, pointId: Object.keys(b!.points)[0]! },
    ])!;
    expect(r.outline).toBeNull();
    expect(measureText(r)).not.toMatch(/contorno/);
  });

  it("textos de quem ainda está escolhendo", () => {
    const doc = exampleDocument("saia");
    const piece = doc.pieces[0]!;
    expect(measureText(null)).toBe("Clique no primeiro ponto.");
    expect(measureText(measureReading(doc, doc.baseSize, [{ pieceId: piece.id, pointId: piece.start }]))).toMatch(/clique no segundo ponto/);
    expect(measureReading(doc, doc.baseSize, [{ pieceId: "x", pointId: "y" }])).toBeNull();
  });
});
