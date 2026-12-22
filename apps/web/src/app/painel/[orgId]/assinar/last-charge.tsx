import { ui } from "@/components/ui";
import { getStripeKey } from "@/lib/billing/server";
import { stripeApi } from "@/lib/billing/stripe";
import { formatMoney } from "@/lib/money";

/**
 * Cancelamento marcado no mensal: quem entrou na equipe depois do último pagamento ainda não foi cobrado, e
 * esses dias saem no fim do período. O valor é o do Stripe; sem ele, o aviso vai sem número.
 */
export async function LastCharge({ subscriptionId, endsOn }: { subscriptionId: string; endsOn: string }) {
  const stripe = getStripeKey();
  if (!stripe) return null;
  let cents: number | null = null;
  try {
    cents = await stripeApi(stripe.key).lastCharge(subscriptionId);
  } catch (e) {
    console.error("[assinatura] última cobrança não lida:", e instanceof Error ? e.message : "erro");
  }
  if (cents === 0) return null;
  return (
    <p className={ui.success} data-ultima-cobranca={cents ?? ""}>
      {cents === null ? (
        `Se alguém entrou na equipe depois do último pagamento, os dias dessa pessoa ainda são cobrados em ${endsOn}.`
      ) : (
        <>
          Última cobrança em {endsOn}: <b>{formatMoney(cents)}</b>, pelos dias de quem entrou na equipe depois do último pagamento. Depois disso, nada mais é cobrado.
        </>
      )}
    </p>
  );
}
