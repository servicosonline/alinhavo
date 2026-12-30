import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FOUNDER_STYLIST_CENTS, STYLIST_CENTS } from "../../../../../supabase/functions/stripe-assentos/handler";
import { planById, ANNUAL_MONTHS, FOUNDER } from "../plans";
import { CARD_REFUSED, changeItems, confirmChange, currentPlan, previewChange, prorationCents, type ChangeInput } from "./manage";
import { quoteFor } from "./quote";
import { PORTAL_HEADLINE, PORTAL_VERSION, STRIPE_VERSION, StripeError, encodeForm, stripeApi, type Invoice, type Param, type Subscription } from "./stripe";

const ORG = "11111111-1111-4111-8111-111111111111";
const cheio = planById("confeccao").precoPorUsuarioCents!;
const estilista = planById("confeccao").precoEstilistaCents!;

function assinatura(over: Partial<Subscription> = {}, produto = "alinhavo_confeccao", estilistas = 0, interval = "month"): Subscription {
  const item = (product: string, quantity: number) => ({ id: `si_${product}`, quantity, price: { product, recurring: { interval } } });
  return {
    id: "sub_1",
    status: "active",
    currency: "brl",
    cancel_at: null,
    cancel_at_period_end: false,
    metadata: { org_id: ORG },
    items: { data: [item(produto, 1), ...(estilistas ? [item("alinhavo_estilista", estilistas)] : [])] },
    ...over,
  };
}
const linha = (amount: number, proration: boolean, kind: "subscription_item_details" | "invoice_item_details" = "invoice_item_details") => ({ amount, parent: { [kind]: { proration } } });
const fatura = (...data: Invoice["lines"]["data"]): Invoice => ({ total: data.reduce((s, l) => s + l.amount, 0), starting_balance: 0, lines: { has_more: false, data } });

function falso(sub: Subscription, recusa?: Error) {
  const pedidos: { tipo: string; items: Param[]; desde: number }[] = [];
  return {
    pedidos,
    getSubscription: async () => sub,
    previewChange: async (_id: string, items: Param[], desde: number) => (pedidos.push({ tipo: "previa", items, desde }), fatura(linha(-3450, true), linha(5950, true), linha(11900, false))),
    changeSubscription: async (_id: string, items: Param[], desde: number) => {
      pedidos.push({ tipo: "troca", items, desde });
      if (recusa) throw recusa;
      return sub;
    },
  };
}
const agora = Date.parse("2026-12-22T12:00:00Z");
const pedido = (over: Partial<ChangeInput> = {}): ChangeInput => ({ orgId: ORG, subscriptionId: "sub_1", planId: "modelista", roles: ["owner", "estilista"], founder: false, now: agora, ...over });

describe("itens da troca", () => {
  it("Confecção → Modelista: a estilista vira usuário e o assento dela sai", () => {
    const sub = assinatura({}, "alinhavo_confeccao", 2);
    const q = quoteFor("modelista", "mensal", ["owner", "estilista", "estilista", "leitura"]);
    if (!q.ok) throw new Error(q.error);
    expect(changeItems(sub, q.quote)).toEqual([
      { id: "si_alinhavo_confeccao", quantity: 3, price_data: { currency: "brl", product: "alinhavo_modelista", unit_amount: planById("modelista").precoPorUsuarioCents, recurring: { interval: "month" } } },
      { id: "si_alinhavo_estilista", deleted: true },
    ]);
  });

  it("Modelista → Confecção no anual: entra o assento Estilista, com o preço do ano", () => {
    const sub = assinatura({}, "alinhavo_modelista", 0, "year");
    expect(currentPlan(sub)).toEqual({ planId: "modelista", billing: "anual" });
    const q = quoteFor("confeccao", "anual", ["owner", "estilista"]);
    if (!q.ok) throw new Error(q.error);
    const [main, novo] = changeItems(sub, q.quote) as Record<string, Param>[];
    expect(main).toMatchObject({ id: "si_alinhavo_modelista", quantity: 1, price_data: { product: "alinhavo_confeccao", unit_amount: cheio * ANNUAL_MONTHS, recurring: { interval: "year" } } });
    expect(novo).toEqual({ quantity: 1, price_data: { currency: "brl", product: "alinhavo_estilista", unit_amount: estilista * ANNUAL_MONTHS, recurring: { interval: "year" } } });
  });
});

