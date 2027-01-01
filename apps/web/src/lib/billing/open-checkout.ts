/**
 * Abrir a página de pagamento sem deixar ninguém pagar duas vezes: uma página por organização. A anterior é
 * encerrada antes; se ela já foi paga e o aviso ainda não chegou, não abre outra. Dependências por parâmetro
 * (o banco e o Stripe), testado com falsas.
 */
import type { CheckoutInput, StripeApi } from "./stripe";
import { PIX_MINUTES } from "./pix";
import { StripeError } from "./stripe";

export const PAYMENT_IN_FLIGHT =
  "Já recebemos um pagamento desta organização e estamos confirmando. Espere uns minutos e atualize a página; se o plano não entrar, fale com o suporte.";

export const PIX_WAITING = `Há um Pix gerado e ainda não pago. Pague o código que você já tem ou espere ele vencer (até ${PIX_MINUTES} minutos) e tente de novo.`;
/** O Stripe tem um valor máximo por Pix. */
export const PIX_TOO_LARGE = "O valor passa do limite de um Pix no Stripe. Assine no cartão ou fale com a gente pelo suporte.";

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
  const refusal = { paga: PAYMENT_IN_FLIGHT, esperando: PIX_WAITING } as const;
  /** Encerra uma página antiga. "paga" = não dá mais para encerrar; "esperando" = Pix gerado, que ainda pode ser pago. */
  async function retire(id: string): Promise<"livre" | "paga" | "esperando"> {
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
    if (s.mode === "payment") {
      if (s.status !== "complete") return "livre";
      if (s.payment_status === "paid") return "paga";
      // Concluída sem o dinheiro: o código ainda pode ser pago até vencer. Depois disso, não prende ninguém.
      return (s.expires_at ?? 0) * 1000 + PIX_MINUTES * 60_000 > input.now ? "esperando" : "livre";
    }
    // Paga, mas a assinatura já terminou (o aviso falhou e alguém cancelou no Stripe): pode assinar de novo.
    const ended = ["canceled", "incomplete_expired"].includes(s.subscription?.status ?? "");
    return s.status === "complete" && !ended ? "paga" : "livre";
  }

  const begin = await store.begin();
  if (!begin.ok) return begin;
  const before = begin.sessionId ? await retire(begin.sessionId) : "livre";
  if (before !== "livre") return { ok: false, error: refusal[before] };

  let created;
  try {
    created = await stripe.createCheckout({ ...input, customerId: begin.customerId });
  } catch (e) {
    if (input.pix && e instanceof StripeError && e.code === "amount_too_large") return { ok: false, error: PIX_TOO_LARGE };
    throw e;
  }
  if (!created.url) throw new Error("O Stripe não devolveu o endereço da página.");
  let previous: string | null;
  try {
    previous = await store.swap(created.id);
  } catch (e) {
    await stripe.expireCheckout(created.id).catch(() => {});
    throw e;
  }
  // Outra aba abriu uma página nesse meio-tempo.
  const meanwhile = previous && previous !== begin.sessionId ? await retire(previous) : "livre";
  if (previous && meanwhile !== "livre") {
    await stripe.expireCheckout(created.id);
    await store.swap(previous);
    return { ok: false, error: refusal[meanwhile] };
  }
  return { ok: true, url: created.url };
}
