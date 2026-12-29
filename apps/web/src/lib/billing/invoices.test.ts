import { describe, expect, it } from "vitest";
import { amountText, customerText, isInvoiceFilter, readResolveForm, reasonLabel, totalText, type InvoiceCustomer } from "./invoices";

const semNbsp = (s: string) => s.replace(/\u00a0/g, " ");
const cliente: InvoiceCustomer = {
  country: "BR", legal_name: "Ateliê LTDA", document_type: "cnpj", document: "11222333000181", postal_code: "89010000",
  street: "Rua XV", number: "100", complement: null, district: "Centro", city: "Blumenau", state: "SC",
};
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const nota = (o: Record<string, string> = {}) => readResolveForm(form({ tipo: "nota", numero: "12", serie: "70000", dia: "2026-12-22", ...o }), "2026-12-22");

describe("notas a emitir", () => {
  it("dados prontos para colar, com e sem complemento", () => {
    expect(customerText(cliente)).toBe("Ateliê LTDA\nCNPJ: 11.222.333/0001-81\nRua XV, 100, Centro, Blumenau/SC, CEP 89010-000");
    expect(customerText({ ...cliente, document_type: "cpf", document: "52998224725", complement: "Sala 2" })).toContain("CPF: 529.982.247-25\nRua XV, 100, Sala 2, Centro");
  });

  it("valor e soma: outra moeda nunca parece real", () => {
    expect(semNbsp(amountText(11900, "brl"))).toBe("R$ 119,00");
    expect(semNbsp(amountText(3000, "eur"))).toBe("EUR 30,00");
    expect(semNbsp(totalText([{ amount_cents: 11900, currency: "brl" }, { amount_cents: 11900, currency: "brl" }, { amount_cents: 3000, currency: "eur" }]))).toBe("R$ 238,00 + EUR 30,00");
    expect(semNbsp(totalText([]))).toBe("R$ 0,00");
  });

  it("motivo conhecido e desconhecido; filtro só da lista", () => {
    expect(reasonLabel("subscription_cycle")).toBe("Renovação da assinatura");
    for (const r of [null, "upcoming"]) expect(reasonLabel(r)).toBe("Cobrança do Stripe");
    expect([isInvoiceFilter("teste"), isInvoiceFilter("x"), isInvoiceFilter(undefined)]).toEqual([true, false, false]);
  });

  it("lê a nota, sem os zeros à esquerda, e recusa o que falta", () => {
    expect(nota({ numero: "000012" })).toEqual({ ok: true, value: { series: "70000", number: "12", issuedOn: "2026-12-22", skipReason: null } });
    for (const [ruim, erro] of [[{ numero: "" }, /número/], [{ numero: "000" }, /número/], [{ numero: "1a" }, /número/], [{ serie: "" }, /série/], [{ dia: "" }, /dia/], [{ dia: "2026-12-23" }, /depois de hoje/]] as const) {
      expect(nota(ruim)).toMatchObject({ ok: false, error: expect.stringMatching(erro) });
    }
  });

  it("sem nota: só o motivo conta", () => {
    expect(nota({ tipo: "sem-nota", motivo: " Devolvida " })).toEqual({ ok: true, value: { series: null, number: null, issuedOn: null, skipReason: "Devolvida" } });
    expect(nota({ tipo: "sem-nota", motivo: "x" }).ok).toBe(false);
  });
});
