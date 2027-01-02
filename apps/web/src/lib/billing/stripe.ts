/**
 * O pouco da API do Stripe que o app usa, por fetch (sem o SDK): a página de pagamento, a troca de plano e o
 * portal do cliente. A chave só existe no servidor (`server.ts`). Testado com fetch falso.
 */
import { PIX_MINUTES, pixMessage, pixMetadata, type PixPurchase } from "./pix";
import { siteUrl } from "../site-url";
import { PLAN_PRODUCT, STYLIST_PRODUCT, type Quote } from "./quote";

/** A mesma versão da Edge Function stripe-webhook: subir uma é conferir as duas. */
export const STRIPE_VERSION = "2026-12-16.endive";
/** Quanto a página de pagamento fica aberta (o mínimo do Stripe é 30 min). */
export const CHECKOUT_MINUTES = 60;

export class StripeError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly param: string,
  ) {
    // Sem a mensagem do Stripe: ela pode repetir dados do pedido.
    super(`Stripe ${status} ${code} ${param}`.trim());
  }
}

/** "teste" ou "real", pela chave; null = chave ausente ou que não é secreta do Stripe. */
export function stripeMode(key: string | undefined): "teste" | "real" | null {
  const m = /^(?:sk|rk)_(test|live)_\w+$/.exec(key?.trim() ?? "");
  return m ? (m[1] === "live" ? "real" : "teste") : null;
}

export type Param = string | number | boolean | null | undefined | Param[] | { [k: string]: Param };

/** { a: { b: [1] } } → a[b][0]=1, o formato do Stripe. */
export function encodeForm(params: Record<string, Param>): URLSearchParams {
  const out = new URLSearchParams();
  const walk = (key: string, v: Param) => {
    if (v === null || v === undefined) return;
    if (typeof v === "object") for (const [k, x] of Object.entries(v)) walk(`${key}[${k}]`, x as Param);
    else out.append(key, String(v));
  };
  for (const [k, v] of Object.entries(params)) walk(k, v);
  return out;
}

export type CheckoutSession = {
  id: string;
  url: string | null;
  status: "open" | "complete" | "expired";
  metadata: Record<string, string> | null;
  /** "payment" = pagamento avulso (o Pix). */
  mode?: string;
  /** Concluída não é paga: no Pix, só "paid" é dinheiro recebido. */
  payment_status?: string;
  /** Até quando a página vale (segundos). */
  expires_at?: number;
  /** Só na leitura (getCheckout), já com o estado; null antes do pagamento. */
  subscription?: { status: string } | null;
};

/**
 * A marca na página de pagamento (marca/README.md): logo com o nome na Fraunces, fundo em Papel, botão em Tinta. O
 * Stripe só aceita as fontes da lista dele, sem a Fraunces; no texto, a Inter é a mais perto da Geist. O portal, os
 * e-mails, os recibos e as faturas só mudam no painel do Stripe (docs/07): a API não deixa.
 */
export const CHECKOUT_BRAND = {
  display_name: "Sartelia",
  background_color: "#F5EFE3",
  button_color: "#1D1B18",
  border_style: "rounded",
  font_family: "inter",
} as const;

/** Logo e ícone (marca/logo/gerar.mjs). O Stripe busca pelo endereço: no computador de quem programa não alcança. */
export function checkoutLogo(site: string): Record<string, Param> {
  if (!site.startsWith("https://")) return {};
  return { logo: { type: "url", url: `${site}/stripe/logo.png` }, icon: { type: "url", url: `${site}/stripe/icone.png` } };
}

export type CheckoutInput = {
  orgId: string;
  quote: Quote;
  /** Cliente que já existe no Stripe; sem ele, o Stripe cria um com o e-mail. */
  customerId: string | null;
  email: string;
  origin: string;
  now: number;
  /** Pagamento avulso no Pix, em vez da assinatura no cartão. `back`: o que vai no endereço da volta. */
  pix?: PixPurchase & { back: string };
};

/**
 * O pedido da página do Pix (Fase 16.4): um pagamento só, sem assinatura. Sem `invoice_creation`: a fatura do
 * Stripe traria um segundo aviso, e a nota sairia duas vezes.
 */
