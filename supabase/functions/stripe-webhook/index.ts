// Entrada da Edge Function (Deno, no Supabase). A lógica está em handler.ts,
// testada em supabase/tests-pglite/edge-stripe.test.ts.
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY o próprio Supabase põe no ambiente.
// STRIPE_WEBHOOK_SECRET (whsec_…) e STRIPE_SECRET_KEY são configurados à mão
// (docs/07-deploy.md); a chave pode ser restrita: Subscriptions (leitura) e Invoices (escrita, só para o
// desconto da indicação).
import { createClient } from "jsr:@supabase/supabase-js@2";
import type { DraftInvoice, InvoiceItem, InvoiceLine } from "./credit.ts";
import { handle, type StripeSubscription } from "./handler.ts";

// A mesma versão de apps/web/src/lib/billing/stripe.ts (o formato da assinatura muda entre versões).
const STRIPE_VERSION = "2026-12-16.endive";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function stripe<T>(path: string, post?: { params: Record<string, string | number>; idempotencyKey: string }): Promise<T> {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: post ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${Deno.env.get("STRIPE_SECRET_KEY") ?? ""}`,
      "Stripe-Version": STRIPE_VERSION,
      ...(post ? { "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": post.idempotencyKey } : {}),
    },
    body: post ? new URLSearchParams(Object.entries(post.params).map(([k, v]) => [k, String(v)])).toString() : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`o Stripe respondeu ${res.status}`);
  return (await res.json()) as T;
}

/** Uma lista do Stripe até o fim. */
async function all<T extends { id: string }>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const after = out.length ? `&starting_after=${encodeURIComponent(out[out.length - 1]!.id)}` : "";
    const page = await stripe<{ data: T[]; has_more: boolean }>(`${path}limit=100${after}`);
    out.push(...page.data);
    if (!page.has_more || page.data.length === 0) return out;
  }
}

async function db<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(`banco: ${error.code} ${error.message}`);
  return data as T;
}

const subscription = (id: string) => stripe<StripeSubscription>(`subscriptions/${encodeURIComponent(id)}`);

Deno.serve((req) =>
  handle(req, {
    webhookSecret: Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "",
    subscription,
    apply: (args) => db("apply_billing_subscription", args),
    recordInvoice: (args) => db("record_billing_invoice", args),
    credit: {
      creditOpen: (id, org, live) => db("referral_credit_open", { p_invoice_id: id, p_org_id: org, p_livemode: live }),
      reserve: (args) => db("referral_reserve", args),
      invoiceOpen: (id) => db("referral_invoice_open", { p_invoice_id: id }),
      settle: (id, used) => db("referral_settle", { p_invoice_id: id, p_used: used }),
      refund: (id) => db("referral_refund", { p_invoice_id: id }),
      invoicesOf: async (pi) =>
        (await all<{ id: string; invoice: string }>(`invoice_payments?payment[type]=payment_intent&payment[payment_intent]=${encodeURIComponent(pi)}&`)).map((p) => p.invoice),
      invoice: (id) => stripe<DraftInvoice>(`invoices/${encodeURIComponent(id)}`),
      lines: (id) => all<InvoiceLine & { id: string }>(`invoices/${encodeURIComponent(id)}/lines?`),
      items: (id) => all<InvoiceItem>(`invoiceitems?invoice=${encodeURIComponent(id)}&`),
      addItem: async (params, idempotencyKey) => void (await stripe("invoiceitems", { params, idempotencyKey })),
      yearly: async (id) => (await subscription(id)).items.data.some((i) => i.price.recurring?.interval === "year"),
    },
    pix: {
      apply: (args) => db("apply_pix_payment", args),
      refund: (args) => db("refund_pix_payment", args),
    },
    now: () => Date.now(),
    log: (m) => console.error(m),
  }),
);
