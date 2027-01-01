/**
 * O que a assinatura cobra: os itens da página de pagamento, sempre pelos preços de `lib/plans.ts` e pela
 * equipe de agora. Puro: a tela mostra e o servidor recalcula; o navegador só diz o plano e o ciclo.
 */
import { teamSeats, type TeamRole } from "../invite-price";
import { ANNUAL_MONTHS, SEAT_LIMIT, clampSeats, founderPlan, hasPrice, planById, publishedPlans, type Billing, type PlanId } from "../plans";

export type PaidPlanId = "modelista" | "confeccao";

/** Produtos no Stripe: o plano que o aviso libera sai daqui (os mesmos ids da Edge Function stripe-webhook).
 * `image`: o personagem de cada um, em `public/stripe` (gerado por `marca/stripe/gerar.mjs`). */
export const PLAN_PRODUCT: Record<PaidPlanId, { id: string; name: string; image: string }> = {
  modelista: { id: "alinhavo_modelista", name: "Sartelia Modelista", image: "/stripe/modelista.png" },
  confeccao: { id: "alinhavo_confeccao", name: "Sartelia Confecção", image: "/stripe/confeccao.png" },
};
export const STYLIST_PRODUCT = { id: "alinhavo_estilista", name: "Sartelia Confecção, assento Estilista", image: "/stripe/estilista.png" };

export type QuoteItem = { product: string; label: string; quantity: number; unitCents: number };
export type Quote = { planId: PaidPlanId; billing: Billing; items: QuoteItem[]; totalCents: number };

export const isPaidPlan = (id: unknown): id is PaidPlanId => id === "modelista" || id === "confeccao";
export const isBilling = (b: unknown): b is Billing => b === "mensal" || b === "anual";

/** Os planos que se assinam: publicados e com preço. */
export function paidPlans(): PaidPlanId[] {
  return publishedPlans()
    .filter((p) => hasPrice(p) && p.precoPorUsuarioCents > 0)
    .map((p) => p.id as PlanId)
    .filter(isPaidPlan);
}

/** `founder`: a organização tem o preço de lançamento garantido (o banco diz, por billing_founder). */
export function quoteFor(
  planId: PaidPlanId,
  billing: Billing,
  roles: readonly TeamRole[],
  founder = false,
): { ok: true; quote: Quote } | { ok: false; error: string } {
  const plan = founder ? founderPlan(planById(planId)) : planById(planId);
  if (!paidPlans().includes(planId) || !hasPrice(plan)) return { ok: false, error: "Esse plano não está à venda." };
  const { full, stylists } = teamSeats(plan, roles);
  // `clampSeats` pararia em 50 e cobraria a menos.
  if (full > SEAT_LIMIT || stylists > SEAT_LIMIT) {
    return { ok: false, error: `Para equipes com mais de ${SEAT_LIMIT} pessoas, fale com a gente pelo suporte.` };
  }
  const months = billing === "anual" ? ANNUAL_MONTHS : 1;
  const items: QuoteItem[] = [
    {
      product: PLAN_PRODUCT[planId].id,
      label: plan.precoEstilistaCents === undefined ? "Usuário" : "Assento cheio",
      quantity: clampSeats(plan, full),
      unitCents: plan.precoPorUsuarioCents * months,
    },
  ];
  if (stylists > 0 && plan.precoEstilistaCents !== undefined) {
    items.push({ product: STYLIST_PRODUCT.id, label: "Assento Estilista", quantity: stylists, unitCents: plan.precoEstilistaCents * months });
  }
  return { ok: true, quote: { planId, billing, items, totalCents: items.reduce((s, i) => s + i.quantity * i.unitCents, 0) } };
}
