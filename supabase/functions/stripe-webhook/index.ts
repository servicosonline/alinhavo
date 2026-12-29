// Entrada da Edge Function (Deno, no Supabase). A lógica está em handler.ts,
// testada em supabase/tests-pglite/edge-stripe.test.ts.
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY o próprio Supabase põe no ambiente.
// STRIPE_WEBHOOK_SECRET (whsec_…) e STRIPE_SECRET_KEY são configurados à mão
// (docs/07-deploy.md); a chave pode ser restrita, só com leitura de Subscriptions.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { handle, type StripeSubscription } from "./handler.ts";

// A mesma versão de apps/web/src/lib/billing/stripe.ts (o formato da assinatura muda entre versões).
const STRIPE_VERSION = "2026-12-16.endive";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((req) =>
  handle(req, {
    webhookSecret: Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "",
    async subscription(id) {
      const res = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${Deno.env.get("STRIPE_SECRET_KEY") ?? ""}`, "Stripe-Version": STRIPE_VERSION },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`o Stripe respondeu ${res.status}`);
      return (await res.json()) as StripeSubscription;
    },
    async apply(args) {
      const { data, error } = await supabase.rpc("apply_billing_subscription", args);
      if (error) throw new Error(`banco: ${error.code} ${error.message}`);
      return data as string;
    },
    async recordInvoice(args) {
      const { data, error } = await supabase.rpc("record_billing_invoice", args);
      if (error) throw new Error(`banco: ${error.code} ${error.message}`);
      return data as string;
    },
    now: () => Date.now(),
    log: (m) => console.error(m),
  }),
);