describe("quanto custa hoje", () => {
  it("só as linhas proporcionais, dos dois formatos; a renovação não entra", () => {
    expect(prorationCents(fatura(linha(-3450, true), linha(5950, true, "subscription_item_details"), linha(11900, false)))).toBe(2500);
    expect(prorationCents(fatura())).toBe(0);
    expect(prorationCents({ total: 777, starting_balance: 0, lines: { has_more: true, data: [] } })).toBe(777);
  });

  it("desconta o crédito que o cliente já tem; crédito novo aparece inteiro", () => {
    const sobe = fatura(linha(2500, true));
    expect(prorationCents({ ...sobe, starting_balance: -1000 })).toBe(1500);
    expect(prorationCents({ ...sobe, starting_balance: -9000 })).toBe(0);
    expect(prorationCents({ ...fatura(linha(-2500, true)), starting_balance: -1000 })).toBe(-2500);
  });
});

describe("trocar de plano", () => {
  it("vê o valor sem mudar nada; confirma com o mesmo instante e os mesmos itens", async () => {
    const api = falso(assinatura({}, "alinhavo_confeccao", 1));
    const p = await previewChange(pedido(), api);
    if (!p.ok) throw new Error(p.error);
    expect(p.preview).toMatchObject({ todayCents: 2500, prorationDate: agora / 1000 });
    expect(api.pedidos.map((x) => x.tipo)).toEqual(["previa"]);
    const seen = { totalCents: p.preview.quote.totalCents, prorationDate: p.preview.prorationDate };
    expect(await confirmChange(pedido({ now: agora + 60_000 }), seen, api)).toEqual({ ok: true, billing: "mensal" });
    expect(api.pedidos[1]).toEqual({ ...api.pedidos[0], tipo: "troca" });
  });

  it("valor vencido, adulterado ou equipe que mudou: confere de novo, sem trocar", async () => {
    const api = falso(assinatura());
    const total = quoteFor("modelista", "mensal", pedido().roles);
    if (!total.ok) throw new Error(total.error);
    const certo = { totalCents: total.quote.totalCents, prorationDate: agora / 1000 };
    for (const seen of [{ ...certo, prorationDate: agora / 1000 - 31 * 60 }, { ...certo, prorationDate: agora / 1000 + 3600 }, { ...certo, prorationDate: NaN }, { ...certo, totalCents: 1 }]) {
      expect(await confirmChange(pedido(), seen, api)).toMatchObject({ ok: false, error: expect.stringMatching(/de novo/) });
    }
    expect(await confirmChange(pedido({ roles: ["owner", "admin", "modelista"] }), certo, api)).toMatchObject({ ok: false });
    expect(api.pedidos).toEqual([]);
  });

  it("cartão recusado não muda nada e diz o que fazer; outro erro sobe", async () => {
    const total = quoteFor("modelista", "mensal", pedido().roles);
    if (!total.ok) throw new Error(total.error);
    const seen = { totalCents: total.quote.totalCents, prorationDate: agora / 1000 };
    expect(await confirmChange(pedido(), seen, falso(assinatura(), new StripeError(402, "card_declined", "")))).toEqual({ ok: false, error: CARD_REFUSED });
    await expect(confirmChange(pedido(), seen, falso(assinatura(), new StripeError(500, "api_error", "")))).rejects.toThrow(/500/);
  });

  it("não troca: atrasada, com cancelamento marcado, terminada, de outra organização ou já nesse plano", async () => {
    const casos: [Subscription, RegExp][] = [
      [assinatura({ status: "past_due" }), /atrasado/],
      [assinatura({ status: "unpaid" }), /atrasado/],
      [assinatura({ status: "canceled" }), /não está ativa/],
      [assinatura({ cancel_at_period_end: true }), /cancelamento está marcado/],
      [assinatura({ cancel_at: 1 }), /cancelamento está marcado/],
      [assinatura({ metadata: { org_id: "outra" } }), /desta organização/],
      [assinatura({}, "alinhavo_modelista"), /já está nesse plano/],
      [assinatura({}, "outro_produto"), /plano desta assinatura/],
    ];
    for (const [sub, erro] of casos) {
      const api = falso(sub);
      expect(await previewChange(pedido(), api)).toMatchObject({ ok: false, error: expect.stringMatching(erro) });
      expect(api.pedidos).toEqual([]);
    }
  });
});

