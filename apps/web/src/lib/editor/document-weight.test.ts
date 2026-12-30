import { addImageFinish, FINISH_IMAGE_MAX, type PatternDocument } from "@alinhavo/geometry";
import { describe, expect, it } from "vitest";
import { samplePattern } from "../sample-pattern";
import { documentWeight, weightWarning } from "./document-weight";

/** O molde de exemplo com `count` estampas de imagens no limite, iguais ou diferentes. */
function withArt(count: number, different: boolean): PatternDocument {
  let doc = samplePattern();
  const piece = doc.pieces[0]!;
  for (let i = 0; i < count; i++) {
    const tail = different ? String(i).padStart(4, "0") : "0000";
    const data = `data:image/png;base64,${"A".repeat(FINISH_IMAGE_MAX - 26)}${tail}`;
    const r = addImageFinish(doc, piece.id, { kind: "estampa", anchor: piece.start, offset: { x: 50, y: 50 }, width: 100, height: 100, rotation: 0 }, { data });
    expect(r.finishId).not.toBeNull();
    doc = r.doc;
  }
  return doc;
}

describe("peso do molde", () => {
  it("é quase o do JSON gravado", () => {
    const doc = withArt(2, true);
    expect(Math.abs(documentWeight(doc) - JSON.stringify(doc).length)).toBeLessThan(300);
  });

  it("avisa perto do limite, diz quando passou e não conta a arte repetida", () => {
    expect(weightWarning(samplePattern())).toBeNull();
    expect(weightWarning(withArt(7, true))).toBeNull();
    expect(weightWarning(withArt(8, true))).toMatch(/1,6 MB, perto do limite/);
    expect(weightWarning(withArt(10, true))).toMatch(/passou do limite/);
    expect(weightWarning(withArt(10, false))).toBeNull();
  });
});
