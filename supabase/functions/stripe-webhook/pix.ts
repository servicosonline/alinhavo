/**
 * O Pix no aviso do Stripe (Fase 16.4): o ano pago de uma vez e a diferença da equipe no meio dele. Não há
 * assinatura nem fatura no Stripe; o que foi comprado vai nos dados (`metadata`) da página de pagamento, que só
 * o servidor do app cria, com a chave secreta. O plano só entra com a página PAGA: a concluída sem o dinheiro
 * (`payment_status: unpaid`) não libera nada, e a confirmação chega depois em async_payment_succeeded.
 *
 * O banco (apply_pix_payment) usa o id do pagamento como chave: os dois avisos, ou o mesmo repetido, valem um.
 */

export const PIX_EVENTS: readonly string[] = ["checkout.session.completed", "checkout.session.async_payment_succeeded"];

/** A página de pagamento como vem no aviso (só o que usamos). */
export type CheckoutNotice = {
  id: string;
  mode: string;
  payment_status: string;
  livemode: boolean;
  amount_total: number | null;
  currency: string | null;
  payment_intent: string | { id: string } | null;
  customer?: string | { id: string } | null;
  metadata: Record<string, string> | null;
};

/** O que vai para o banco (argumentos de apply_pix_payment). */
export type PixPayment = {
  p_id: string;
  p_livemode: boolean;
  p_org_id: string | null;
  p_kind: "anual" | "assentos";
  p_plan_id: string;
  p_seats: number;
  p_stylist_seats: number;
  p_from: string | null;
  p_until: string | null;
  p_amount_cents: number;
  p_currency: string;
  p_customer_id: string | null;
  p_paid_at: string;
};

export type PixRefundNotice = {
  livemode?: boolean;
  refunded?: boolean;
  amount?: number;
  amount_refunded?: number;
  payment_intent?: string | { id: string } | null;
  payment_method_details?: { type?: string } | null;
};

/** O que vai para o banco (argumentos de refund_pix_payment). */
export type PixRefund = { p_id: string; p_livemode: boolean; p_pix: boolean; p_full: boolean; p_refunded_cents: number };

export type PixDeps = { apply(args: PixPayment): Promise<string>; refund(args: PixRefund): Promise<string> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const idOf = (v: string | { id: string }): string => (typeof v === "string" ? v : v.id);
const count = (v: string | undefined) => (v !== undefined && /^\d{1,3}$/.test(v) ? Number(v) : null);

/** null = não é nosso Pix, ou ainda não foi pago. Nosso e ilegível é erro: o Stripe insiste e o log mostra. */
export function toPixPayment(s: CheckoutNotice, paidAtMs: number): PixPayment | null {
  // A página da assinatura no cartão também conclui: quem cuida dela são os avisos da assinatura.
  const kind = s.metadata?.compra;
  if (s.mode !== "payment" || (kind !== "anual" && kind !== "assentos") || s.payment_status !== "paid") return null;
  const m = s.metadata!;
  const seats = count(m.cheios);
  const stylists = count(m.estilistas);
  if (
    !s.payment_intent || !Number.isInteger(s.amount_total) || s.amount_total! <= 0 || s.currency !== "brl" || seats === null || stylists === null ||
    (m.plano !== "modelista" && m.plano !== "confeccao") || (kind === "assentos" && !(DAY.test(m.de ?? "") && DAY.test(m.ate ?? "")))
  ) {
    throw new Error("Pix ilegível");
  }
  return {
    p_id: idOf(s.payment_intent),
    p_livemode: s.livemode,
    p_org_id: UUID.test(m.org_id ?? "") ? m.org_id! : null,
    p_kind: kind,
    p_plan_id: m.plano,
    p_seats: seats,
    p_stylist_seats: stylists,
    p_from: kind === "assentos" ? m.de! : null,
    p_until: kind === "assentos" ? m.ate! : null,
    p_amount_cents: s.amount_total!,
    p_currency: s.currency,
    p_customer_id: s.customer ? idOf(s.customer) : null,
    p_paid_at: new Date(paidAtMs).toISOString(),
  };
}

/**
 * Devolução (charge.refunded) ou contestação (charge.dispute.created, que no Pix devolve o valor inteiro e não
 * tem defesa). null = não é um Pix nosso: segue o caminho do cartão.
 */
export async function refundPix(type: string, n: PixRefundNotice, deps: PixDeps): Promise<string | null> {
  if (!n.payment_intent) return null;
  const kind = n.payment_method_details?.type;
  if (kind !== undefined && kind !== "pix") return null;
  const out = await deps.refund({
    p_id: idOf(n.payment_intent),
    p_livemode: n.livemode ?? true,
    p_pix: kind === "pix",
    p_full: type === "charge.dispute.created" || n.refunded === true,
    p_refunded_cents: (type === "charge.dispute.created" ? n.amount : n.amount_refunded) ?? 0,
  });
  return out === "outro" ? null : out;
}