function pixParams(input: CheckoutInput, pix: NonNullable<CheckoutInput["pix"]>): Record<string, Param> {
  const { orgId, quote } = input;
  const base = `${input.origin}/painel/${orgId}/assinar`;
  const metadata = pixMetadata(orgId, quote.planId, pix);
  return {
    mode: "payment",
    locale: "pt-BR",
    branding_settings: CHECKOUT_BRAND,
    adaptive_pricing: { enabled: false },
    allowed_payment_method_types: ["pix"],
    payment_method_options: { pix: { expires_after_seconds: PIX_MINUTES * 60 } },
    line_items: quote.items.map((i) => ({ quantity: i.quantity, price_data: { currency: "brl", product: i.product, unit_amount: i.unitCents } })),
    ...(input.customerId ? { customer: input.customerId } : { customer_email: input.email }),
    client_reference_id: orgId,
    metadata,
    payment_intent_data: { metadata },
    custom_text: { submit: { message: pixMessage(pix) } },
    expires_at: Math.floor(input.now / 1000) + PIX_MINUTES * 60,
    success_url: `${base}?pago=1&de=${encodeURIComponent(pix.back)}`,
    cancel_url: pix.kind === "anual" ? `${base}?plano=${quote.planId}&ciclo=pix` : base,
  };
}

/** O pedido da página de pagamento da assinatura. Só cartão, só em reais, sem conversão de moeda (até a Fase 16.5). */
export function checkoutParams(input: CheckoutInput): Record<string, Param> {
  if (input.pix) return pixParams(input, input.pix);
  const { orgId, quote } = input;
  const base = `${input.origin}/painel/${orgId}/assinar`;
  const metadata = { org_id: orgId };
  return {
    mode: "subscription",
    locale: "pt-BR",
    branding_settings: CHECKOUT_BRAND,
    adaptive_pricing: { enabled: false },
    allowed_payment_method_types: ["card"],
    line_items: quote.items.map((i) => ({
      quantity: i.quantity,
      price_data: {
        currency: "brl",
        product: i.product,
        unit_amount: i.unitCents,
        recurring: { interval: quote.billing === "anual" ? "year" : "month" },
      },
    })),
    ...(input.customerId ? { customer: input.customerId } : { customer_email: input.email }),
    client_reference_id: orgId,
    metadata,
    subscription_data: { metadata },
    expires_at: Math.floor(input.now / 1000) + CHECKOUT_MINUTES * 60,
    success_url: `${base}?pago=1`,
    cancel_url: `${base}?plano=${quote.planId}&ciclo=${quote.billing}`,
  };
}

export type Subscription = {
  id: string;
  status: string;
  currency: string;
  cancel_at: number | null;
  cancel_at_period_end: boolean;
  metadata: Record<string, string> | null;
  items: { data: { id: string; quantity?: number; price: { product: string | { id: string }; recurring: { interval: string } | null } }[] };
};

export type Invoice = {
  total: number;
  /** Saldo do cliente antes desta fatura: negativo = crédito, que o Stripe desconta sozinho. */
  starting_balance: number;
  lines: {
    has_more: boolean;
    data: { amount: number; parent: { subscription_item_details?: { proration: boolean } | null; invoice_item_details?: { proration: boolean } | null } | null }[];
  };
};

/**
 * O que o portal do Stripe deixa fazer: cartão, recibos e cancelar no fim do período pago. Plano e quantidade
 * não: quem muda é o app, pelos preços e pela equipe. Mudou algo aqui? Suba a versão: a configuração do
 * Stripe é achada por ela, e a nova é criada sozinha.
 */
export const PORTAL_VERSION = "2";
/** A frase do alto do portal (o Stripe aceita até 60 caracteres). */
export const PORTAL_HEADLINE = "Sua assinatura da Sartelia: cartão, recibos e plano.";
export const PORTAL_CONFIG: Record<string, Param> = {
  name: `Sartelia ${PORTAL_VERSION}`,
  metadata: { alinhavo_portal: PORTAL_VERSION },
  business_profile: { headline: PORTAL_HEADLINE },
  features: {
    customer_update: { enabled: false },
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    subscription_cancel: {
      enabled: true,
      mode: "at_period_end",
      cancellation_reason: { enabled: true, options: ["too_expensive", "missing_features", "switched_service", "unused", "too_complex", "low_quality", "customer_service", "other"] },
    },
    subscription_update: { enabled: false },
  },
};

export type StripeApi = {
  getSubscription(id: string): Promise<Subscription>;
  /** A fatura que a troca geraria agora, sem gerar nada. */
  previewChange(id: string, items: Param[], prorationDate: number): Promise<Invoice>;
  /** Cobra a diferença na hora; cartão recusado = StripeError 402 e nada muda. */
  changeSubscription(id: string, items: Param[], prorationDate: number): Promise<Subscription>;
  /** Com o cancelamento marcado: quanto ainda sai no fim do período, já descontado o crédito (0 = nada). */
  lastCharge(id: string): Promise<number>;
  openPortal(customerId: string, returnUrl: string): Promise<{ url: string }>;
  createCheckout(input: CheckoutInput): Promise<CheckoutSession>;
  getCheckout(id: string): Promise<CheckoutSession>;
  expireCheckout(id: string): Promise<CheckoutSession>;
};

