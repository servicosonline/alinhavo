import { describe, expect, it } from "vitest";
import { PRIVACIDADE, TERMOS } from "../content/legal-text";
import { LEGAL_VERSION } from "../content/legal-version";
import { legalProblems, parseInline, parseLegal } from "./legal-markdown";

describe("textos legais", () => {
  it("desligado não leva texto; ligado, só texto sem marca de rascunho nem lacuna", () => {
    if (LEGAL_VERSION === null) return expect([TERMOS, PRIVACIDADE]).toEqual(["", ""]);
    expect([...legalProblems(TERMOS), ...legalProblems(PRIVACIDADE)]).toEqual([]);
  });

  it("acha rascunho e lacuna, sem confundir com link", () => {
    expect(legalProblems("Desde [data]. Veja o [site](https://exemplo.com).")).toEqual(["lacuna: [data]"]);
    expect(legalProblems("> aviso\n\nTexto")).toHaveLength(1);
  });

  it("lê título, parágrafo, lista, tabela e só faz link seguro", () => {
    expect(parseLegal("## 1. Prazos\n\nLinha\nsegunda.\n- um\n\n| A |\n|---|\n| 1 |").map((b) => b.kind)).toEqual(["h2", "p", "ul", "table"]);
    expect(parseInline("[a](/termos)[b](javascript:x) oi@exemplo.com")).toEqual([
      { text: "a", href: "/termos" },
      { text: "b" },
      { text: " " },
      { text: "oi@exemplo.com", href: "mailto:oi@exemplo.com" },
    ]);
  });
});
