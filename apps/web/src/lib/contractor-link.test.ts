import { describe, expect, it } from "vitest";
import { checkPrefill, contractorWhatsappUrl, lotMessageText, lotMoney, readContractorView, receiptDiff, returnToCheck, viewTotals, whatsappNumber, whatsappUrl } from "./contractor-link";

const raw = (over: Record<string, unknown> = {}) => ({
  id: "l1",
  number: 1,
  product_name: "Saia midi",
  product_reference: "REF-1",
  colorway_name: "Azul",
  sent_on: "2026-12-01",
  due_on: "2026-12-10",
  status: "enviado",
  rate_cents: 800,
  second_quality_pct: 50,
  sent_quantities: { P: 10, M: 20 },
  seam_notes: null,
  received_at: null,
  received_quantities: null,
  declared_first_qty: null,
  declared_second_qty: null,
  declared_lost_qty: null,
  declared_at: null,
  returned_first_qty: 0,
  returned_second_qty: 0,
  lost_qty: 0,
  return_checked_at: null,
  ...over,
});

describe("link da facção", () => {
  it("lê a resposta pública e recusa o que não é dela", () => {
    expect(readContractorView(null)).toBeNull();
    expect(readContractorView({ lots: [] })).toBeNull();
    const v = readContractorView({ org_name: "Ateliê", contractor_name: "Facção A", lots: [raw(), { id: 2 }, raw({ status: "voando" })] })!;
    expect(v.lots).toHaveLength(1);
    expect(v.lots[0]).toMatchObject({ productName: "Saia midi", sent: { P: 10, M: 20 }, declared: null, received: null });
  });

  it("lê o retorno por tamanho; sem ele, só os totais (Fase 13.8)", () => {
    const sizes = { M: { first: 18, second: 1, lost: 0 } };
    const lots = readContractorView({
      org_name: "Ateliê",
      contractor_name: "Facção A",
      lots: [
        raw({ declared_first_qty: 18, declared_second_qty: 1, declared_lost_qty: 0, declared_at: "2026-12-12T10:00:00Z", declared_by_size: sizes, returned_by_size: sizes, received_quantities: { P: 0, M: 20 } }),
        raw({ declared_first_qty: 5, declared_at: "2026-12-12T10:00:00Z" }),
      ],
    })!.lots;
    expect(lots[0]).toMatchObject({ declaredBySize: sizes, checkedBySize: sizes, received: { P: 0, M: 20 } });
    expect(lots[1]).toMatchObject({ declared: { first: 5, second: 0, lost: 0 }, declaredBySize: null, checkedBySize: null });
  });

  it("diferença no recebimento por tamanho (0 conta como recebido 0)", () => {
    expect(receiptDiff({ P: 10, M: 20 }, { P: 10, M: 18 })).toEqual([{ size: "M", sent: 20, received: 18 }]);
    expect(receiptDiff({ P: 10 }, { P: 0 })).toEqual([{ size: "P", sent: 10, received: 0 }]);
    expect(receiptDiff({ P: 10 }, null)).toEqual([]);
  });

  it("retorno a conferir: declarado depois da última conferência", () => {
    expect(returnToCheck({ declaredAt: null, checkedAt: null, status: "enviado" })).toBe(false);
    expect(returnToCheck({ declaredAt: "2026-12-10T10:00:00Z", checkedAt: null, status: "enviado" })).toBe(true);
    expect(returnToCheck({ declaredAt: "2026-12-10T10:00:00Z", checkedAt: "2026-12-11T10:00:00Z", status: "concluido" })).toBe(false);
    expect(returnToCheck({ declaredAt: "2026-12-12T10:00:00Z", checkedAt: "2026-12-11T10:00:00Z", status: "parcial" })).toBe(true);
  });

  it("quanto vou receber: conferido pela conta do painel e o a conferir à parte", () => {
    // Declarou 25 de 1ª e 2 de 2ª a 50%: 25 × 8 + 2 × 4 = 208,00. Conferido: 10 de 1ª = 80,00.
    const v = readContractorView({
      org_name: "Ateliê",
      contractor_name: "Facção A",
      lots: [
        raw({ declared_first_qty: 25, declared_second_qty: 2, declared_lost_qty: 1, declared_at: "2026-12-12T10:00:00Z", returned_first_qty: 10, return_checked_at: "2026-12-11T10:00:00Z", status: "parcial" }),
        raw({ id: "l2", number: 2, returned_first_qty: 30, status: "concluido", return_checked_at: "2026-12-05T10:00:00Z" }),
      ],
    })!;
    expect(lotMoney(v.lots[0]!)).toEqual({ checkedCents: 8000, toCheckCents: 20800 });
    expect(lotMoney(v.lots[1]!)).toEqual({ checkedCents: 24000, toCheckCents: null });
    expect(viewTotals(v.lots)).toEqual({ checkedCents: 32000, toCheckCents: 12800, unpricedLots: 0 });
  });

  it("remessa a combinar não mostra R$ 0,00 nem entra no total (Fase 18.5)", () => {
    const v = readContractorView({ org_name: "Ateliê", contractor_name: "Facção A", lots: [raw({ rate_cents: null, returned_first_qty: 30, status: "concluido" })] })!;
    expect(v.lots[0]!.rateCents).toBeNull();
    expect(lotMoney(v.lots[0]!).checkedCents).toBeNull();
    expect(viewTotals(v.lots)).toEqual({ checkedCents: 0, toCheckCents: 0, unpricedLots: 1 });
  });
});