export function stripeApi(key: string, doFetch: typeof fetch = fetch): StripeApi {
  async function call<T>(method: "GET" | "POST", path: string, params: Record<string, Param> = {}): Promise<T> {
    const res = await doFetch(`https://api.stripe.com/v1/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        "Stripe-Version": STRIPE_VERSION,
        ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      },
      body: method === "POST" ? encodeForm(params).toString() : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => null)) as (T & { error?: { code?: string; type?: string; param?: string } }) | null;
    if (!res.ok || !body) throw new StripeError(res.status, body?.error?.code ?? body?.error?.type ?? "sem-codigo", body?.error?.param ?? "");
    return body;
  }

  /** O Stripe busca a imagem pelo endereço: no computador de quem programa ele não a alcança. */
  const image = (path: string) => (siteUrl.startsWith("https://") ? [siteUrl + path] : undefined);

  /** Conta nova (ex.: a de produção) ainda sem o catálogo: cria os três produtos com os nossos ids. */
  async function ensureProducts() {
    // O Estilista primeiro: se parar no meio, o plano falta e a próxima tentativa completa o catálogo.
    for (const p of [STYLIST_PRODUCT, ...Object.values(PLAN_PRODUCT)]) {
      try {
        await call("POST", "products", { id: p.id, name: p.name, images: image(p.image) });
      } catch (e) {
        if (!(e instanceof StripeError) || e.code !== "resource_already_exists") throw e;
      }
    }
  }

  /** Pedido com preço de um produto nosso: falta o produto, cria o catálogo e repete uma vez. */
  async function withCatalog<T>(path: string, params: Record<string, Param>): Promise<T> {
    try {
      return await call<T>("POST", path, params);
    } catch (e) {
      if (!(e instanceof StripeError) || e.code !== "resource_missing" || !e.param.includes("product")) throw e;
      await ensureProducts();
      return call<T>("POST", path, params);
    }
  }

  async function portalConfig(): Promise<string> {
    type Config = { id: string; metadata: Record<string, string> | null };
    const { data } = await call<{ data: Config[] }>("GET", "billing_portal/configurations?active=true&limit=100");
    const ours = data.find((c) => c.metadata?.alinhavo_portal === PORTAL_VERSION);
    return (ours ?? (await call<Config>("POST", "billing_portal/configurations", PORTAL_CONFIG))).id;
  }

  const session = (id: string) => `checkout/sessions/${encodeURIComponent(id)}`;
  return {
    createCheckout: async (input) => {
      const params = checkoutParams(input);
      const logo = checkoutLogo(siteUrl);
      if (!("logo" in logo)) return withCatalog("checkout/sessions", params);
      try {
        return await withCatalog("checkout/sessions", { ...params, branding_settings: { ...CHECKOUT_BRAND, ...logo } });
      } catch (e) {
        // Imagem que o Stripe não conseguiu buscar não pode impedir o pagamento.
        if (!(e instanceof StripeError) || !e.param.startsWith("branding_settings")) throw e;
        return withCatalog("checkout/sessions", params);
      }
    },
    getSubscription: (id) => call("GET", `subscriptions/${encodeURIComponent(id)}`),
    previewChange: (id, items, prorationDate) =>
      withCatalog("invoices/create_preview", {
        subscription: id,
        subscription_details: { items, proration_behavior: "always_invoice", proration_date: prorationDate },
      }),
    lastCharge: async (id) => {
      try {
        const { amount_due } = await call<{ amount_due: number }>("POST", "invoices/create_preview", { subscription: id });
        return Math.max(0, amount_due);
      } catch (e) {
        // Sem nada pendente, o Stripe responde que não há próxima fatura.
        if (e instanceof StripeError && e.code === "invoice_upcoming_none") return 0;
        throw e;
      }
    },
    changeSubscription: (id, items, prorationDate) =>
      call("POST", `subscriptions/${encodeURIComponent(id)}`, {
        items,
        proration_behavior: "always_invoice",
        proration_date: prorationDate,
        payment_behavior: "error_if_incomplete",
      }),
    openPortal: async (customer, return_url) =>
      call("POST", "billing_portal/sessions", { customer, configuration: await portalConfig(), return_url, locale: "pt-BR" }),
    getCheckout: (id) => call("GET", `${session(id)}?expand[]=subscription`),
    expireCheckout: (id) => call("POST", `${session(id)}/expire`),
  };
}
