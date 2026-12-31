import { describe, expect, it } from "vitest";
import type { PatternDocument } from "@alinhavo/geometry";
import { addPreview, pendingMessage } from "./pending";

const doc = (n: number) => ({ schema: 9, unit: "mm", sizes: ["M"], baseSize: "M", pieces: [], seams: [], n }) as unknown as PatternDocument;

describe("ajuste em prova antes de salvar", () => {
  it("dois ajustes vistos guardam o molde de antes do primeiro e as duas descrições", () => {
    const salvo = doc(0);
    const um = addPreview(null, salvo, "Prova: −1,9 cm em Calça frente · lateral", { edges: [{ piece: "f", segment: 1 }], mm: -19 });
    const dois = addPreview(um, doc(1), "Prova: +1 cm em Calça frente · barra", { edges: [{ piece: "f", segment: 2 }], mm: 10 });
    // Desfazer volta ao salvo, não ao do meio.
    expect(dois.before).toBe(salvo);
    // Os ajustes vão na ordem em que foram feitos.
    expect(dois.adjustments.map((a) => a.mm)).toEqual([-19, 10]);
    expect(pendingMessage(dois)).toBe("Prova: −1,9 cm em Calça frente · lateral; +1 cm em Calça frente · barra");
  });
});
