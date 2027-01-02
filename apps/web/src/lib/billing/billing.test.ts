import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import * as edge from "../../../../../supabase/functions/stripe-webhook/handler";
import { teamMonthlyCents, type TeamRole } from "../invite-price";
import { ANNUAL_MONTHS, FOUNDER, PLANS, founderPlan, planById } from "../plans";
import { parseBillingDetails } from "./details";
import { PAYMENT_IN_FLIGHT, openCheckout, type CheckoutStore } from "./open-checkout";
import { PLAN_PRODUCT, STYLIST_PRODUCT, paidPlans, quoteFor, type Quote } from "./quote";
import { STRIPE_VERSION, StripeError, checkoutLogo, checkoutParams, encodeForm, stripeApi, stripeMode, type CheckoutSession, type StripeApi } from "./stripe";

const ORG = "8a0c7c38-2b0e-4d36-9a52-6a1c2f3e4b5d";
const EQUIPE: TeamRole[] = ["owner", "modelista", "estilista", "leitura"];
const cotacao = (...args: Parameters<typeof quoteFor>): Quote => {
  const q = quoteFor(...args);
  if (!q.ok) throw new Error(q.error);
  return q.quote;
};

describe("valor da assinatura", () => {
  it("é o de plans.ts, pela equipe: a soma dos itens bate com a mensalidade", () => {
    for (const plano of paidPlans()) {
      const mensal = cotacao(plano, "mensal", EQUIPE);
      expect(mensal.totalCents).toBe(teamMonthlyCents(plano, EQUIPE));
      expect(cotacao(plano, "anual", EQUIPE).totalCents).toBe(mensal.totalCents * ANNUAL_MONTHS);
    }
    expect(paidPlans()).toEqual(["modelista", "confeccao"]);
  });

  it("no Modelista a estilista conta como usuário; no Confecção tem o assento dela", () => {
    expect(cotacao("modelista", "mensal", EQUIPE).items.map((i) => i.quantity)).toEqual([3]);
    expect(cotacao("confeccao", "mensal", EQUIPE).items.map((i) => [i.product, i.quantity])).toEqual([
      ["alinhavo_confeccao", 2],
      ["alinhavo_estilista", 1],
    ]);
  });

  it("acima de 50 assentos recusa, em vez de cobrar a menos", () => {
    expect(quoteFor("confeccao", "mensal", Array(50).fill("modelista")).ok).toBe(true);
    expect(quoteFor("confeccao", "mensal", Array(51).fill("modelista")).ok).toBe(false);
    expect(quoteFor("confeccao", "mensal", ["owner", ...Array(51).fill("estilista")]).ok).toBe(false);
  });
});

describe("preço fundador", () => {
  it("a tabela subiu: o fundador paga o de lançamento, os outros o novo; se ela baixar, vale o menor", () => {
    const antes = PLANS.map((p) => ({ ...p }));
    const tabela = (modelista: number, cheio: number, estilista: number) => {
      planById("modelista").precoPorUsuarioCents = modelista;
      Object.assign(planById("confeccao"), { precoPorUsuarioCents: cheio, precoEstilistaCents: estilista });
    };
    try {
      tabela(9700, 14900, 7900);
      expect(cotacao("modelista", "mensal", EQUIPE, true).totalCents).toBe(3 * 6900);
      expect(cotacao("modelista", "mensal", EQUIPE).totalCents).toBe(3 * 9700);
      expect(cotacao("confeccao", "anual", EQUIPE, true).totalCents).toBe((2 * 11900 + 5900) * ANNUAL_MONTHS);
      expect(cotacao("confeccao", "anual", EQUIPE).totalCents).toBe((2 * 14900 + 7900) * ANNUAL_MONTHS);
      tabela(5000, 9000, 4000);
      expect(cotacao("confeccao", "mensal", EQUIPE, true).totalCents).toBe(2 * 9000 + 4000);
    } finally {
      PLANS.forEach((p, i) => Object.assign(p, antes[i]));
    }
    expect(founderPlan(planById("gratis"))).toBe(planById("gratis"));
    expect(FOUNDER.precos).toEqual({ modelista: 6900, confeccao: 11900, estilista: 5900 });
  });
});

