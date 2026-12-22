/**
 * O pouco da API do Stripe que o app usa, por fetch (sem o SDK): abrir, ler e encerrar a página de
 * pagamento. A chave só existe no servidor (`server.ts`). Testado com fetch falso.
 */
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

type Param = string | number | boolean | null | undefined | Param[] | { [k: string]: Param };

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
  /** Só na leitura (getCheckout), já com o estado; null antes do pagamento. */
  subscription?: { status: string } | null;
};

export type CheckoutInput = {
  orgId: string;
  quote: Quote;
  /** Cliente que já existe no Stripe; sem ele, o Stripe cria um com o e-mail. */
  customerId: string | null;
  email: string;
  origin: string;
  now: number;
};

/** O pedido da página de pagamento. Só cartão, só em reais, sem conversão de moeda (até a Fase 16.5). */
export function checkoutParams(input: CheckoutInput): Record<string, Param> {
  const { orgId, quote } = input;
  const base = `${input.origin}/painel/${orgId}/assinar`;
  const metadata = { org_id: orgId };
  return {
    mode: "subscription",
    locale: "pt-BR",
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

export type StripeApi = {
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

  /** Conta nova (ex.: a de produção) ainda sem o catálogo: cria os três produtos com os nossos ids. */
  async function ensureProducts() {
    for (const p of [...Object.values(PLAN_PRODUCT), STYLIST_PRODUCT]) {
      try {
        await call("POST", "products", { id: p.id, name: p.name });
      } catch (e) {
        if (!(e instanceof StripeError) || e.code !== "resource_already_exists") throw e;
      }
    }
  }

  const session = (id: string) => `checkout/sessions/${encodeURIComponent(id)}`;
  return {
    async createCheckout(input) {
      const params = checkoutParams(input);
      try {
        return await call("POST", "checkout/sessions", params);
      } catch (e) {
        if (!(e instanceof StripeError) || e.code !== "resource_missing" || !e.param.includes("product")) throw e;
        await ensureProducts();
        return call("POST", "checkout/sessions", params);
      }
    },
    getCheckout: (id) => call("GET", `${session(id)}?expand[]=subscription`),
    expireCheckout: (id) => call("POST", `${session(id)}/expire`),
  };
}
