import { describe, expect, it } from "vitest";
import { duplicatePiece, mirrorPiece, parallelPiece } from "./construct";
import { cutPiece } from "./cut-join";
import { addRectPiece, emptyDocument, setInternal, setPieceFabricRole, setPlacement } from "./edit";
import { edgeNames } from "./edge-names";
import { garmentMeasurements } from "./garment-measurements";
import { loosePieces } from "./loose-pieces";
import { validatePattern } from "./pattern";
import { addSeam } from "./seams";
import { applyShrinkage } from "./shrinkage";

const at = (side: "frente" | "costas") => ({ side, anchor: "cintura", offset: 0 }) as const;

function skirt() {
  const a = addRectPiece(emptyDocument(["M"], "M"), { name: "Frente", width: 400, height: 600 });
  const b = addRectPiece(a.doc, { name: "Costas", width: 400, height: 600, origin: { x: 500, y: 0 } });
  return { doc: b.doc, frente: a.pieceId, costas: b.pieceId };
}

describe("partes soltas", () => {
  it("sem posição, depois sem costura, depois nada", () => {
    const { doc, frente, costas } = skirt();
    expect(loosePieces(doc).map((l) => l.kind)).toEqual(["sem-posicao", "sem-posicao"]);
    const one = setPlacement(doc, frente, at("frente"));
    // Uma parte só com posição não tem em que costurar.
    expect(loosePieces(one)).toEqual([{ pieceId: costas, name: "Costas", kind: "sem-posicao" }]);
    const both = setPlacement(one, costas, at("costas"));
    expect(loosePieces(both).map((l) => l.kind)).toEqual(["sem-costura", "sem-costura"]);
    const sewn = addSeam(both, { piece: frente, segment: 1 }, { piece: costas, segment: 3 }).doc;
    expect(loosePieces(sewn)).toEqual([]);
  });

  it("costurada mas sem posição continua fora da roupa", () => {
    const { doc, frente, costas } = skirt();
    const sewn = addSeam(setPlacement(doc, frente, at("frente")), { piece: frente, segment: 1 }, { piece: costas, segment: 3 }).doc;
    expect(loosePieces(sewn)).toEqual([{ pieceId: costas, name: "Costas", kind: "sem-posicao" }]);
  });

  it("forro e entretela sem posição ficam por dentro de propósito; contraste avisa", () => {
    const { doc, frente } = skirt();
    const kinds = (role: "forro" | "entretela" | "contraste") => loosePieces(setPieceFabricRole(doc, frente, role)).some((l) => l.pieceId === frente);
    expect(kinds("forro")).toBe(false);
    expect(kinds("entretela")).toBe(false);
    expect(kinds("contraste")).toBe(true);
  });
});

describe("peça interna", () => {
  it("marcar tira a posição, e pôr a posição desmarca", () => {
    const { doc, frente } = skirt();
    const on = setInternal(setPlacement(doc, frente, at("frente")), frente, true);
    expect(on.pieces[0]).toMatchObject({ internal: true });
    expect(on.pieces[0]!.placement).toBeUndefined();
    expect(validatePattern(on)).toEqual([]);
    expect(setInternal(on, frente, true)).toBe(on);
    const back = setPlacement(on, frente, at("frente"));
    expect(back.pieces[0]!.internal).toBeUndefined();
    expect(setInternal(on, frente, false).pieces[0]).toEqual(doc.pieces[0]);
  });

  it("duplicar, espelhar, afastar, encolher e cortar mantêm a marca", () => {
    const { doc, frente } = skirt();
    const on = setInternal(doc, frente, true);
    expect(duplicatePiece(on, frente).doc.pieces.filter((p) => p.internal)).toHaveLength(2);
    expect(mirrorPiece(on, frente, "vertical").pieces[0]!.internal).toBe(true);
    expect(parallelPiece(on, frente, 10).doc.pieces.at(-1)!.internal).toBe(true);
    const grain = { ...on, pieces: on.pieces.map((p) => ({ ...p, grainline: { from: { x: 10, y: 10 }, to: { x: 10, y: 300 } } })) };
    expect(applyShrinkage(grain, { warpPct: 3, weftPct: 2 }, "2026-12-20T00:00:00.000Z").doc.pieces[0]!.internal).toBe(true);
    expect(cutPiece(on, frente, { segment: 1, t: 0.5 }, { segment: 3, t: 0.5 }).doc.pieces.filter((p) => p.internal)).toHaveLength(2);
  });

  it("a validação recusa peça interna com posição ou com outro valor", () => {
    const { doc, frente } = skirt();
    const on = setInternal(doc, frente, true);
    const broken = { ...on, pieces: on.pieces.map((p) => (p.id === frente ? { ...p, placement: at("frente") } : p)) };
    expect(validatePattern(broken).join()).toContain("peça interna não tem posição");
    const wrong = { ...on, pieces: on.pieces.map((p) => (p.id === frente ? { ...p, internal: "sim" as unknown as true } : p)) };
    expect(validatePattern(wrong).join()).toContain("peça interna inválida");
  });

  it("não avisa, não ganha nome de borda e não entra nos avisos das medidas", () => {
    const { doc, frente, costas } = skirt();
    const placed = setPlacement(doc, frente, at("frente"));
    expect(garmentMeasurements(placed).warnings.join()).toContain("Costas");
    const inside = setInternal(placed, costas, true);
    expect(loosePieces(inside)).toEqual([]);
    expect(garmentMeasurements(inside).warnings.join()).not.toContain("Costas");
    expect(edgeNames(inside)[costas]).toEqual([null, null, null, null]);
  });
});
