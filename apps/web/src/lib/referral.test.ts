import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REFERRAL_WAIT_DAYS, creditView, describeDiscount, normalizeReferralCode, parseDiscount, parseLimits, referralCost, referralRules, whatsappShareUrl } from "./referral";

const base = { enabled: true, referrer_kind: "percentual", referrer_value: 20, referrer_months: 1, referred_kind: "fixo", referred_value: 3000, referred_months: 3, month_cap_cents: 3000, year_limit: 12 } as const;

describe("indicação", () => {
  it("código: 8 letras e números, vira maiúsculo; outra coisa, null", () => {
    expect(normalizeReferralCode(" abcd2345 ")).toBe("ABCD2345");
    expect(normalizeReferralCode("ABC")).toBeNull();
    expect(normalizeReferralCode("ABCD-234")).toBeNull();
    expect(normalizeReferralCode(undefined)).toBeNull();
  });

  it("desconto em frase: percentual ou valor fixo, uma ou várias mensalidades", () => {
    expect(describeDiscount("percentual", 20, 1, 3000)).toMatch(/^20% de desconto em 1 mensalidade \(até R\$\s?30,00 em cada\)$/);
    expect(describeDiscount("fixo", 3000, 3, 5000)).toMatch(/^R\$\s?30,00 de desconto em 3 mensalidades$/);
  });

  it("regras: desligado não oferece; desconto zerado não aparece", () => {
    expect(referralRules({ ...base, enabled: false })).toBeNull();
    const r = referralRules(base)!;
    expect(r.referrer).toMatch(/^Você ganha 20% de desconto em 1 mensalidade .*por pessoa que assinar, até 12 por ano\.$/);
    expect(r.referred).toMatch(/^Quem você indicar ganha R\$\s?30,00/);
    expect(referralRules({ ...base, referred_value: 0 })!.referred).toBeNull();
  });

  it("desconto ganho: pendente, na cobrança em aberto, usado em parte e usado", () => {
    const c = { side: "quem_indicou", kind: "percentual", value: 20, months: 3, months_used: 0, months_open: 0, status: "pendente", paying: true, cap_cents: null, waiting: false, release_at: "2027-02-14T12:00:00Z" } as const;
    expect(creditView({ ...c, waiting: true })).toMatchObject({ label: "Em espera", detail: "Liberado em 14/02/2027, se a assinatura da pessoa indicada continuar ativa e em dia." });
    expect(creditView({ ...c, waiting: true, side: "indicado" }).detail).toMatch(/se a sua assinatura/);
    expect(creditView(c)).toEqual({ title: "20% de desconto em 3 mensalidades", label: "Pendente", detail: "Entra sozinho na próxima renovação da sua assinatura." });
    expect(creditView({ ...c, paying: false }).detail).toMatch(/guardado até você assinar/);
    expect(creditView({ ...c, months_used: 1, months_open: 1 })).toMatchObject({ label: "Usado em 1 de 3", detail: expect.stringMatching(/cobrança em aberto/) });
    expect(creditView({ ...c, months: 1, months_used: 1, status: "aplicado" })).toEqual({ title: "20% de desconto em 1 mensalidade", label: "Já usado", detail: null });
    expect(creditView({ ...c, status: "cancelado" }).label).toBe("Cancelado");
  });

  it("a espera é a mesma do banco", () => {
    const sql = readFileSync(new URL("../../../../supabase/migrations/20261231200000_travas_da_indicacao.sql", import.meta.url), "utf8");
    expect(sql).toContain(`interval '${REFERRAL_WAIT_DAYS} days'`);
  });

  it("custo máximo: os dois lados, com o teto; avisa quando passa do que o plano mais barato deixa", () => {
    const fixo = { kind: "fixo", value: 3000, months: 1 } as const;
    // R$ 30 de cada lado cabe em 2 mensalidades do Modelista (R$ 138,00), já sem taxa e imposto.
    expect(referralCost(fixo, fixo, 3000, 12)).toEqual({ perReferral: 6000, perReferrerYear: 36000, floorCents: 10902, risky: false });
    expect(referralCost({ kind: "percentual", value: 20, months: 3 }, fixo, 10000, 12)).toMatchObject({ perReferral: 33000, perReferrerYear: 360000, risky: true });
    expect(referralCost({ ...fixo, value: 0 }, { ...fixo, value: 0 }, 3000, 12).perReferral).toBe(0);
  });

  it("teto e limite por ano do formulário", () => {
    expect(parseLimits("30,00", "12")).toEqual({ capCents: 3000, yearLimit: 12 });
    for (const [cap, limit] of [["", "12"], ["0", "12"], ["1000,01", "12"], ["30", "0"], ["30", "101"], ["30", "1,5"]]) expect(parseLimits(cap, limit)).toHaveProperty("error");
  });

  it("WhatsApp com o link na mensagem", () => {
    expect(whatsappShareUrl("https://alinhavo.app/i/ABCD2345")).toContain(encodeURIComponent("https://alinhavo.app/i/ABCD2345"));
  });

  it("formulário do superadmin: percentual inteiro, valor fixo em reais vira centavos, limites", () => {
    expect(parseDiscount("percentual", "20", "1")).toEqual({ kind: "percentual", value: 20, months: 1 });
    expect(parseDiscount("fixo", "30,00", "3")).toEqual({ kind: "fixo", value: 3000, months: 3 });
    expect(parseDiscount("fixo", "", "1")).toEqual({ kind: "fixo", value: 0, months: 1 });
    expect(parseDiscount("percentual", "101", "1")).toHaveProperty("error");
    expect(parseDiscount("percentual", "12,5", "1")).toHaveProperty("error");
    expect(parseDiscount("fixo", "2000", "1")).toHaveProperty("error");
    expect(parseDiscount("fixo", "10", "13")).toHaveProperty("error");
    expect(parseDiscount("outro", "10", "1")).toHaveProperty("error");
  });
});
