/**
 * Abrir a página de pagamento sem deixar ninguém pagar duas vezes: uma página por organização. A anterior é
 * encerrada antes; se ela já foi paga e o aviso ainda não chegou, não abre outra. Dependências por parâmetro
 * (o banco e o Stripe), testado com falsas.
 */
import type { CheckoutInput, StripeApi } from "./stripe";
import { StripeError } from "./stripe";

export const PAYMENT_IN_FLIGHT =
  "Já recebemos um pagamento desta organização e estamos confirmando. Espere uns minutos e atualize a página; se o plano não entrar, fale com o suporte.";

export type CheckoutStore = {
  /** begin_checkout: recusa com a mensagem pronta para a tela. */
  begin(): Promise<{ ok: true; customerId: string | null; sessionId: string | null } | { ok: false; error: string }>;
  /** swap_checkout: guarda a página nova e devolve a anterior. */
  swap(sessionId: string): Promise<string | null>;
};

export async function openCheckout(
  input: Omit<CheckoutInput, "customerId">,
  store: CheckoutStore,
  stripe: Pick<StripeApi, "createCheckout" | "getCheckout" | "expireCheckout">,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  /** Encerra uma página antiga. "paga" = não dá mais para encerrar. */
  async function retire(id: string): Promise<"livre" | "paga"> {
    let s;
    try {
      s = await stripe.getCheckout(id);
    } catch (e) {
      // De outro modo (teste ou real) ou de outra conta: não atrapalha.
      if (e instanceof StripeError && e.code === "resource_missing") return "livre";
      throw e;
    }
    // O id guardado poderia ter sido posto à mão pelo dono: só mexe na página desta organização.
    if (s.metadata?.org_id !== input.orgId) return "livre";
    if (s.status === "open") {
      try {
        await stripe.expireCheckout(id);
        return "livre";
      } catch (e) {
        // Pagou entre a leitura e o encerramento?
        s = await stripe.getCheckout(id);
        if (s.status === "open") throw e;
      }
    }
    // Paga, mas a assinatura já terminou (o aviso falhou e alguém cancelou no Stripe): pode assinar de novo.
    const ended = ["canceled", "incomplete_expired"].includes(s.subscription?.status ?? "");
    return s.status === "complete" && !ended ? "paga" : "livre";
  }

  const begin = await store.begin();
  if (!begin.ok) return begin;
  if (begin.sessionId && (await retire(begin.sessionId)) === "paga") return { ok: false, error: PAYMENT_IN_FLIGHT };

  const created = await stripe.createCheckout({ ...input, customerId: begin.customerId });
  if (!created.url) throw new Error("O Stripe não devolveu o endereço da página.");
  let previous: string | null;
  try {
    previous = await store.swap(created.id);
  } catch (e) {
    await stripe.expireCheckout(created.id).catch(() => {});
    throw e;
  }
  // Outra aba abriu uma página nesse meio-tempo.
  if (previous && previous !== begin.sessionId && (await retire(previous)) === "paga") {
    await stripe.expireCheckout(created.id);
    await store.swap(previous);
    return { ok: false, error: PAYMENT_IN_FLIGHT };
  }
  return { ok: true, url: created.url };
}
