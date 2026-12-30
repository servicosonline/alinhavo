/**
 * Trocar de plano sem deixar ninguém pagar errado: lê a assinatura no Stripe, mostra quanto muda hoje e só
 * depois troca. O ciclo (mensal ou anual) não muda aqui. Dependências por parâmetro, testado com falsas.
 */
import type { TeamRole } from "../invite-price";
import type { Billing } from "../plans";
import { PLAN_PRODUCT, STYLIST_PRODUCT, isPaidPlan, quoteFor, type PaidPlanId, type Quote } from "./quote";
import { StripeError, type Invoice, type Param, type StripeApi, type Subscription } from "./stripe";

/** Quanto vale o valor mostrado na prévia: a troca usa o mesmo instante, então cobra o que a pessoa viu. */
export const PREVIEW_MINUTES = 30;

export const CARD_REFUSED =
  "O cartão não aceitou a cobrança, e o plano continua o mesmo. Confira o cartão em “Cartão, recibos e cancelamento” e tente de novo.";

type Api = Pick<StripeApi, "getSubscription" | "previewChange" | "changeSubscription">;
type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });

const productOf = (p: string | { id: string }) => (typeof p === "string" ? p : p.id);
const mainItem = (sub: Subscription) => sub.items.data.find((i) => Object.values(PLAN_PRODUCT).some((p) => p.id === productOf(i.price.product)));

/** O plano e o ciclo que o Stripe cobra agora; null = assinatura sem um plano nosso. */
export function currentPlan(sub: Subscription): { planId: PaidPlanId; billing: Billing } | null {
  const main = mainItem(sub);
  if (!main) return null;
  const planId = Object.entries(PLAN_PRODUCT).find(([, p]) => p.id === productOf(main.price.product))?.[0];
  if (!isPaidPlan(planId)) return null;
  return { planId, billing: main.price.recurring?.interval === "year" ? "anual" : "mensal" };
}

/** Os itens da assinatura no plano novo: troca o principal no lugar e põe, acerta ou tira o assento Estilista. */
export function changeItems(sub: Subscription, quote: Quote): Param[] {
  const interval = quote.billing === "anual" ? "year" : "month";
  const priced = (i: Quote["items"][number]) => ({
    quantity: i.quantity,
    price_data: { currency: sub.currency, product: i.product, unit_amount: i.unitCents, recurring: { interval } },
  });
  const wantedMain = quote.items.find((i) => i.product !== STYLIST_PRODUCT.id)!;
  const wantedStylist = quote.items.find((i) => i.product === STYLIST_PRODUCT.id);
  const stylist = sub.items.data.find((i) => productOf(i.price.product) === STYLIST_PRODUCT.id);
  const items: Param[] = [{ id: mainItem(sub)!.id, ...priced(wantedMain) }];
  if (stylist) items.push(wantedStylist ? { id: stylist.id, ...priced(wantedStylist) } : { id: stylist.id, deleted: true });
  else if (wantedStylist) items.push(priced(wantedStylist));
  return items;
}

/** Quanto a troca cobra hoje (negativo = vira crédito): só as linhas proporcionais, menos o crédito que o cliente já tem. */
export function prorationCents(invoice: Invoice): number {
  // Lista cortada: não dá para somar as linhas; vale o total da fatura.
  const cents = invoice.lines.has_more
    ? invoice.total
    : invoice.lines.data
        .filter((l) => (l.parent?.subscription_item_details ?? l.parent?.invoice_item_details)?.proration)
        .reduce((s, l) => s + l.amount, 0);
  return cents > 0 ? Math.max(0, cents + invoice.starting_balance) : cents;
}

export type ChangeInput = {
  orgId: string;
  subscriptionId: string;
  planId: PaidPlanId;
  roles: readonly TeamRole[];
  /** Tem o preço de lançamento garantido? */
  founder: boolean;
  /** Agora, em ms. */
  now: number;
};
export type ChangePreview = { quote: Quote; todayCents: number; prorationDate: number };

async function load(input: ChangeInput, stripe: Api): Promise<{ ok: true; sub: Subscription; quote: Quote } | Fail> {
  const sub = await stripe.getSubscription(input.subscriptionId);
  if (sub.metadata?.org_id !== input.orgId) return fail("Não encontramos a assinatura desta organização. Fale com o suporte.");
  if (sub.status === "past_due" || sub.status === "unpaid") return fail("Há um pagamento atrasado. Acerte o pagamento antes de trocar de plano.");
  if (sub.status !== "active") return fail("A assinatura não está ativa. Atualize a página.");
  if (sub.cancel_at_period_end || sub.cancel_at !== null) {
    return fail("O cancelamento está marcado. Para trocar de plano, primeiro renove a assinatura em “Cartão, recibos e cancelamento”.");
  }
  const now = currentPlan(sub);
  if (!now) return fail("Não encontramos o plano desta assinatura. Fale com o suporte.");
  if (now.planId === input.planId) return fail("A organização já está nesse plano. Atualize a página.");
  const quoted = quoteFor(input.planId, now.billing, input.roles, input.founder);
  return quoted.ok ? { ok: true, sub, quote: quoted.quote } : quoted;
}

export async function previewChange(input: ChangeInput, stripe: Api): Promise<{ ok: true; preview: ChangePreview } | Fail> {
  const loaded = await load(input, stripe);
  if (!loaded.ok) return loaded;
  const prorationDate = Math.floor(input.now / 1000);
  const invoice = await stripe.previewChange(loaded.sub.id, changeItems(loaded.sub, loaded.quote), prorationDate);
  return { ok: true, preview: { quote: loaded.quote, todayCents: prorationCents(invoice), prorationDate } };
}

/** Troca de verdade. `seen` é o que a pessoa viu na prévia: mudou, ela confere de novo antes de pagar. */
export async function confirmChange(
  input: ChangeInput,
  seen: { totalCents: number; prorationDate: number },
  stripe: Api,
): Promise<{ ok: true; billing: Billing } | Fail> {
  const age = input.now / 1000 - seen.prorationDate;
  if (!Number.isInteger(seen.prorationDate) || age < -60 || age > PREVIEW_MINUTES * 60) return fail("O valor mostrado venceu. Veja o valor de novo antes de confirmar.");
  const loaded = await load(input, stripe);
  if (!loaded.ok) return loaded;
  if (loaded.quote.totalCents !== seen.totalCents) return fail("A equipe ou o preço mudou. Veja o valor de novo antes de confirmar.");
  try {
    await stripe.changeSubscription(loaded.sub.id, changeItems(loaded.sub, loaded.quote), seen.prorationDate);
  } catch (e) {
    if (e instanceof StripeError && e.status === 402) return fail(CARD_REFUSED);
    throw e;
  }
  return { ok: true, billing: loaded.quote.billing };
}
