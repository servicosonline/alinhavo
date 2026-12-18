import { setBaseSize, setSizes, type PatternDocument } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { saia } from "./fixture";
import { buildMarkerLayout } from "./layout";
import { nest } from "./nest";
import { blocksNestPieces, patternNestPieces } from "./pattern";

/** A saia separada em dois "blocos": P–M e G (como splitBlocks faz com regular e plus). */
function blocos(): [PatternDocument, PatternDocument] {
  const d = saia();
  return [setSizes(d, ["P", "M"]), setSizes(setBaseSize(d, "G"), ["G"])];
}

describe("encaixe com dois blocos (12.10)", () => {
  it("cada tamanho sai do seu bloco, igual ao molde inteiro", () => {
    const [reg, plus] = blocos();
    const demand = { P: 1, G: 2 };
    const pieces = blocksNestPieces([reg, plus], demand);
    const todos = patternNestPieces(saia(), demand);
    expect(pieces.map((p) => p.id).sort()).toEqual(todos.map((p) => p.id).sort());
    for (const p of pieces) {
      const q = todos.find((t) => t.id === p.id)!;
      expect(p.quantity).toBe(q.quantity);
      expect(p.outline.length).toBe(q.outline.length);
      p.outline.forEach((pt, i) => {
        expect(pt.x).toBeCloseTo(q.outline[i]!.x, 6);
        expect(pt.y).toBeCloseTo(q.outline[i]!.y, 6);
      });
    }
  });

  it("o risco dos dois blocos se confere de novo pelas mesmas peças", () => {
    const [reg, plus] = blocos();
    const settings = { widthMm: 1500, gapMm: 0, oneWay: false, demand: { M: 1, G: 1 } };
    const pieces = blocksNestPieces([reg, plus], settings.demand);
    const result = nest(pieces, settings);
    const layout = buildMarkerLayout(blocksNestPieces([reg, plus], settings.demand), result.placements, settings);
    expect(layout.efficiency).toBeGreaterThan(0);
  });

  it("recusa tamanho que não está em bloco nenhum e tamanho repetido nos dois", () => {
    const [reg, plus] = blocos();
    expect(() => blocksNestPieces([reg, plus], { GG: 1 })).toThrow(/não existe/);
    expect(() => blocksNestPieces([reg, saia()], { P: 1 })).toThrow(/nos dois blocos/);
  });
});
