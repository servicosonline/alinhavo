import { garmentAtSize } from "@alinhavo/geometry";
import { meshPiece } from "@alinhavo/cloth";
import { describe, expect, it } from "vitest";
import { EXAMPLES, exampleDocument, lookExamples } from "../examples";
import { FINISH_MESH_SPACING, PROVA_MESH_SPACING } from "./protocol";

/**
 * O Acabamento usa uma malha mais fina que a da Prévia, e o gerador de malha
 * já quebrou em espaçamentos finos (a 12 e a 8 mm as costas da calça;
 * `docs/13-medida-do-solver.md`). Todo molde de exemplo, em todo tamanho,
 * precisa virar malha no espaçamento do Acabamento, como o Worker faz.
 */
// Conta pura, mas pesada: com os outros testes em paralelo, passa dos 5 s do padrão.
describe("malha do Acabamento", { timeout: 60_000 }, () => {
  const docs = [...EXAMPLES.map((e) => [e.id, exampleDocument(e.id)] as const), ...lookExamples().map((e) => [`look ${e.id}`, e.doc] as const)];

  it.each(docs)("%s vira malha em todos os tamanhos", (_id, doc) => {
    for (const size of doc.sizes) {
      const g = garmentAtSize(doc, size);
      for (const piece of g.pieces.filter((p) => p.placement)) {
        const fine = meshPiece(piece, { spacing: FINISH_MESH_SPACING, mirror: g.foldLine[piece.id] });
        const coarse = meshPiece(piece, { spacing: PROVA_MESH_SPACING, mirror: g.foldLine[piece.id] });
        // Mais fina de verdade: perto de (30 ÷ 15)² = 4 vezes os vértices. Na parte pequena (espelho do bolso, cós) quase
        // todos estão na borda, que cresce só (30 ÷ 15) vezes.
        const small = coarse.boundaryCount > 0.6 * (coarse.positions.length / 2);
        expect(fine.positions.length, `${piece.id} em ${size}`).toBeGreaterThan((small ? 1.8 : 2.5) * coarse.positions.length);
        expect(fine.triangles.length).toBeGreaterThan(0);
      }
    }
  }, 30_000);
});
