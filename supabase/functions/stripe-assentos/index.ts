// Entrada da Edge Function (Deno, no Supabase). A lógica está em handler.ts,
// testada em supabase/tests-pglite/edge-assentos.test.ts.
// Segredos: WEBHOOK_DISPATCH_SECRET (o que o Cron manda) e STRIPE_SECRET_KEY, que
// aqui precisa de escrita em Subscriptions (docs/07-deploy.md).
import { createClient } from "jsr:@supabase/supabase-js@2";
import type { StripeSubscription } from "../stripe-webhook/handler.ts";
import { handle, type SeatClaim } from "./handler.ts";

// A mesma versão das outras partes que falam com o Stripe (conferida em teste).
const STRIPE_VERSION = "2026-12-16.endive";
const KEY = Deno.env.get("STRIPE_SECRET_KEY")?.trim() ?? "";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function stripe(id: string, params?: Record<string, string | number | boolean>): Promise<StripeSubscription> {
  const res = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(id)}`, {
    method: params ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${KEY}`,
      "Stripe-Version": STRIPE_VERSION,
      ...(params ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: params ? new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString() : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`o Stripe respondeu ${res.status}`);
  return (await res.json()) as StripeSubscription;
}

const mode = /^(?:sk|rk)_(test|live)_/.exec(KEY)?.[1];

Deno.serve((req) =>
  handle(req, {
    dispatchSecret: Deno.env.get("WEBHOOK_DISPATCH_SECRET") ?? "",
    async claim(limit) {
      // Sem chave, o pagamento está desligado: não há o que acertar.
      if (!mode) return [];
      const { data, error } = await supabase.rpc("claim_seat_syncs", { p_livemode: mode === "live", p_limit: limit });
      if (error) throw new Error(`banco: ${error.code} ${error.message}`);
      return (data ?? []) as SeatClaim[];
    },
    async finish(orgId, ok) {
      const { error } = await supabase.rpc("finish_seat_sync", { p_org_id: orgId, p_ok: ok });
      if (error) throw new Error(`banco: ${error.code} ${error.message}`);
    },
    async remind() {
      if (!mode) return 0;
      const { data, error } = await supabase.rpc("remind_pix_due", { p_livemode: mode === "live" });
      if (error) throw new Error(`banco: ${error.code} ${error.message}`);
      return data as number;
    },
    subscription: (id) => stripe(id),
    update: (id, params) => stripe(id, params),
    async apply(args) {
      const { data, error } = await supabase.rpc("apply_billing_subscription", args);
      if (error) throw new Error(`banco: ${error.code} ${error.message}`);
      return data as string;
    },
    now: () => Date.now(),
    uuid: () => crypto.randomUUID(),
    log: (m) => console.error(m),
  }),
);
