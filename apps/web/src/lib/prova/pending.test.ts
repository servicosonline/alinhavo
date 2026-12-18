import { describe, expect, it } from "vitest";
import type { PatternDocument } from "@alinhavo/geometry";
import { addPreview, pendingMessage } from "./pending";

const doc = (n: number) => ({ schema: 8, unit: "mm", sizes: ["M"], baseSize: "M", pieces: [], seams: [], n }) as unknown as PatternDocument;

describe("ajuste em prova antes de salvar", () => {
  it("dois ajustes vistos guardam o molde de antes do primeiro e as duas descrições", () => {
    const salvo = doc(0);
    const um = addPreview(null, salvo, "Prova: −1,9 cm em Calça frente · lateral");
    const dois = addPreview(um, doc(1), "Prova: +1 cm em Calça frente · barra");
    // Desfazer volta ao salvo, não ao do meio.
    expect(dois.before).toBe(salvo);
    expect(pendingMessage(dois)).toBe("Prova: −1,9 cm em Calça frente · lateral; +1 cm em Calça frente · barra");
  });
});
