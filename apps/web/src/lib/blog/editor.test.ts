import { describe, expect, it } from "vitest";
import {
  applyEdit,
  checkAttachment,
  downloadName,
  FILE_MAX_BYTES,
  finishForm,
  formFrom,
  formProblem,
  insertImage,
  insertLink,
  insertTable,
  keyQuestion,
  linkHref,
  readDraft,
  readForm,
  ROBOTS_WARNING,
  situation,
  slugFromTitle,
  toggleBold,
  toggleLines,
  typedSlug,
  type ArticleForm,
  type TextEdit,
} from "./editor";
import { parseArticle } from "./markdown";
import { isSlug } from "./paths";

const ID = "11111111-1111-4111-8111-111111111111";
const IMG = `${ID}/22222222-2222-4222-8222-222222222222.webp`;

const FORM: ArticleForm = {
  slug: "artigo-de-exemplo",
  title: "Artigo de exemplo",
  summary: "",
  body: "",
  author: "",
  reviewed_by: "",
  cover_path: "",
  cover_caption: "",
  file_path: "",
  file_name: "",
};

const done = (source: string, edit: TextEdit) => {
  const text = applyEdit(source, edit);
  return { text, selected: text.slice(...edit.select), blocks: parseArticle(text) };
};

describe("endereço pelo título", () => {
  it("tira acentos e símbolos", () => {
    expect(slugFromTitle("Como medir a calça em seção?")).toBe("como-medir-a-calca-em-secao");
    expect(slugFromTitle("  R$ 32 o metro: vale a pena?! ")).toBe("r-32-o-metro-vale-a-pena");
    expect(slugFromTitle("Ficha técnica — modelo (Excel) nº 2")).toBe("ficha-tecnica-modelo-excel-no-2");
  });

  it("corta em 80 sem deixar hífen no fim", () => {
    const slug = slugFromTitle(`${"a".repeat(79)} segunda palavra`);
    expect(slug).toBe("a".repeat(79));
    expect(isSlug(slugFromTitle("palavra ".repeat(30)))).toBe(true);
    expect(slugFromTitle("palavra ".repeat(30)).length).toBeLessThanOrEqual(80);
  });

  it("título só de símbolos dá endereço vazio, que não passa", () => {
    expect(slugFromTitle("?!…")).toBe("");
    expect(formProblem({ ...FORM, slug: "" })).toContain("endereço");
    expect(formProblem({ ...FORM, title: " " })).toContain("título");
    expect(formProblem(FORM)).toBeNull();
  });

  it("enquanto digita, o hífen do fim fica", () => {
    expect(typedSlug("Custo ")).toBe("custo-");
    expect(typedSlug("-custo--minuto")).toBe("custo-minuto");
    expect(finishForm({ ...FORM, slug: "custo-" }).slug).toBe("custo");
  });
});

