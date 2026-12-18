import { buildMarkerLayout, nest, nestSearch, patternNestPieces } from "@alinhavo/nesting";
import { describe, expect, it } from "vitest";
import { exampleDocument } from "../examples";

/**
 * Medida do motor nos moldes de exemplo, 150 cm, dois sentidos (Fase 11.6). Números de 16/12/2026,
 * com 200 tentativas e a semente padrão (determinísticos):
 * - saia P1 M2 G2 (a do relatório do dono, 79,2% na passada): 80,6%. Com 10 peças de ~50 cm em 150 cm
 *   cabem 3 por coluna e sobra uma quarta coluna com uma peça só: o limite é a geometria, não a ordem;
 *   a mesma saia em P2 M2 G2 (12 peças) vai de 79,5% para 94,2%.
 * - calça P1 M2 G1: 64,8% → 73,2%; camiseta P1 M2 G1: 72,8% → 80,2%; conjunto: 64,5% → 74,5%.
 */
// A busca leva ~2 s por caso sozinha; com a suíte inteira em paralelo, bem mais.
describe("qualidade do encaixe nos exemplos", { timeout: 60_000 }, () => {
  const run = (id: Parameters<typeof exampleDocument>[0], demand: Record<string, number>) => {
    const pieces = patternNestPieces(exampleDocument(id), demand);
    return { once: nest(pieces, { widthMm: 1500 }), best: nestSearch(pieces, { widthMm: 1500, iterations: 200 }) };
  };

  it("saia P1 M2 G2: a busca passa dos 80% de referência que a passada não alcança", () => {
    const { once, best } = run("saia", { P: 1, M: 2, G: 2 });
    expect(once.efficiency).toBeLessThan(0.8);
    expect(best.efficiency).toBeGreaterThan(0.8);
  });

  it("saia P2 M2 G2: com a última coluna cheia, passa de 90%", () => {
    expect(run("saia", { P: 2, M: 2, G: 2 }).best.efficiency).toBeGreaterThan(0.9);
  });

  it("calça P1 M2 G1: ganha pelo menos 6 pontos sobre a passada", () => {
    const { once, best } = run("calca", { P: 1, M: 2, G: 1 });
    expect(best.efficiency - once.efficiency).toBeGreaterThan(0.06);
  });
});

/**
 * Regressão da Fase 12.16: a triangulação do Clipper devolvia só parte da blusa e da camiseta, e o motor
 * sobrepunha a frente e as costas em ~12 mm com o 90° liberado. O risco do motor passa na conferência do servidor.
 */
describe("o risco do motor nunca sobrepõe", { timeout: 60_000 }, () => {
  it.each(["blusa", "camiseta"] as const)("%s na contrafita, P1 M2 G1", (id) => {
    const demand = { P: 1, M: 2, G: 1 };
    const pieces = patternNestPieces(exampleDocument(id), demand);
    const settings = { widthMm: 1500, gapMm: 0, oneWay: false, rotationMode: "cross_grain" as const, demand };
    expect(() => buildMarkerLayout(pieces, nest(pieces, settings).placements, settings)).not.toThrow();
  });
});
