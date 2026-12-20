import { applyShrinkage, flattenOutline, garmentAtSize, moveSegment, polygonArea, type PatternDocument } from "@alinhavo/geometry";
import { meshPiece } from "@alinhavo/cloth";
import { describe, expect, it } from "vitest";
import { exampleDocument, EXAMPLES, lookExamples } from "../examples";
import { FINISH_MESH_SPACING, PROVA_MESH_SPACING } from "./protocol";

/**
 * A malha nunca trava nem recusa (Fase 13.2): todo exemplo, ajustado e com
 * encolhimento, em todos os tamanhos, nas malhas da Prévia e do Acabamento.
 *
 * O `check` roda uma amostra; a varredura inteira (~3 min) sai com
 * `VARREDURA=1 npm test -w @alinhavo/web -- mesh-sweep`.
 */
const FULL = process.env.VARREDURA === "1";

const shrink = (doc: PatternDocument, warpPct: number, weftPct: number) =>
  warpPct || weftPct ? applyShrinkage(doc, { warpPct, weftPct }, "2026-12-19T00:00:00Z").doc : doc;

/** Ajuste das bordas dadas (ou das pares, fora a dobra) em todas as partes. */
function adjust(doc: PatternDocument, mm: number, segments?: number[]): PatternDocument {
  let next = doc;
  if (mm === 0) return next;
  for (const p of doc.pieces) {
    const list = segments ?? p.outline.map((_, i) => i).filter((i) => i > 0 && i % 2 === 0 && i !== p.fold);
    for (const i of list) next = moveSegment(next, p.id, i, mm);
  }
  return next;
}

function meshAt(doc: PatternDocument, size: string, only: string | null, spacing: number) {
  const g = garmentAtSize(doc, size);
  for (const piece of g.pieces.filter((p) => p.placement && (!only || p.id === only))) {
    const m = meshPiece(piece, { spacing, mirror: g.foldLine[piece.id] });
    // A borda reamostrada corta as curvas por cordas: a área fica a menos de 1% da do contorno na malha do
    // Acabamento. Na da Prévia (30 mm) a peça pequena e curva perde mais (espelho do bolso da calça completa:
    // até 1,65%, contra 0,43% a 15 mm), então ali o limite é 2%.
    const area = m.restArea.reduce((a, b) => a + b, 0);
    const tolerance = spacing > FINISH_MESH_SPACING ? 0.02 : 0.01;
    expect(Math.abs(area / Math.abs(polygonArea(flattenOutline(piece).polygon)) - 1), `${piece.id} ${size} ${spacing}`).toBeLessThan(tolerance);
  }
}

describe("casos que travaram ou falharam na Prova", { timeout: 60_000 }, () => {
  const calca = exampleDocument("calca");
  const sides = [2, 4];

  it("ajuste de −1 mm e encolhimento 3%/1%: a frente M a 30 mm não terminava nunca", () => {
    meshAt(shrink(adjust(calca, -1, sides), 3, 1), "M", "calca-frente", PROVA_MESH_SPACING);
  });

  it("encolhimento 3%/1% e ajuste de −10 mm: as costas M a 15 mm recusavam no Acabar", () => {
    meshAt(adjust(shrink(calca, 3, 1), -10, sides), "M", "calca-costas", FINISH_MESH_SPACING);
  });

  it("blusa só com encolhimento 1%/3%: as costas (na dobra) recusavam em todos os tamanhos", () => {
    const blusa = shrink(exampleDocument("blusa"), 1, 3);
    for (const size of blusa.sizes) meshAt(blusa, size, "blusa-costas", FINISH_MESH_SPACING);
  });

  it.each(["P", "M", "G"])("a malha da reserva também sai espelhada pela dobra (senão a roupa assenta torta), %s", (size) => {
    const g = garmentAtSize(shrink(exampleDocument("blusa"), 1, 3), size);
    const piece = g.pieces.find((p) => p.id === "blusa-costas")!;
    const fold = g.foldLine[piece.id]!;
    const m = meshPiece(piece, { spacing: FINISH_MESH_SPACING, mirror: fold });
    const len = Math.hypot(fold.to.x - fold.from.x, fold.to.y - fold.from.y);
    const [dx, dy] = [(fold.to.x - fold.from.x) / len, (fold.to.y - fold.from.y) / len];
    const n = m.positions.length / 2;
    const at = (i: number) => ({ x: m.positions[i * 2]!, y: m.positions[i * 2 + 1]! });
    const twin = Array.from({ length: n }, (_, i) => {
      const p = at(i);
      const t = (p.x - fold.from.x) * dx + (p.y - fold.from.y) * dy;
      const r = { x: 2 * (fold.from.x + t * dx) - p.x, y: 2 * (fold.from.y + t * dy) - p.y };
      return Array.from({ length: n }, (_, j) => j).findIndex((j) => Math.hypot(at(j).x - r.x, at(j).y - r.y) < 1e-6);
    });
    expect(twin.filter((j) => j < 0)).toHaveLength(0);
    const key = (t: number[]) => [...t].sort((a, b) => a - b).join(",");
    const tris = Array.from({ length: m.triangles.length / 3 }, (_, k) => [0, 1, 2].map((c) => m.triangles[k * 3 + c]!));
    const all = new Set(tris.map(key));
    expect(tris.filter((t) => !all.has(key(t.map((i) => twin[i]!))))).toHaveLength(0);
  });
});

describe("varredura de ajustes × encolhimentos × tamanhos", () => {
  const docs = [...EXAMPLES.map((e) => [e.id, exampleDocument(e.id)] as const), ...lookExamples().filter((e) => e.id === "saia-ampla").map((e) => [e.id, e.doc] as const)];
  const adjustments = FULL ? Array.from({ length: 26 }, (_, i) => 4 - i) : [0, -10];
  const shrinkages = FULL ? [[0, 0], [3, 1], [5, 2], [1, 3], [8, 3]] : [[0, 0], [3, 1], [1, 3]];

  it.each(docs)("%s", { timeout: FULL ? 600_000 : 60_000 }, (_id, doc) => {
    for (const [warp, weft] of shrinkages as [number, number][]) {
      for (const mm of adjustments) {
        const variants = [shrink(adjust(doc, mm), warp, weft)];
        // A ordem muda os décimos de mm, e foi deles que as falhas vieram.
        if (FULL && mm !== 0 && warp) variants.push(adjust(shrink(doc, warp, weft), mm));
        for (const v of variants) for (const size of v.sizes) for (const spacing of [PROVA_MESH_SPACING, FINISH_MESH_SPACING]) meshAt(v, size, null, spacing);
      }
    }
  });
});