describe("pedidos ao Stripe", () => {
  function espia(respostas: Record<string, unknown>) {
    const pedidos: { caminho: string; corpo: URLSearchParams }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      const caminho = `${init.method} ${url.replace("https://api.stripe.com/v1/", "")}`;
      pedidos.push({ caminho, corpo: new URLSearchParams(String(init.body ?? "")) });
      return Response.json(respostas[caminho] ?? {});
    }) as unknown as typeof fetch;
    return { pedidos, api: stripeApi("sk_test_x", f) };
  }

  it("última cobrança: o que ainda sai no fim, já sem o crédito; sem fatura pendente é zero, e outro erro sobe", async () => {
    const { pedidos, api } = espia({ "POST invoices/create_preview": { total: 5892, amount_due: 5000 } });
    expect(await api.lastCharge("sub_1")).toBe(5000);
    expect(Object.fromEntries(pedidos[0]!.corpo)).toEqual({ subscription: "sub_1" });
    const responde = (status: number, code: string) => stripeApi("sk_test_x", (async () => Response.json({ error: { code } }, { status })) as unknown as typeof fetch);
    expect(await responde(400, "invoice_upcoming_none").lastCharge("sub_1")).toBe(0);
    await expect(responde(403, "sem_permissao").lastCharge("sub_1")).rejects.toThrow(/403/);
  });

  it("a troca cobra na hora e recusa sem mudar nada; a prévia pede a mesma conta", async () => {
    const { pedidos, api } = espia({});
    const items: Param[] = [{ id: "si_1", quantity: 2 }, { id: "si_2", deleted: true }];
    await api.previewChange("sub_1", items, 123);
    await api.changeSubscription("sub_1", items, 123);
    const [previa, troca] = pedidos;
    expect(previa!.caminho).toBe("POST invoices/create_preview");
    expect(previa!.corpo.get("subscription_details[items][1][deleted]")).toBe("true");
    expect(previa!.corpo.get("subscription_details[proration_behavior]")).toBe("always_invoice");
    expect(previa!.corpo.get("subscription_details[proration_date]")).toBe("123");
    expect(troca!.caminho).toBe("POST subscriptions/sub_1");
    expect(Object.fromEntries(troca!.corpo)).toEqual({
      "items[0][id]": "si_1",
      "items[0][quantity]": "2",
      "items[1][id]": "si_2",
      "items[1][deleted]": "true",
      proration_behavior: "always_invoice",
      proration_date: "123",
      payment_behavior: "error_if_incomplete",
    });
  });

  it("trocar para um plano que ainda não está no catálogo cria os produtos e repete", async () => {
    const criados = new Set(["alinhavo_modelista"]);
    const f = (async (url: string, init: RequestInit) => {
      const corpo = new URLSearchParams(String(init.body ?? ""));
      if (url.endsWith("/products")) {
        const id = corpo.get("id")!;
        if (criados.has(id)) return Response.json({ error: { code: "resource_already_exists" } }, { status: 400 });
        criados.add(id);
        return Response.json({ id });
      }
      const falta = [...corpo].find(([k, v]) => k.endsWith("[product]") && !criados.has(v));
      return falta ? Response.json({ error: { code: "resource_missing", param: falta[0] } }, { status: 400 }) : Response.json({ total: 1 });
    }) as unknown as typeof fetch;
    const q = quoteFor("confeccao", "mensal", ["owner", "estilista"]);
    if (!q.ok) throw new Error(q.error);
    const itens = changeItems(assinatura({}, "alinhavo_modelista"), q.quote);
    expect(await stripeApi("sk_test_x", f).previewChange("sub_1", itens, 1)).toEqual({ total: 1 });
    expect([...criados].sort()).toEqual(["alinhavo_confeccao", "alinhavo_estilista", "alinhavo_modelista"]);
  });

  it("a tabela subiu: o fundador troca de plano pelo preço de lançamento; os outros, pelo novo", async () => {
    const modelista = planById("modelista");
    const antes = modelista.precoPorUsuarioCents;
    const cobrado = async (founder: boolean) => {
      const f = falso(assinatura({}, "alinhavo_confeccao", 1));
      const p = await previewChange(pedido({ founder }), f);
      if (!p.ok) throw new Error(p.error);
      await confirmChange(pedido({ founder }), { totalCents: p.preview.quote.totalCents, prorationDate: p.preview.prorationDate }, f);
      return f.pedidos.map((x) => (x.items[0] as { price_data: { unit_amount: number } }).price_data.unit_amount);
    };
    try {
      modelista.precoPorUsuarioCents = 9700;
      expect(await cobrado(true)).toEqual([6900, 6900]);
      expect(await cobrado(false)).toEqual([9700, 9700]);
    } finally {
      modelista.precoPorUsuarioCents = antes;
    }
  });

  it("portal: usa a nossa configuração; sem ela, cria uma que não troca plano nem quantidade", async () => {
    const lista = "GET billing_portal/configurations?active=true&limit=100";
    const tem = espia({ [lista]: { data: [{ id: "bpc_0", metadata: {} }, { id: "bpc_1", metadata: { alinhavo_portal: PORTAL_VERSION } }] }, "POST billing_portal/sessions": { url: "https://portal" } });
    expect(await tem.api.openPortal("cus_1", "https://app/volta")).toEqual({ url: "https://portal" });
    expect(tem.pedidos.map((p) => p.caminho)).toEqual([lista, "POST billing_portal/sessions"]);
    expect(Object.fromEntries(tem.pedidos[1]!.corpo)).toEqual({ customer: "cus_1", configuration: "bpc_1", return_url: "https://app/volta", locale: "pt-BR" });

    const sem = espia({ [lista]: { data: [] }, "POST billing_portal/configurations": { id: "bpc_9" } });
    await sem.api.openPortal("cus_1", "https://app/volta");
    const criada = sem.pedidos[1]!.corpo;
    expect(criada.get("business_profile[headline]")).toBe(PORTAL_HEADLINE);
    expect(PORTAL_HEADLINE.length).toBeLessThanOrEqual(60);
    expect(criada.get("features[subscription_update][enabled]")).toBe("false");
    expect(criada.get("features[subscription_cancel][mode]")).toBe("at_period_end");
    expect(criada.get("features[payment_method_update][enabled]")).toBe("true");
    expect(sem.pedidos[2]!.corpo.get("configuration")).toBe("bpc_9");
  });

  it("a função dos assentos usa o preço de plans.ts e a mesma versão da API", () => {
    expect(STYLIST_CENTS).toEqual({ month: estilista, year: estilista * ANNUAL_MONTHS });
    expect(FOUNDER_STYLIST_CENTS).toEqual({ month: FOUNDER.precos.estilista, year: FOUNDER.precos.estilista * ANNUAL_MONTHS });
    const entrada = readFileSync(join(import.meta.dirname, "../../../../../supabase/functions/stripe-assentos/index.ts"), "utf8");
    expect(entrada).toContain(`"${STRIPE_VERSION}"`);
    expect(encodeForm({ a: [{ b: false }] }).toString()).toBe("a%5B0%5D%5Bb%5D=false");
  });
});