describe("dados da nota", () => {
  const certo: Record<string, string> = {
    country: "BR",
    legal_name: " Ateliê  Linha Reta ",
    document: "11.222.333/0001-81",
    postal_code: "89010-000",
    street: "Rua XV",
    number: "S/N",
    complement: "",
    district: "Centro",
    city: "Blumenau",
    state: "SC",
  };
  const ler = (over: Record<string, string | undefined> = {}) => parseBillingDetails((n) => ({ ...certo, ...over })[n]);

  it("lê e limpa", () => {
    expect(ler()).toEqual({
      ok: true,
      value: { ...certo, legal_name: "Ateliê Linha Reta", document: "11222333000181", postal_code: "89010000", complement: null },
    });
  });

  it("recusa qualquer campo obrigatório vazio, documento errado e outro país", () => {
    for (const k of Object.keys(certo).filter((k) => k !== "complement")) {
      expect(ler({ [k]: "" }).ok, k).toBe(false);
      expect(ler({ [k]: undefined }).ok, k).toBe(false);
    }
    expect(ler({ document: "11.222.333/0001-80" }).ok).toBe(false);
    expect(ler({ country: "ZZ" })).toEqual({ ok: false, error: expect.stringMatching(/só no Brasil/) });
  });
});

describe("pedido ao Stripe", () => {
  const input = { orgId: ORG, quote: cotacao("confeccao", "anual", EQUIPE), customerId: null, email: "a@b.com", origin: "https://app", now: 1_800_000_000_000 };

  it("em reais, só cartão, sem conversão de moeda, com a organização na assinatura", () => {
    const p = Object.fromEntries(encodeForm(checkoutParams(input)));
    expect(p).toMatchObject({
      mode: "subscription",
      "adaptive_pricing[enabled]": "false",
      "branding_settings[background_color]": "#F5EFE3",
      "branding_settings[button_color]": "#1D1B18",
      "branding_settings[font_family]": "inter",
      "allowed_payment_method_types[0]": "card",
      "line_items[0][price_data][currency]": "brl",
      "line_items[0][price_data][product]": "alinhavo_confeccao",
      "line_items[0][price_data][unit_amount]": String(planById("confeccao").precoPorUsuarioCents! * ANNUAL_MONTHS),
      "line_items[0][price_data][recurring][interval]": "year",
      "line_items[0][quantity]": "2",
      "line_items[1][price_data][product]": "alinhavo_estilista",
      "subscription_data[metadata][org_id]": ORG,
      "metadata[org_id]": ORG,
      customer_email: "a@b.com",
      expires_at: String(1_800_000_000 + 3600),
      success_url: `https://app/painel/${ORG}/assinar?pago=1`,
    });
    expect(p).not.toHaveProperty("customer");
    expect(checkoutParams({ ...input, customerId: "cus_1" })).toMatchObject({ customer: "cus_1" });
    expect(checkoutParams({ ...input, customerId: "cus_1" })).not.toHaveProperty("customer_email");
  });

  it("o app e a Edge Function concordam nos produtos e na versão da API", () => {
    expect(edge.PLAN_PRODUCT).toEqual(Object.fromEntries(Object.entries(PLAN_PRODUCT).map(([plano, p]) => [p.id, plano])));
    expect(edge.STYLIST_PRODUCT).toBe(STYLIST_PRODUCT.id);
    const entrada = readFileSync(join(import.meta.dirname, "../../../../../supabase/functions/stripe-webhook/index.ts"), "utf8");
    expect(entrada).toContain(`"${STRIPE_VERSION}"`);
  });

  it("conta sem o catálogo: cria os produtos e tenta de novo; outro erro sobe sem a mensagem do Stripe", async () => {
    const pedidos: string[] = [];
    let temProdutos = false;
    const falso = (async (url: string) => {
      const caminho = url.replace("https://api.stripe.com/v1/", "");
      pedidos.push(caminho);
      if (caminho === "products") {
        temProdutos = true;
        return Response.json({ error: { code: "resource_already_exists" } }, { status: 400 });
      }
      return temProdutos
        ? Response.json({ id: "cs_1", url: "https://checkout" })
        : Response.json({ error: { code: "resource_missing", param: "line_items[0][price_data][product]", message: "segredo" } }, { status: 400 });
    }) as unknown as typeof fetch;
    expect(await stripeApi("sk_test_x", falso).createCheckout(input)).toMatchObject({ id: "cs_1" });
    expect(pedidos).toEqual(["checkout/sessions", "products", "products", "products", "checkout/sessions"]);
    const nega = (async () => Response.json({ error: { type: "invalid_request_error", message: "segredo" } }, { status: 401 })) as unknown as typeof fetch;
    await expect(stripeApi("sk_test_x", nega).createCheckout(input)).rejects.toThrow(/^Stripe 401 invalid_request_error$/);
  });

  it("logo e ícone vão pelo endereço do site, só em https, e existem em public dentro do limite do Stripe", () => {
    expect(checkoutLogo("http://localhost:3000")).toEqual({});
    const logo = checkoutLogo("https://site") as Record<"logo" | "icon", { type: string; url: string }>;
    for (const { type, url } of [logo.logo, logo.icon]) {
      expect(type).toBe("url");
      const png = readFileSync(join(import.meta.dirname, "../../../public", url.replace("https://site", "")));
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect(png.length).toBeLessThan(512_000);
    }
  });

  it("logo que o Stripe não busca não impede o pagamento: repete sem ele", async () => {
    vi.resetModules();
    vi.doMock("../site-url", () => ({ siteUrl: "https://site" }));
    const { stripeApi: comSite } = await import("./stripe");
    const corpos: string[] = [];
    const falso = (async (_: string, init: RequestInit) => {
      corpos.push(decodeURIComponent(String(init.body)));
      return corpos.length === 1
        ? Response.json({ error: { code: "url_invalid", param: "branding_settings[logo][url]" } }, { status: 400 })
        : Response.json({ id: "cs_1" });
    }) as unknown as typeof fetch;
    expect(await comSite("sk_test_x", falso).createCheckout(input)).toMatchObject({ id: "cs_1" });
    expect(corpos[0]).toContain("branding_settings[logo][url]=https://site/stripe/logo.png");
    expect(corpos[1]).not.toContain("[logo]");
    expect(corpos[1]).toContain("branding_settings[font_family]=inter");
    vi.doUnmock("../site-url");
  });

  it("cada produto do catálogo tem a imagem do personagem em public, em PNG", () => {
    for (const p of [STYLIST_PRODUCT, ...Object.values(PLAN_PRODUCT)]) {
      const png = readFileSync(join(import.meta.dirname, "../../../public", p.image));
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect(png.length).toBeLessThan(2_000_000);
      expect(p.name).toMatch(/^Sartelia /);
    }
  });

  it("modo pela chave", () => {
    expect(["sk_test_a1", "rk_test_a1", "sk_live_a1", " rk_live_a1 "].map(stripeMode)).toEqual(["teste", "teste", "real", "real"]);
    expect([undefined, "", "pk_live_a1", "whsec_a1", "sk_live_"].map(stripeMode)).toEqual([null, null, null, null, null]);
  });
});

