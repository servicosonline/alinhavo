import { describe, expect, it } from "vitest";
import { searchFaq, SUPPORT_FAQ } from "./support-faq";

describe("perguntas frequentes", () => {
  it("vazio mostra todas", () => {
    expect(searchFaq("")).toHaveLength(SUPPORT_FAQ.length);
  });

  it("acha sem acento e pelas palavras extras", () => {
    expect(searchFaq("aprovacao")[0]!.q).toMatch(/aprovação/);
    expect(searchFaq("PLOTTER")[0]!.q).toMatch(/plotter/);
    expect(searchFaq("lento").map((i) => i.q)).toEqual(["A Prova está lenta ou travando."]);
    expect(searchFaq("lacre piloto")[0]!.q).toMatch(/lacro a peça/);
    expect(searchFaq("ordem de corte sku")[0]!.q).toMatch(/variantes de cor/);
    expect(searchFaq("romaneio faccao segunda escolha")[0]!.q).toMatch(/Romaneio de Facção/);
    expect(searchFaq("lavanderia op")[0]!.q).toMatch(/lavanderia/);
    expect(searchFaq("moodboard pantone dossie")[0]!.q).toMatch(/Cartela de Cores/);
    expect(searchFaq("piques pences encolhimento")[0]!.q).toMatch(/piques, pences/);
    expect(searchFaq("economia resultados")[0]!.q).toMatch(/economia do encaixe/);
    expect(searchFaq("custo peca consumo")[0]!.q).toMatch(/custo da peça/);
    expect(searchFaq("logo peito")[0]!.q).toMatch(/estampa/);
    expect(searchFaq("custo minuto sequencia operacional")[0]!.q).toMatch(/custo-minuto/);
    expect(searchFaq("ajuste modelista aviso")[0]!.q).toMatch(/responde os ajustes/);
    expect(searchFaq("conferir resolveu")[0]!.q).toMatch(/ajuste resolveu/);
    expect(searchFaq("pedir prova 3d")[0]!.q).toMatch(/pela Prova 3D/);
    expect(searchFaq("hoje pendencia")[0]!.q).toMatch(/lista Hoje/);
    expect(searchFaq("paguei faccao")[0]!.q).toMatch(/paguei à facção/);
  });

  it("todas as palavras precisam combinar", () => {
    expect(searchFaq("senha plotter")).toHaveLength(0);
  });
});
