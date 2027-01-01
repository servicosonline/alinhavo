import { describe, expect, it } from "vitest";
import { toPixPayment } from "../../../../../supabase/functions/stripe-webhook/pix";
import type { TeamRole } from "../invite-price";
import { ANNUAL_MONTHS, planById } from "../plans";
import { PAYMENT_IN_FLIGHT, PIX_TOO_LARGE, PIX_WAITING, openCheckout } from "./open-checkout";
import { PIX_MINUTES, canRenew, daysBetween, paidUntil, pixMark, pixMetadata, seatGap, seatQuote, seatsOf, type PixSegment } from "./pix";
import { quoteFor } from "./quote";
import { StripeError, checkoutParams, encodeForm, type CheckoutInput, type CheckoutSession } from "./stripe";

const ORG = "8a0c7c38-2b0e-4d36-9a52-6a1c2f3e4b5d";
const ano = (o: Partial<PixSegment> = {}): PixSegment => ({ starts_on: "2027-03-10", ends_on: "2028-03-09", plan_id: "confeccao", seats: 1, stylist_seats: 0, ...o });
const cents = (p: "modelista" | "confeccao") => planById(p).precoPorUsuarioCents!;
const nada = { full: 0, stylists: 0, from: null };

describe("o que está pago", () => {
  it("dias, vencimento e quando a renovação abre", () => {
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
    expect(paidUntil([])).toBeNull();
    const dois = [ano(), ano({ starts_on: "2028-03-10", ends_on: "2029-03-09" })];
    expect(paidUntil(dois)).toBe("2029-03-09");
    expect([canRenew([ano()], "2028-01-08"), canRenew([ano()], "2028-01-09"), canRenew(dois, "2028-03-09"), canRenew([], "2028-01-09")]).toEqual([false, true, false, false]);
    expect(pixMark([])).toBe("nada");
    expect(pixMark([ano()])).not.toBe(pixMark([ano({ seats: 2 })]));
    expect(pixMark([ano()])).not.toBe(pixMark(dois));
  });

  it("o que falta para a equipe: por trecho, com a Estilista num cheio vago", () => {
    const r = (...roles: TeamRole[]) => roles;
    expect(seatGap([ano()], r("owner", "leitura"))).toEqual(nada);
    expect(seatGap([ano()], r("owner", "modelista", "estilista"))).toEqual({ full: 1, stylists: 1, from: "2027-03-10" });
    expect(seatGap([ano({ seats: 2 })], r("owner", "estilista"))).toEqual(nada);
    expect(seatGap([ano({ seats: 2, stylist_seats: 1 })], r("owner", "estilista", "estilista", "estilista"))).toEqual({ full: 0, stylists: 1, from: "2027-03-10" });
    expect(seatGap([ano({ plan_id: "modelista" })], r("owner", "estilista"))).toEqual({ full: 1, stylists: 0, from: "2027-03-10" });
    // Cabe neste ano, não no já renovado.
    expect(seatGap([ano({ seats: 2 }), ano({ starts_on: "2028-03-10", ends_on: "2029-03-09" })], r("owner", "modelista"))).toEqual({ full: 1, stylists: 0, from: "2028-03-10" });
  });
});

describe("a diferença", () => {
  const conta = (segs: PixSegment[], extra: { full: number; stylists: number }, o: { gap?: typeof nada | { full: number; stylists: number; from: string }; founder?: boolean; today?: string } = {}) =>
    seatQuote(segs, extra, { gap: o.gap ?? nada, founder: o.founder ?? false, today: o.today ?? "2027-03-10" });

  it("o ano inteiro custa o anual; no meio, os dias que faltam; no último dia, um dia", () => {
    const total = (today: string) => {
      const q = conta([ano()], { full: 1, stylists: 0 }, { today });
      return q.ok ? [q.value.days, q.value.quote.totalCents] : q.error;
    };
    const cheio = cents("confeccao") * ANNUAL_MONTHS;
    expect(total("2027-03-11")).toEqual([365, cheio]);
    expect(total("2027-09-10")).toEqual([182, Math.round((cheio * 182) / 365)]);
    expect(total("2028-03-09")).toEqual([1, Math.round(cheio / 365)]);
  });

  it("Estilista pelo preço dela, com o fundador; falta só no ano renovado: conta a partir dele", () => {
    const q = conta([ano()], { full: 0, stylists: 2 }, { today: "2027-03-11" });
    expect(q.ok && q.value.quote.items).toEqual([expect.objectContaining({ product: "alinhavo_estilista", quantity: 2, unitCents: planById("confeccao").precoEstilistaCents! * ANNUAL_MONTHS })]);
    const segs = [ano({ seats: 2 }), ano({ starts_on: "2028-03-10", ends_on: "2029-03-09" })];
    const gap = { full: 1, stylists: 0, from: "2028-03-10" };
    const so = conta(segs, { full: 1, stylists: 0 }, { gap, today: "2028-01-01" });
    expect(so.ok && [so.value.from, so.value.until]).toEqual(["2028-03-10", "2029-03-09"]);
    const mais = conta(segs, { full: 2, stylists: 0 }, { gap, today: "2028-01-01" });
    expect(mais.ok && mais.value.from).toBe("2028-01-01");
  });

  it("recusa nada, número ruim, Estilista no Modelista, equipe grande demais e ano não pago", () => {
    for (const [segs, e] of [
      [[ano()], { full: 0, stylists: 0 }],
      [[ano()], { full: NaN, stylists: 0 }],
      [[ano()], { full: -1, stylists: 2 }],
      [[ano({ plan_id: "modelista" })], { full: 0, stylists: 1 }],
      [[ano()], { full: 50, stylists: 0 }],
      [[], { full: 1, stylists: 0 }],
    ] as const) {
      expect(conta([...segs], e).ok, JSON.stringify(e)).toBe(false);
    }
  });
});