describe("uma página de pagamento por vez", () => {
  const input = { orgId: ORG, quote: cotacao("modelista", "mensal", ["owner"]), email: "a@b.com", origin: "https://app", now: 0 };

  function montar(antigas: Record<string, Partial<CheckoutSession>>, guardada: string | null, entrou: string | null = null) {
    const paginas = new Map(Object.entries(antigas).map(([id, s]) => [id, { id, url: null, status: "open", metadata: { org_id: ORG }, ...s } as CheckoutSession]));
    const db = { atual: guardada };
    let trocas = 0;
    const stripe: Pick<StripeApi, "createCheckout" | "getCheckout" | "expireCheckout"> = {
      async createCheckout() {
        const s: CheckoutSession = { id: "cs_nova", url: "https://pagar", status: "open", metadata: { org_id: ORG } };
        paginas.set(s.id, s);
        return s;
      },
      async getCheckout(id) {
        const s = paginas.get(id);
        if (!s) throw new StripeError(404, "resource_missing", "session");
        return { ...s };
      },
      async expireCheckout(id) {
        const s = paginas.get(id)!;
        if (s.status !== "open") throw new StripeError(400, "invalid_request_error", "");
        s.status = "expired";
        return { ...s };
      },
    };
    const store: CheckoutStore = {
      begin: async () => ({ ok: true, customerId: null, sessionId: db.atual }),
      async swap(id) {
        if (trocas++ === 0 && entrou) db.atual = entrou;
        const antes = db.atual;
        db.atual = id;
        return antes;
      },
    };
    return { stripe, store, db, estado: (id: string) => paginas.get(id)?.status };
  }

  it("primeira vez: abre", async () => {
    const m = montar({}, null);
    expect(await openCheckout(input, m.store, m.stripe)).toEqual({ ok: true, url: "https://pagar" });
    expect(m.db.atual).toBe("cs_nova");
  });

  it("encerra a que estava aberta; a vencida ou de outra conta não atrapalha", async () => {
    const m = montar({ cs_velha: {} }, "cs_velha");
    expect((await openCheckout(input, m.store, m.stripe)).ok).toBe(true);
    expect(m.estado("cs_velha")).toBe("expired");
    const v = montar({ cs_velha: { status: "expired" } }, "cs_velha");
    expect((await openCheckout(input, v.store, v.stripe)).ok).toBe(true);
    const s = montar({}, "cs_sumiu");
    expect((await openCheckout(input, s.store, s.stripe)).ok).toBe(true);
  });

  it("já paga e sem o aviso ainda: não abre outra", async () => {
    const m = montar({ cs_velha: { status: "complete" } }, "cs_velha");
    expect(await openCheckout(input, m.store, m.stripe)).toEqual({ ok: false, error: PAYMENT_IN_FLIGHT });
    expect(m.estado("cs_nova")).toBeUndefined();
  });

  it("paga, mas a assinatura já terminou no Stripe: abre outra; em qualquer outro estado, não", async () => {
    for (const [status, abre] of [["canceled", true], ["incomplete_expired", true], ["active", false], ["past_due", false]] as const) {
      const m = montar({ cs_velha: { status: "complete", subscription: { status } } }, "cs_velha");
      expect((await openCheckout(input, m.store, m.stripe)).ok, status).toBe(abre);
    }
  });

  it("a leitura da página pede a assinatura junto", async () => {
    let lida = "";
    const falso = (async (url: string) => ((lida = url), Response.json({ id: "cs_1" }))) as unknown as typeof fetch;
    await stripeApi("sk_test_x", falso).getCheckout("cs_1");
    expect(lida).toBe("https://api.stripe.com/v1/checkout/sessions/cs_1?expand[]=subscription");
  });

  it("outra aba abriu no meio: encerra a dela; se já pagou, encerra a nova", async () => {
    const m = montar({ cs_aba: {} }, null, "cs_aba");
    expect((await openCheckout(input, m.store, m.stripe)).ok).toBe(true);
    expect(m.estado("cs_aba")).toBe("expired");
    const p = montar({ cs_aba: { status: "complete" } }, null, "cs_aba");
    expect(await openCheckout(input, p.store, p.stripe)).toEqual({ ok: false, error: PAYMENT_IN_FLIGHT });
    expect(p.estado("cs_nova")).toBe("expired");
    expect(p.db.atual).toBe("cs_aba");
  });

  it("nunca mexe na página de outra organização", async () => {
    const m = montar({ cs_alheia: { metadata: { org_id: "outra" } } }, "cs_alheia");
    expect((await openCheckout(input, m.store, m.stripe)).ok).toBe(true);
    expect(m.estado("cs_alheia")).toBe("open");
  });

  it("recusa do banco (sem dados da nota, cortesia): nem chega ao Stripe", async () => {
    const m = montar({}, null);
    const store: CheckoutStore = { ...m.store, begin: async () => ({ ok: false, error: "Preencha os dados da nota antes de pagar." }) };
    expect((await openCheckout(input, store, m.stripe)).ok).toBe(false);
    expect(m.estado("cs_nova")).toBeUndefined();
  });
});