describe("WhatsApp da facção", () => {
  it("tira o número do contato cadastrado, com o 55", () => {
    expect(whatsappNumber("(47) 99999-0000")).toBe("5547999990000");
    expect(whatsappNumber("47 3333-0000")).toBe("554733330000");
    expect(whatsappNumber("+55 47 99999-0000")).toBe("5547999990000");
    expect(whatsappNumber("047 99999-0000")).toBe("5547999990000");
  });

  it("sem um telefone inteiro, abre sem destinatário", () => {
    expect(whatsappNumber("Dona Maria")).toBeNull();
    expect(whatsappNumber("99999-0000")).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
    expect(contractorWhatsappUrl("https://x/faccao/t", "Facção A", "", "Dona Maria")).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });

  it("leva o número e o nome da confecção no link", () => {
    const url = contractorWhatsappUrl("https://x/faccao/t", "Facção A", "Ateliê B", "(47) 99999-0000");
    expect(url.startsWith("https://wa.me/5547999990000?text=")).toBe(true);
    expect(decodeURIComponent(url.split("text=")[1]!)).toContain("da Ateliê B");
  });
});

describe("aviso da remessa no WhatsApp (Fase 20.5)", () => {
  const link = "https://sartelia.com/faccao/abc";
  const message = {
    contractorName: "Maria",
    orgName: "Ateliê Ponto Firme",
    number: 8,
    productName: "REF-1 · Calça reta",
    colorwayName: "Azul marinho",
    // Fora de ordem, como o banco devolve, e com um tamanho zerado.
    sent: { G: 10, GG: 0, M: 20, P: 10 },
    dueOn: "2027-01-10",
  };

  it("diz romaneio, produto, cor, peças na ordem da grade, prazo e o link", () => {
    const text = lotMessageText(message, link);
    expect(text.split("\n")).toEqual([
      "Oi, Maria! Segue o romaneio nº 8 da Ateliê Ponto Firme.",
      "Produto: REF-1 · Calça reta",
      "Cor: Azul marinho",
      "Peças: P 10, M 20, G 10 (40 no total)",
      "Prazo de retorno: 10/01/2027",
      `Por este link você confirma o que chegou e informa o retorno: ${link}`,
    ]);
    // O valor por peça não vai no texto.
    expect(text).not.toContain("R$");
  });

  it("grade numérica em ordem crescente", () => {
    expect(lotMessageText({ ...message, sent: { "42": 2, "36": 1, "40": 1 } }, link)).toContain("Peças: 36 1, 40 1, 42 2 (4 no total)");
  });

  it("sem cor e sem prazo, as linhas somem", () => {
    const text = lotMessageText({ ...message, colorwayName: null, dueOn: null }, link);
    expect(text).not.toContain("Cor:");
    expect(text).not.toContain("Prazo");
  });

  it("abre a conversa do contato; sem telefone, abre sem destinatário e o texto não muda", () => {
    const text = lotMessageText(message, link);
    expect(whatsappUrl(text, "(47) 99999-0000")).toBe(`https://wa.me/5547999990000?text=${encodeURIComponent(text)}`);
    expect(whatsappUrl(text, "falar com a Maria")).toBe(`https://wa.me/?text=${encodeURIComponent(text)}`);
    expect(whatsappUrl(text, null)).toBe(`https://wa.me/?text=${encodeURIComponent(text)}`);
  });
});

describe("com o que o Conferir começa (Fase 20.5)", () => {
  const declared = { first: 30, second: 2, lost: 0 };
  const checked = { first: 10, second: 0, lost: 0 };
  const bySize = { M: { first: 30, second: 2, lost: 0 } };
  const before = { M: { first: 10, second: 0, lost: 0 } };

  it("retorno a conferir: o que a facção informou", () => {
    expect(checkPrefill({ toCheck: true, declaredBySize: bySize, declared, checkedBySize: before, checked })).toEqual({ bySize, totals: declared });
  });

  it("sem nada novo dela, o que já está conferido, nunca zeros", () => {
    expect(checkPrefill({ toCheck: false, declaredBySize: bySize, declared, checkedBySize: before, checked })).toEqual({ bySize: before, totals: checked });
  });
});
