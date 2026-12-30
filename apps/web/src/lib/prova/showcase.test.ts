import { describe, expect, it } from "vitest";
import { readShowcase } from "./showcase";

describe("Prova montada pelo endereço", () => {
  it("lê peça, corpo e tecido das listas do app", () => {
    expect(readShowcase({ peca: "vestido", corpo: "realista", tecido: "viscose" })).toEqual({
      piece: "vestido",
      name: "Vestido sem manga",
      bodyKind: "makehuman",
      fabric: "viscose",
    });
  });

  it("sem peça válida, a página abre como sempre", () => {
    for (const peca of [undefined, "", "jaqueta", "__proto__", ["vestido", "saia"]]) expect(readShowcase({ peca, corpo: "realista", tecido: "viscose" })).toBeNull();
  });

  it("corpo ou tecido desconhecido fica no padrão da Prova", () => {
    expect(readShowcase({ peca: "saia", corpo: "constructor", tecido: "couro" })).toEqual({ piece: "saia", name: "Saia-base" });
    expect(readShowcase({ peca: "saia", corpo: ["realista"], tecido: ["viscose"] })).toEqual({ piece: "saia", name: "Saia-base" });
  });
});