describe("a página do Pix no Stripe", () => {
  const q = quoteFor("confeccao", "anual", ["owner", "modelista", "estilista"]);
  if (!q.ok) throw new Error(q.error);
  const input: CheckoutInput = {
    orgId: ORG, quote: q.quote, customerId: null, email: "a@b.com", origin: "https://app", now: 1_800_000_000_000,
    pix: { kind: "anual", seats: seatsOf(q.quote), back: "nada" },
  };

  it("pagamento avulso, só Pix, em reais, sem nada que renove nem fatura", () => {
    const p = Object.fromEntries(encodeForm(checkoutParams(input)));
    expect(p).toMatchObject({
      mode: "payment",
      "allowed_payment_method_types[0]": "pix",
      "payment_method_options[pix][expires_after_seconds]": String(PIX_MINUTES * 60),
      "adaptive_pricing[enabled]": "false",
      "line_items[0][price_data][currency]": "brl",
      "line_items[0][price_data][unit_amount]": String(cents("confeccao") * ANNUAL_MONTHS),
      "line_items[0][quantity]": "2",
      "metadata[compra]": "anual",
      "payment_intent_data[metadata][org_id]": ORG,
      expires_at: String(1_800_000_000 + PIX_MINUTES * 60),
      success_url: `https://app/painel/${ORG}/assinar?pago=1&de=nada`,
    });
    expect(Object.keys(p).filter((k) => /recurring|subscription_data|invoice_creation|allowed_payment_method_types\[1\]/.test(k))).toEqual([]);
  });

  it("a função do aviso lê de volta o que o app mandou, nas duas compras", () => {
    const volta = (metadata: Record<string, string>) =>
      toPixPayment({ id: "cs_1", mode: "payment", payment_status: "paid", livemode: false, amount_total: 100, currency: "brl", payment_intent: "pi_1", customer: null, metadata }, 0);
    expect(volta(pixMetadata(ORG, "confeccao", { kind: "anual", seats: seatsOf(q.quote) }))).toMatchObject({ p_org_id: ORG, p_kind: "anual", p_plan_id: "confeccao", p_seats: 2, p_stylist_seats: 1, p_from: null, p_until: null });
    expect(volta(pixMetadata(ORG, "modelista", { kind: "assentos", seats: { full: 1, stylists: 0 }, from: "2027-05-01", until: "2028-03-09" }))).toMatchObject({ p_kind: "assentos", p_seats: 1, p_from: "2027-05-01", p_until: "2028-03-09" });
  });

  const abre = async (velha: Partial<CheckoutSession>, now = 1_800_000_000_000, criar?: () => Promise<CheckoutSession>) => {
    let criadas = 0;
    const r = await openCheckout(
      { ...input, now },
      { begin: async () => ({ ok: true, customerId: null, sessionId: "cs_v" }), swap: async () => "cs_v" },
      {
        createCheckout: criar ?? (async () => (criadas++, { id: "cs_n", url: "https://pix", status: "open", metadata: { org_id: ORG } })),
        getCheckout: async () => ({ id: "cs_v", url: null, metadata: { org_id: ORG }, status: "open", mode: "payment", ...velha }),
        expireCheckout: async () => ({ id: "cs_v", url: null, metadata: { org_id: ORG }, status: "expired" }),
      },
    );
    return { r, criadas };
  };

  it("Pix já pago ou ainda pagável segura uma segunda cobrança; código vencido, não", async () => {
    const fim = 1_800_000_000;
    expect(await abre({ status: "complete", payment_status: "paid", expires_at: 1 })).toEqual({ r: { ok: false, error: PAYMENT_IN_FLIGHT }, criadas: 0 });
    expect(await abre({ status: "complete", payment_status: "unpaid", expires_at: fim })).toEqual({ r: { ok: false, error: PIX_WAITING }, criadas: 0 });
    expect((await abre({ status: "complete", payment_status: "unpaid", expires_at: fim - PIX_MINUTES * 60 })).r.ok).toBe(true);
    expect((await abre({ status: "open", payment_status: "unpaid", expires_at: fim })).r.ok).toBe(true);
  });

  it("valor acima do limite do Pix: diz o que fazer; outro erro sobe", async () => {
    const erro = (code: string) => () => Promise.reject(new StripeError(400, code, "amount"));
    expect((await abre({ status: "expired" }, undefined, erro("amount_too_large"))).r).toEqual({ ok: false, error: PIX_TOO_LARGE });
    await expect(abre({ status: "expired" }, undefined, erro("outro"))).rejects.toThrow();
  });
});
