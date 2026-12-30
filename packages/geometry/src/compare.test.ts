import { describe, expect, it } from "vitest";
import { comparePatterns, pieceShift } from "./compare";
import { duplicatePiece } from "./construct";
import { addRectPiece, emptyDocument, moveSegment, removePiece, setSeamAllowance, translatePiece } from "./edit";
import { calcaDoc } from "./fixtures";
import { setSizes } from "./grading";
import { movePoints } from "./move-many";

const first = (d = calcaDoc()) => d.pieces[0]!.id;

describe("comparar versões", () => {
  it("igual, também com os campos em outra ordem (como volta do banco)", () => {
    const d = calcaDoc();
    const reordered = { ...d, pieces: d.pieces.map((p) => Object.fromEntries(Object.entries(p).reverse()) as unknown as typeof p) };
    expect(comparePatterns(d, reordered)).toEqual({ pieces: [], sizesChanged: false, seamsChanged: false, shrinkageChanged: false, measures: [] });
  });

  it("arrastar a parte no quadro não conta como mudança", () => {
    const d = calcaDoc();
    const moved = translatePiece(d, first(), { x: 300, y: 40 });
    expect(comparePatterns(d, moved).pieces).toEqual([]);
    expect(pieceShift(d.pieces[0]!, moved.pieces[0]!)).toEqual({ x: 300, y: 40 });
  });

  it("diz qual parte mudou e quanto, mesmo com ela em outro lugar do quadro", () => {
    const d = calcaDoc();
    const i = d.pieces[0]!.outline.findIndex((_, k) => moveSegment(d, first(), k, 8) !== d);
    const next = translatePiece(moveSegment(d, first(), i, 8), first(), { x: 100, y: 0 });
    const [c, ...rest] = comparePatterns(d, next).pieces;
    expect(rest).toEqual([]);
    expect(c).toMatchObject({ id: first(), kind: "mudou" });
    expect(c!.maxMm).toBeGreaterThan(3);
  });

  it("metade dos pontos descendo é a barra que mudou, não a parte que andou", () => {
    const { doc, pieceId } = addRectPiece(emptyDocument(), { name: "Cós", width: 100, height: 200, origin: { x: 0, y: 0 } });
    const hem = Object.entries(doc.pieces[0]!.points).filter(([, p]) => p.y === 200).map(([pointId]) => ({ pieceId, pointId }));
    const next = movePoints(doc, hem, { x: 0, y: 40 });
    expect(pieceShift(doc.pieces[0]!, next.pieces[0]!)).toEqual({ x: 0, y: 0 });
    expect(comparePatterns(doc, next).pieces).toMatchObject([{ kind: "mudou", maxMm: 40 }]);
  });

  it("só o embebimento da costura ou o encolhimento também é mudança", () => {
    const d = calcaDoc();
    expect(d.seams.length).toBeGreaterThan(0);
    const eased = { ...d, seams: d.seams.map((s, i) => (i === 0 ? { ...s, ease: 5 } : s)) };
    expect(comparePatterns(d, eased)).toMatchObject({ pieces: [], seamsChanged: true, shrinkageChanged: false });
    const shrunk = { ...d, shrinkage: { warpPct: 3, weftPct: 2, appliedAt: "2026-12-29" } };
    expect(comparePatterns(d, shrunk).shrinkageChanged).toBe(true);
  });

  it("margem é detalhe; parte nova, parte que saiu e grade aparecem", () => {
    const d = calcaDoc();
    expect(comparePatterns(d, setSeamAllowance(d, first(), 17)).pieces).toMatchObject([{ kind: "detalhe" }]);
    expect(comparePatterns(d, duplicatePiece(d, first()).doc).pieces).toMatchObject([{ kind: "nova" }]);
    expect(comparePatterns(d, removePiece(d, first())).pieces).toMatchObject([{ kind: "saiu", id: first() }]);
    expect(comparePatterns(d, setSizes(d, [...d.sizes, "XGG"])).sizesChanged).toBe(true);
  });
});
