import { describe, expect, it } from "vitest";
import { savedVersionNote, versionNoteText } from "./version-note";

describe("nota da versão", () => {
  it("sem nota (versões antigas ou salvas sem descrição), nada", () => {
    expect(versionNoteText(null)).toBeNull();
    expect(versionNoteText(undefined)).toBeNull();
    expect(versionNoteText("   \n ")).toBeNull();
  });

  it("junta as linhas e tira os espaços das pontas", () => {
    expect(versionNoteText("  Ajuste em prova:\n Calça frente · barra +2 cm ")).toBe("Ajuste em prova: Calça frente · barra +2 cm");
  });

  it("depois de salvar, a mesma nota que o banco guarda (até 500 caracteres)", () => {
    expect(savedVersionNote("  ")).toBeNull();
    expect(savedVersionNote("x".repeat(600))).toHaveLength(500);
  });
});