describe("botões do texto", () => {
  it("subtítulo na linha do cursor, e o segundo clique desfaz", () => {
    const source = "intro\nO custo\nfim";
    const first = done(source, toggleLines(source, 8, 8, "h2"));
    expect(first.text).toBe("intro\n## O custo\nfim");
    expect(first.blocks.map((b) => b.kind)).toEqual(["p", "h2", "p"]);
    expect(done(first.text, toggleLines(first.text, 9, 9, "h2")).text).toBe(source);
    expect(done(first.text, toggleLines(first.text, 9, 9, "h3")).text).toBe("intro\n### O custo\nfim");
  });

  it("em linha vazia, deixa um exemplo marcado para escrever por cima", () => {
    const r = done("", toggleLines("", 0, 0, "h2"));
    expect(r.text).toBe("## Subtítulo");
    expect(r.selected).toBe("Subtítulo");
  });

  it("lista e lista numerada nas linhas marcadas, trocando de uma para a outra", () => {
    const source = "tecido\nlinha\n\nbotão";
    const ul = done(source, toggleLines(source, 0, source.length, "ul"));
    expect(ul.text).toBe("- tecido\n- linha\n\n- botão");
    const ol = done(ul.text, toggleLines(ul.text, 0, ul.text.length, "ol"));
    expect(ol.text).toBe("1. tecido\n2. linha\n\n3. botão");
    expect(ol.blocks.filter((b) => b.kind === "ol")).toHaveLength(2);
    expect(ol.blocks[1]).toMatchObject({ kind: "ol", start: 3 });
  });

  it("a linha depois da seleção não entra", () => {
    expect(done("um\ndois", toggleLines("um\ndois", 0, 3, "ul")).text).toBe("- um\ndois");
  });

  it("negrito: sem os espaços das pontas, e desfaz", () => {
    const source = "o custo real da peça";
    const bold = done(source, toggleBold(source, 2, 13));
    expect(bold.text).toBe("o **custo real** da peça");
    expect(bold.blocks[0]).toMatchObject({ inlines: [{ text: "o " }, { text: "custo real", bold: true }, { text: " da peça" }] });
    expect(done(bold.text, toggleBold(bold.text, 4, 14)).text).toBe(source);
    expect(done(bold.text, toggleBold(bold.text, 2, 16)).text).toBe(source);
    expect(done("abc", toggleBold("abc", 3, 3)).selected).toBe("texto em negrito");
  });

  it("negrito em várias linhas não estraga a lista", () => {
    const source = "- tecido\n- linha";
    expect(done(source, toggleBold(source, 0, source.length)).text).toBe("- **tecido**\n- **linha**");
  });

  it("tabela vira tabela, colada em parágrafo ou no fim", () => {
    for (const source of ["", "Antes", "Antes\nDepois", "Antes\n\nDepois"]) {
      const r = done(source, insertTable(source, source.startsWith("Antes") ? 5 : 0));
      expect(r.blocks.filter((b) => b.kind === "table"), JSON.stringify(source)).toHaveLength(1);
      expect(r.selected).toBe("Item");
      expect(r.text).not.toMatch(/\n\n\n/);
    }
    expect(done("Antes\nDepois", insertTable("Antes\nDepois", 5)).blocks.map((b) => b.kind)).toEqual(["p", "table", "p"]);
  });

  it("imagem sozinha na linha, mesmo com o cursor no meio do parágrafo", () => {
    const source = "um parágrafo";
    const r = done(source, insertImage(source, 3, IMG, "A [mesa]\nde corte"));
    expect(r.blocks).toEqual([expect.objectContaining({ kind: "p" }), { kind: "img", path: IMG, alt: "A mesa de corte" }]);
    expect(() => insertImage("", 0, "https://site.com/x.png", "x")).toThrow();
  });

  it("link: completa o que falta e recusa o que o texto não aceita", () => {
    expect(linkHref("sartelia.com/experimentar")).toBe("https://sartelia.com/experimentar");
    expect(linkHref("ana@exemplo.com")).toBe("mailto:ana@exemplo.com");
    expect(linkHref("/experimentar")).toBe("/experimentar");
    expect(linkHref("https://pt.wikipedia.org/wiki/Risco_(corte)")).toBe("https://pt.wikipedia.org/wiki/Risco_%28corte%29");
    for (const bad of ["", "http://site.com", "javascript:alert(1)", "//outro.com", "https://", "duas palavras"]) {
      expect(linkHref(bad), bad).toBeNull();
    }
    const r = done("veja aqui", insertLink(5, 9, "a [conta]", linkHref("/experimentar")!));
    expect(r.text).toBe("veja [a conta](/experimentar)");
    expect(r.blocks[0]).toMatchObject({ inlines: [{ text: "veja " }, { text: "a conta", href: "/experimentar" }] });
  });
});

