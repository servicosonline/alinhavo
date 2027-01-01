/**
 * O crédito de indicação na fatura do Stripe (parte da `stripe-webhook`; regras no banco, em
 * 20261231190000_desconto_da_indicacao.sql).
 *
 * A fatura de renovação nasce rascunho e fica assim por cerca de uma hora: é aí que o desconto entra, como um
 * item negativo preso a ELA. Nunca como cupom da assinatura nem como item pendente, que a cobrança de uma troca
 * de plano ou de um assento novo usaria antes da hora.
 *
 * O banco responde primeiro: sem crédito, nenhuma chamada ao Stripe. Isso importa porque o Stripe segura a
 * finalização por até 72 h enquanto o invoice.created não recebe um 200.
 *
 * Reserva no banco → item no Stripe → fatura paga → baixa no banco. Quem diz se o desconto foi usado é a fatura:
 * o item é procurado nela antes de lançar (a chave de idempotência vence em 24 h) e antes de dar baixa.
 */

export const CREATED_EVENT = "invoice.created";
/** A fatura não vai mais ser paga: o crédito volta para a pessoa. */
export const DEAD_EVENTS: readonly string[] = ["invoice.voided", "invoice.marked_uncollectible", "invoice.deleted"];
/** O dinheiro voltou (ou pode voltar): o crédito que aquele pagamento fez nascer é cancelado. */
export const REFUND_EVENTS: readonly string[] = ["charge.refunded", "charge.dispute.created"];
export const DISCOUNT_LABEL = "Desconto por indicação";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DraftInvoice = {
  id: string;
  status: string;
  livemode: boolean;
  currency: string;
  customer: string | { id: string };
  total: number;
  /** Saldo do cliente: negativo = crédito que o Stripe desconta sozinho. */
  starting_balance: number;
};
export type InvoiceLine = {
  amount: number;
  parent: { subscription_item_details?: { proration: boolean } | null } | null;
};
export type InvoiceItem = { id: string; metadata: Record<string, string> | null };

export type Reserve = {
  p_invoice_id: string;
  p_subscription_id: string;
  p_org_id: string;
  p_livemode: boolean;
  p_base_cents: number;
  p_months: 1 | 12;
  p_cap_cents: number;
};

export type CreditDeps = {
  /** Banco. */
  creditOpen(invoiceId: string, orgId: string, livemode: boolean): Promise<boolean>;
  reserve(args: Reserve): Promise<number>;
  invoiceOpen(invoiceId: string): Promise<boolean>;
  settle(invoiceId: string, used: boolean): Promise<string>;
  /** Cancela os créditos que nasceram desta cobrança. */
  refund(invoiceId: string): Promise<string>;
  /** Stripe. */
  /** As faturas pagas por este pagamento (a cobrança não diz mais de qual fatura é). */
  invoicesOf(paymentIntentId: string): Promise<string[]>;
  invoice(id: string): Promise<DraftInvoice>;
  /** Todas as linhas, não só as primeiras que vêm na fatura. */
  lines(id: string): Promise<InvoiceLine[]>;
  /** Os itens avulsos da fatura, os mais novos primeiro. */
  items(id: string): Promise<InvoiceItem[]>;
  addItem(params: Record<string, string | number>, idempotencyKey: string): Promise<void>;
  /** A assinatura cobra por ano? */
  yearly(subscriptionId: string): Promise<boolean>;
};

/** A fatura como vem no aviso: só diz qual é e por que nasceu. */
export type InvoiceNotice = {
  id?: unknown;
  livemode?: unknown;
  billing_reason?: unknown;
  parent?: { subscription_details?: { subscription?: string | { id: string } | null; metadata?: Record<string, string> | null } | null } | null;
};

const idOf = (v: string | { id: string }) => (typeof v === "string" ? v : v.id);
const hasDiscount = async (id: string, deps: CreditDeps) => (await deps.items(id)).some((i) => i.metadata?.indicacao === id);

/** Fatura nova: lança o desconto, se quem paga tem crédito. */
export async function applyCredit(notice: InvoiceNotice, deps: CreditDeps): Promise<string> {
  const details = notice.parent?.subscription_details;
  const orgId = details?.metadata?.org_id ?? "";
  // Só a renovação: a primeira fatura e a da troca de plano fecham na hora, sem passar por rascunho.
  if (typeof notice.id !== "string" || notice.billing_reason !== "subscription_cycle" || !details?.subscription || !UUID.test(orgId)) return "ignorado";
  const id = notice.id;
  if (!(await deps.creditOpen(id, orgId, notice.livemode === true))) return "sem-credito";

  const invoice = await deps.invoice(id);
  if (await hasDiscount(id, deps)) return "ja-lancado";
  if (invoice.status !== "draft") {
    // Fechou antes de o desconto entrar: o crédito fica para a próxima.
    await deps.settle(id, false);
    return "fechada";
  }
  if (invoice.currency !== "brl") return "outra-moeda";
  const subscriptionId = idOf(details.subscription);
  const base = (await deps.lines(id)).reduce((s, l) => s + (l.parent?.subscription_item_details?.proration === false ? l.amount : 0), 0);
  // O saldo que o cliente já tem (de quem desceu de plano) é usado antes do crédito.
  const cap = Math.min(invoice.total, invoice.total + invoice.starting_balance);
  // Sem período novo (a última cobrança de quem cancelou) ou sem nada a pagar, o crédito não se gasta.
  if (base <= 0 || cap <= 0) return "nada-a-descontar";
  const cents = await deps.reserve({
    p_invoice_id: id,
    p_subscription_id: subscriptionId,
    p_org_id: orgId,
    p_livemode: invoice.livemode,
    p_base_cents: base,
    p_months: (await deps.yearly(subscriptionId)) ? 12 : 1,
    p_cap_cents: cap,
  });
  if (cents <= 0) return "sem-credito";
  await deps.addItem(
    { customer: idOf(invoice.customer), invoice: id, currency: invoice.currency, amount: -cents, description: DISCOUNT_LABEL, "metadata[indicacao]": id },
    `indicacao_${id}`,
  );
  return "lancado";
}

/** Fatura paga: o crédito foi usado se o desconto está nela. null = não havia crédito. */
export async function settleCredit(invoiceId: string, deps: CreditDeps): Promise<string | null> {
  if (!(await deps.invoiceOpen(invoiceId))) return null;
  return deps.settle(invoiceId, await hasDiscount(invoiceId, deps));
}

/** A cobrança devolvida ou a contestação, como vêm no aviso. */
export type RefundNotice = { refunded?: unknown; payment_intent?: string | { id: string } | null };

/** Devolução inteira ou contestação. A parcial não conta: pode ser um acerto de equipe. */
export async function cancelRefunded(type: string, notice: RefundNotice, deps: CreditDeps): Promise<string> {
  if ((type === "charge.refunded" && notice.refunded !== true) || !notice.payment_intent) return "ignorado";
  let out = "sem-credito";
  for (const id of await deps.invoicesOf(idOf(notice.payment_intent))) if ((await deps.refund(id)) === "cancelado") out = "cancelado";
  return out;
}
