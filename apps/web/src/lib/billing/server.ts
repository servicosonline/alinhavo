import "server-only";
import type { createClient } from "../supabase/server";
import { stripeMode } from "./stripe";

type Client = Awaited<ReturnType<typeof createClient>>;

let reported = false;

/** A chave do Stripe (STRIPE_SECRET_KEY, só no servidor); null = pagamento desligado. */
export function getStripeKey(): { key: string; live: boolean } | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  const mode = stripeMode(key);
  if (!key || !mode) {
    if (key && !reported) {
      reported = true;
      console.error("[assinar] STRIPE_SECRET_KEY não é uma chave secreta do Stripe (sk_ ou rk_).");
    }
    return null;
  }
  return { key, live: mode === "real" };
}

/** O anual no Pix aparece nas telas? Ligado à mão (STRIPE_PIX=1) depois do Pix e dos avisos no Stripe (docs/07-deploy.md). */
export const pixEnabled = () => process.env.STRIPE_PIX?.trim() === "1";

/**
 * O pagamento está aberto para quem está logado? Com a chave de testes, só para a equipe da plataforma: o
 * cartão de teste é público, e qualquer cliente liberaria o plano sem pagar.
 */
export async function billingOpen(supabase: Client): Promise<{ key: string; live: boolean } | null> {
  const stripe = getStripeKey();
  if (!stripe || stripe.live) return stripe;
  const { data } = await supabase.rpc("my_platform_role");
  return data ? stripe : null;
}
