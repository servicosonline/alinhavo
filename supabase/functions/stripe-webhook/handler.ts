/**
 * Edge Function `stripe-webhook`: recebe os avisos do Stripe sobre assinaturas e
 * atualiza o plano da organização. É pública (o Stripe não manda JWT): quem garante
 * a origem é a assinatura do aviso, conferida antes de ler o conteúdo.
 *
 * Assinatura (cabeçalho Stripe-Signature): `t=<unix>,v1=<hex>[,v1=<hex>…]`, com
 * v1 = HMAC-SHA256(segredo do endpoint, `${t}.${corpo}`). Só `v1` vale (o `v0` é
 * de teste) e o aviso vence em SIGNATURE_TOLERANCE_S.
 *
 * O aviso só diz QUAL assinatura mudou. O estado vem de uma busca na API do Stripe:
 * os avisos chegam fora de ordem, e o horário deles só tem precisão de segundo. O
 * banco (apply_billing_subscription) guarda quando a busca começou e ignora a leitura
 * mais velha que a já aplicada.
 *
 * Falhou a busca ou a gravação: 500, e o Stripe tenta de novo por até 3 dias.
 *
 * Lógica pura (sem Deno nem Supabase): `index.ts` liga às dependências reais;
 * os testes passam dependências falsas.
 */

export const SIGNATURE_TOLERANCE_S = 300;

/** Os avisos que mudam o plano. Os outros recebem 200 e são ignorados. */
export const HANDLED_EVENTS: readonly string[] = [
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
];

/** Produtos no Stripe (os mesmos ids de apps/web/src/lib/billing/quote.ts, conferidos em teste). */
export const PLAN_PRODUCT: Readonly<Record<string, string>> = {
  alinhavo_modelista: "modelista",
  alinhavo_confeccao: "confeccao",
};
export const STYLIST_PRODUCT = "alinhavo_estilista";

export type StripeSubscription = {
  id: string;
  status: string;
  livemode: boolean;
  currency: string;
  customer: string | { id: string };
  cancel_at: number | null;
  cancel_at_period_end: boolean;
  metadata: Record<string, string> | null;
  items: {
    data: {
      id: string;
      quantity?: number;
      current_period_end?: number;
      price: { product: string | { id: string }; recurring: { interval: string } | null };
    }[];
  };
};

/** O que vai para o banco (argumentos de apply_billing_subscription). */
export type Applied = {
  p_event_id: string;
  p_event_type: string;
  p_observed_at: string;
  p_livemode: boolean;
  p_org_id: string | null;
  p_subscription_id: string;
  p_customer_id: string;
  p_provider_status: string;
  p_plan_id: string | null;
  p_billing: string | null;
  p_currency: string;
  p_seats: number | null;
  p_stylist_seats: number;
  p_period_end: string | null;
  p_cancel_at_period_end: boolean;
};

export type Deps = {
  /** Segredo do endpoint (STRIPE_WEBHOOK_SECRET); vazio = função desligada. */
  webhookSecret: string;
  subscription(id: string): Promise<StripeSubscription>;
  apply(args: Applied): Promise<string>;
  /** Agora, em ms. */
  now(): number;
  log(message: string): void;
};

const encoder = new TextEncoder();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function hmacHex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(text));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compara sem parar na primeira diferença. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** O aviso é mesmo do Stripe e é recente? */
export async function validSignature(header: string | null, body: string, secret: string, nowMs: number): Promise<boolean> {
  if (!header || !secret) return false;
  let t = "";
  const given: string[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (name === "t") t = value;
    else if (name === "v1") given.push(value);
  }
  if (!/^\d{1,12}$/.test(t) || given.length === 0) return false;
  if (Math.abs(nowMs / 1000 - Number(t)) > SIGNATURE_TOLERANCE_S) return false;
  const expected = await hmacHex(secret, `${t}.${body}`);
  return given.some((g) => same(g, expected));
}

const idOf = (v: string | { id: string }): string => (typeof v === "string" ? v : v.id);
const iso = (unix: number | null | undefined): string | null => (unix ? new Date(unix * 1000).toISOString() : null);

/** A assinatura do Stripe nos termos do Alinhavo: plano e assentos saem dos itens cobrados. */
export function toApplied(event: { id: string; type: string }, sub: StripeSubscription, observedAtMs: number): Applied {
  let plan: string | null = null;
  let seats: number | null = null;
  let stylists = 0;
  let billing: string | null = null;
  let end: number | undefined;
  for (const item of sub.items.data) {
    const product = idOf(item.price.product);
    if (PLAN_PRODUCT[product]) {
      plan = PLAN_PRODUCT[product]!;
      seats = item.quantity ?? 1;
      billing = item.price.recurring?.interval === "year" ? "anual" : "mensal";
      end = item.current_period_end;
    } else if (product === STYLIST_PRODUCT) {
      stylists = item.quantity ?? 0;
    }
  }
  const org = sub.metadata?.org_id ?? "";
  return {
    p_event_id: event.id,
    p_event_type: event.type,
    p_observed_at: new Date(observedAtMs).toISOString(),
    p_livemode: sub.livemode,
    p_org_id: UUID.test(org) ? org : null,
    p_subscription_id: sub.id,
    p_customer_id: idOf(sub.customer),
    p_provider_status: sub.status,
    p_plan_id: plan,
    p_billing: billing,
    p_currency: sub.currency,
    p_seats: seats,
    p_stylist_seats: stylists,
    p_period_end: iso(end),
    // O cancelamento marcado vem de um jeito ou de outro, conforme o modo de cobrança da assinatura.
    p_cancel_at_period_end: sub.cancel_at_period_end || sub.cancel_at !== null,
  };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  // O corpo cru: a assinatura é dos bytes, não do JSON relido.
  const body = await req.text();
  if (!(await validSignature(req.headers.get("stripe-signature"), body, deps.webhookSecret, deps.now()))) {
    return json(400, { error: "Assinatura inválida." });
  }
  let event: { id?: unknown; type?: unknown; data?: { object?: { id?: unknown } } };
  try {
    event = JSON.parse(body);
  } catch {
    return json(400, { error: "Aviso ilegível." });
  }
  const { id, type } = event;
  const subscriptionId = event.data?.object?.id;
  if (typeof id !== "string" || typeof type !== "string") return json(400, { error: "Aviso ilegível." });
  if (!HANDLED_EVENTS.includes(type)) return json(200, { resultado: "ignorado" });
  if (typeof subscriptionId !== "string" || !subscriptionId.startsWith("sub_")) return json(400, { error: "Aviso ilegível." });
  try {
    const observedAt = deps.now();
    const sub = await deps.subscription(subscriptionId);
    const resultado = await deps.apply(toApplied({ id, type }, sub, observedAt));
    if (["duplicada", "cortesia", "sem-organizacao"].includes(resultado)) deps.log(`[stripe] ${type} ${subscriptionId}: ${resultado}`);
    return json(200, { resultado });
  } catch (e) {
    deps.log(`[stripe] ${type} ${subscriptionId} falhou: ${e instanceof Error ? e.message : "erro"}`);
    return json(500, { error: "Não foi possível aplicar o aviso." });
  }
}