describe("arquivo para baixar", () => {
  it("aceita só xlsx e pdf até 5 MB, com o tipo pela terminação", () => {
    expect(checkAttachment({ name: "Tabela de medidas da peça?.XLSX", size: 10 })).toEqual({
      ext: "xlsx",
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      name: "Tabela de medidas da peca.xlsx",
    });
    expect(checkAttachment({ name: "a.pdf", size: FILE_MAX_BYTES })).toMatchObject({ ext: "pdf" });
    expect(checkAttachment({ name: "a.pdf", size: FILE_MAX_BYTES + 1 })).toMatchObject({ error: expect.stringContaining("5 MB") });
    expect(checkAttachment({ name: "a.pdf", size: 0 })).toMatchObject({ error: expect.any(String) });
    expect(checkAttachment({ name: "a.docx", size: 10 })).toMatchObject({ error: expect.any(String) });
    expect(checkAttachment({ name: "sem-terminacao", size: 10 })).toMatchObject({ error: expect.any(String) });
  });

  it("o nome de baixar sempre passa na trava do banco", () => {
    for (const typed of ["", "???", "__planilha", "ção — nº 1.pdf", "x".repeat(300), "a.xlsx"]) {
      const name = downloadName(typed, "pdf");
      expect(name, typed).toMatch(/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/);
      expect(name.endsWith(".pdf")).toBe(true);
      expect(name.length).toBeLessThanOrEqual(100);
    }
    expect(finishForm({ ...FORM, file_path: `${ID}/x.pdf`, file_name: "Preço" }).file_name).toBe("Preco.pdf");
    expect(finishForm({ ...FORM, file_name: "sobrou" }).file_name).toBe("");
  });
});

describe("formulário", () => {
  it("campo que não veio recusa o formulário inteiro", () => {
    expect(readForm(FORM)).toEqual(FORM);
    const semCapa: Partial<typeof FORM> = { ...FORM };
    delete semCapa.cover_path;
    expect(readForm(semCapa)).toBeNull();
    expect(readForm({ ...FORM, body: null })).toBeNull();
    expect(readForm(null)).toBeNull();
  });

  it("do banco: nulo vira vazio e a quebra de linha fica só \\n", () => {
    expect(formFrom({ ...FORM, reviewed_by: null, body: "a\r\nb" })).toMatchObject({ reviewed_by: "", body: "a\nb" });
  });

  it("o rascunho guardado no aparelho só volta se estiver inteiro", () => {
    const draft = { form: FORM, base: "2027-01-02T10:00:00Z", at: 1 };
    expect(readDraft(JSON.stringify(draft))).toEqual(draft);
    for (const raw of [null, "", "{", JSON.stringify({ ...draft, form: { title: "x" } }), JSON.stringify({ form: FORM })]) {
      expect(readDraft(raw)).toBeNull();
    }
  });
});

describe("situação e perguntas das chaves", () => {
  const draft = { published: false, search_allowed: false, ai_allowed: false, published_at: null, slug: "x" };
  const live = { ...draft, published: true, published_at: "2027-01-02T10:00:00Z" };

  it("diz a situação", () => {
    expect([situation(draft), situation(live), situation({ ...live, published: false })]).toEqual(["Rascunho", "No ar", "Fora do ar"]);
  });

  it("publicar e tirar do ar perguntam; a primeira publicação avisa que o endereço trava", () => {
    expect(keyQuestion("publicado", true, draft)!.lines.join(" ")).toContain("não muda mais");
    expect(keyQuestion("publicado", true, { ...live, published: false })!.lines.join(" ")).not.toContain("não muda mais");
    expect(keyQuestion("publicado", false, live)!.lines.join(" ")).toContain("três chaves");
  });

  it("ligar buscadores ou IAs diz que não tem volta; IAs sem buscadores avisa do robots.txt", () => {
    for (const key of ["buscadores", "ias"] as const) {
      expect(keyQuestion(key, true, live)!.lines.join(" ")).toContain("Não tem volta completa");
      expect(keyQuestion(key, false, live)).toBeNull();
    }
    expect(keyQuestion("ias", true, live)!.lines).toContain(ROBOTS_WARNING);
    expect(keyQuestion("ias", true, { ...live, search_allowed: true })!.lines).not.toContain(ROBOTS_WARNING);
  });
});
