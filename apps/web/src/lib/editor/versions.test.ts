import { comparePatterns, moveSegment, translatePiece } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { exampleDocument } from "../examples";
import { comparePieces, diffText, originText, restoreBlocked, versionDate } from "./versions";

const doc = exampleDocument("calca");

describe("versões do molde", () => {
  it("diz o que mudou em cm, com a medida da peça pronta", () => {
    const front = doc.pieces[0]!;
    const next = front.outline.reduce((d, _, i) => (d === doc ? moveSegment(d, front.id, i, 10) : d), doc);
    const text = diffText(comparePatterns(doc, next));
    expect(text[0]).toMatch(new RegExp(`^${front.name}: contorno mudou até \\d+(,\\d+)? cm$`));
    expect(text.some((t) => t.includes("→"))).toBe(true);
    expect(diffText(comparePatterns(doc, doc))).toEqual([]);
  });

  it("sobrepõe a parte antiga na de agora, também se ela foi arrastada", () => {
    const id = doc.pieces[0]!.id;
    const moved = translatePiece(doc, id, { x: 500, y: 30 });
    for (const size of doc.sizes) expect(comparePieces(doc, moved, size)![0]!.points).toEqual(comparePieces(moved, moved, size)![0]!.points);
    expect(comparePieces(doc, moved, "XGG")).toBeNull();
  });

  it("não volta para antes da separação em blocos", () => {
    expect(restoreBlocked(doc, [])).toBeNull();
    expect(restoreBlocked(doc, ["GG", "G"])).toContain("G já está no outro bloco");
  });

  it("data de Brasília e origem", () => {
    expect(versionDate("2026-12-29T01:05:00Z")).toBe("28/12/2026 22:05");
    expect(originText("editor")).toBeNull();
    expect(originText("prova")).toBe("ajuste na Prova");
  });
});
