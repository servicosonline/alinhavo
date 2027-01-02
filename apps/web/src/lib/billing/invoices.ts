/**
 * Notas fiscais a emitir (Fase 16.6): como a tela do superadmin mostra a cobrança paga e o que ela lê do
 * formulário. Puro, com testes. A nota é emitida à mão no Emissor Nacional; aqui só fica o controle.
 */
import { formatDocument } from "../document";
import { formatMoney } from "../money";

export const INVOICE_FILTERS = ["abertas", "resolvidas", "teste"] as const;
export type InvoiceFilter = (typeof INVOICE_FILTERS)[number];
export const isInvoiceFilter = (v: unknown): v is InvoiceFilter => INVOICE_FILTERS.includes(v as InvoiceFilter);

/** A série do Emissor Nacional que a empresa usa hoje: vem preenchida, a pessoa troca se mudar. */
export const DEFAULT_SERIES = "70000";

/** Cópia dos dados da nota guardada na cobrança. */
export type InvoiceCustomer = {
  country: string;
  legal_name: string;
  document_type: "cpf" | "cnpj";
  document: string;
  postal_code: string;
  street: string;
  number: string;
  complement: string | null;
  district: string;
  city: string;
  state: string;
};

const REASON: Record<string, string> = {
  subscription_create: "Primeira cobrança da assinatura",
  subscription_cycle: "Renovação da assinatura",
  subscription_update: "Mudança no plano ou na equipe",
  pix_anual: "Plano anual pago no Pix (12 meses)",
  pix_assentos: "Assentos a mais no ano pago no Pix",
  manual: "Cobrança feita à mão no Stripe",
};
/** A cobrança no painel do Stripe: o Pix é um pagamento avulso, sem fatura. */
export const stripeUrl = (id: string, livemode: boolean) => `https://dashboard.stripe.com/${livemode ? "" : "test/"}${id.startsWith("pi_") ? "payments" : "invoices"}/${encodeURIComponent(id)}`;
export const reasonLabel = (reason: string | null) => (reason && REASON[reason]) || "Cobrança do Stripe";

/** 11900, brl → "R$ 119,00"; outra moeda sai com a sigla, para ninguém copiar como reais. */
export function amountText(cents: number, currency: string): string {
  if (currency === "brl") return formatMoney(cents);
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: currency.toUpperCase(), currencyDisplay: "code" }).format(cents / 100);
}

export function addressText(c: InvoiceCustomer): string {
  const cep = c.postal_code.replace(/^(\d{5})(\d{3})$/, "$1-$2");
  return `${c.street}, ${c.number}${c.complement ? `, ${c.complement}` : ""}, ${c.district}, ${c.city}/${c.state}, CEP ${cep}`;
}

/** O bloco para colar no emissor ou mandar ao contador. */
export function customerText(c: InvoiceCustomer): string {
  return `${c.legal_name}\n${c.document_type.toUpperCase()}: ${formatDocument(c.document)}\n${addressText(c)}`;
}

/** Soma por moeda: "R$ 238,00" ou "R$ 119,00 + EUR 30,00". */
export function totalText(rows: readonly { amount_cents: number; currency: string }[]): string {
  const sums = new Map<string, number>();
  for (const r of rows) sums.set(r.currency, (sums.get(r.currency) ?? 0) + r.amount_cents);
  return [...sums].map(([currency, cents]) => amountText(cents, currency)).join(" + ") || formatMoney(0);
}

export type ResolveInput = { series: string | null; number: string | null; issuedOn: string | null; skipReason: string | null };

/** O formulário tem dois botões: anotar a nota ("nota") ou dizer por que não tem ("sem-nota"). */
export function readResolveForm(form: FormData, today: string): { ok: true; value: ResolveInput } | { ok: false; error: string } {
  const text = (k: string) => String(form.get(k) ?? "").trim();
  if (form.get("tipo") === "sem-nota") {
    const skipReason = text("motivo");
    if (skipReason.length < 3 || skipReason.length > 300) return { ok: false, error: "Escreva o motivo em 3 a 300 letras." };
    return { ok: true, value: { series: null, number: null, issuedOn: null, skipReason } };
  }
  // O emissor mostra o número com zeros à esquerda; guardado sem eles, para achar o repetido.
  const number = text("numero").replace(/^0+(?=\d)/, "");
  const series = text("serie");
  const issuedOn = text("dia");
  if (!/^[1-9]\d{0,14}$/.test(number)) return { ok: false, error: "Digite o número da nota, só com algarismos." };
  if (!/^\d{1,5}$/.test(series)) return { ok: false, error: "Digite a série da nota, até 5 algarismos." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(issuedOn)) return { ok: false, error: "Escolha o dia em que a nota foi emitida." };
  if (issuedOn > today) return { ok: false, error: "O dia da nota não pode ser depois de hoje." };
  return { ok: true, value: { series, number, issuedOn, skipReason: null } };
}
