import { describe, expect, it } from "vitest";
import { sortSizeCounts, sortSizes } from "./sizes";

describe("sortSizes", () => {
  it("devolve a ordem da grade à que o jsonb guarda", () => {
    expect(sortSizes(["G", "M", "P"])).toEqual(["P", "M", "G"]);
    expect(sortSizes(["G", "M", "P", "GG", "PP"])).toEqual(["PP", "P", "M", "G", "GG"]);
    expect(sortSizes(["EG", "G", "XG", "GG"])).toEqual(["G", "GG", "XG", "EG"]);
  });

  it("numeração em ordem crescente, não alfabética", () => {
    expect(sortSizes(["40", "36", "44", "38"])).toEqual(["36", "38", "40", "44"]);
    expect(sortSizes(["10", "2", "16", "4"])).toEqual(["2", "4", "10", "16"]);
  });

  it("aceita minúscula e deixa o desconhecido no fim, na ordem em que veio", () => {
    expect(sortSizes(["Único", "g", "p", "Outro"])).toEqual(["p", "g", "Único", "Outro"]);
  });

  it("uma grade já em ordem não muda", () => {
    expect(sortSizes(["PP", "P", "M", "G", "GG"])).toEqual(["PP", "P", "M", "G", "GG"]);
  });
});

describe("sortSizeCounts", () => {
  it("reordena as chaves e mantém os valores", () => {
    const counts = sortSizeCounts({ G: 10, M: 20, P: 10 });
    expect(Object.keys(counts)).toEqual(["P", "M", "G"]);
    expect(counts).toEqual({ P: 10, M: 20, G: 10 });
  });
});
