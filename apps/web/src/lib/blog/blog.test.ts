import { describe, expect, it } from "vitest";
import { articleImages, parseArticle } from "./markdown";
import { AI_ROBOTS, robotsRules } from "./robots";

const IMG = "11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.webp";
const hrefs = (source: string) => JSON.stringify(parseArticle(source)).match(/"href":"[^"]*"/g) ?? [];

describe("texto do artigo", () => {
  it("subtítulo, lista, lista numerada, tabela e imagem", () => {
    const blocks = parseArticle(`## Um\n- a\n- b\n\n1. primeiro\n2. segundo\ndepois\n\n| A | B |\n|---|---|\n| 1 | 2 |\n![foto](${IMG})\n## Um`);
    expect(blocks.map((b) => b.kind)).toEqual(["h2", "ul", "ol", "p", "table", "img", "h2"]);
    expect(blocks.flatMap((b) => (b.kind === "h2" ? [b.id] : []))).toEqual(["um", "um-2"]);
    expect(articleImages(`![foto](${IMG})`)).toEqual([IMG]);
  });

  it("reconhece a tabela colada no subtítulo e no parágrafo", () => {
    expect(parseArticle("## T\n| A | B |\n|---|---|\n| 1 | 2 |\ndepois").map((b) => b.kind)).toEqual(["h2", "table", "p"]);
  });

  it("só faz link de https, e-mail e caminho do site", () => {
    expect(hrefs("[a](https://x.com) [b](mailto:a@b.com) [c](/experimentar)")).toHaveLength(3);
    for (const ruim of ["javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,x", "http://x.com", "//x.com", "/\\x.com", "vbscript:x"])
      expect(hrefs(`[golpe](${ruim})`), ruim).toEqual([]);
  });

  it("HTML e imagem de fora saem como texto", () => {
    expect(parseArticle("<img src=x onerror=alert(1)>")).toEqual([{ kind: "p", inlines: [{ text: "<img src=x onerror=alert(1)>" }] }]);
    expect(parseArticle("![de fora](https://x.com/a.png)")).toEqual([{ kind: "p", inlines: [{ text: "de fora" }] }]);
    expect(parseArticle("veja ![aqui](https://x.com/a.png) ")).toEqual([{ kind: "p", inlines: [{ text: "veja aqui" }] }]);
  });
});

describe("regras dos robôs", () => {
  it("os nomes são texto simples, sem repetir", () => {
    for (const name of AI_ROBOTS) expect(name).toMatch(/^[A-Za-z-]+$/);
    expect(new Set(AI_ROBOTS).size).toBe(AI_ROBOTS.length);
  });

  it("endereço que não é de artigo não entra", () => {
    expect(JSON.stringify(robotsRules(["*", "a/../painel", "x$"]))).not.toContain('"allow":["');
  });
});
