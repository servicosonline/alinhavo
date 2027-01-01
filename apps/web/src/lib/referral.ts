/**
 * Indicação de amigos: o link `/i/<código>` guarda o código num cookie por `REFERRAL_DAYS` dias; no primeiro acesso
 * ao painel depois do cadastro, `claim_referral` liga a conta nova a quem indicou. O desconto só nasce no primeiro
 * pagamento (no banco, `referral_mark_paid`). Regras puras e textos da tela.
 */
import type { DiscountKind, ReferralCreditRow, ReferralSettingsRow, ReferralStatus } from "./supabase/database.types";
import { formatMoney, parseMoneyToCents } from "./money";
import { PLANS } from "./plans";

export const REFERRAL_COOKIE = "alv_indicacao";
export const REFERRAL_DAYS = 30;

/** Código como o banco guarda (8 letras e números, maiúsculo); null se não for um. */
export function normalizeReferralCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  return /^[A-Z0-9]{8}$/.test(code) ? code : null;
}

/** Espera até o crédito valer (a mesma de `private.referral_wait`, conferida em teste). */
export const REFERRAL_WAIT_DAYS = 45;

/** "20% de desconto em 3 mensalidades (até R$ 30,00 em cada)", "R$ 30,00 de desconto em 1 mensalidade". */
export function describeDiscount(kind: DiscountKind, value: number, months: number, capCents: number | null): string {
  const cap = kind === "percentual" && capCents !== null ? ` (até ${formatMoney(capCents)} em cada)` : "";
  return `${kind === "percentual" ? `${value}%` : formatMoney(value)} de desconto em ${months === 1 ? "1 mensalidade" : `${months} mensalidades`}${cap}`;
}

const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });

type CreditState = Pick<ReferralCreditRow, "side" | "kind" | "value" | "months" | "months_used" | "months_open" | "status" | "cap_cents" | "waiting" | "release_at">;

/** Em que pé está um desconto: para Minha conta e para a lista do superadmin. */
export function creditLabel(c: CreditState): string {
  if (c.status === "cancelado") return "Cancelado";
  if (c.status === "aplicado") return "Já usado";
  if (c.waiting) return "Em espera";
  return c.months_used > 0 ? `Usado em ${c.months_used} de ${c.months}` : "Pendente";
}

/** Um desconto já ganho, para Minha conta: quanto é, em que pé está e o que falta acontecer. */
export function creditView(c: CreditState & Pick<ReferralCreditRow, "paying">): { title: string; label: string; detail: string | null } {
  const title = describeDiscount(c.kind, c.value, c.months, c.cap_cents);
  const label = creditLabel(c);
  const who = c.side === "indicado" ? "a sua assinatura" : "a assinatura da pessoa indicada";
  const detail =
    c.status === "cancelado"
      ? "Este desconto não vale mais. Se tiver dúvida, fale pelo suporte."
      : c.status === "aplicado"
        ? null
        : c.waiting
          ? `Liberado ${c.release_at ? `em ${dia.format(new Date(c.release_at))}` : "depois da espera"}, se ${who} continuar ativa e em dia.`
          : c.months_open > 0
            ? "Está na cobrança em aberto: conta como usado quando ela for paga."
            : c.paying
              ? "Entra sozinho na próxima renovação da sua assinatura."
              : "Fica guardado até você assinar um plano e entra na renovação.";
  return { title, label, detail };
}

type Rules = Pick<
  ReferralSettingsRow,
  "enabled" | "referrer_kind" | "referrer_value" | "referrer_months" | "referred_kind" | "referred_value" | "referred_months" | "month_cap_cents" | "year_limit"
>;

/** As regras do momento em frases; null com o programa desligado (a tela não oferece o link). */
export function referralRules(s: Rules | null) {
  if (!s || !s.enabled) return null;
  return {
    referrer: s.referrer_value > 0 ? `Você ganha ${describeDiscount(s.referrer_kind, s.referrer_value, s.referrer_months, s.month_cap_cents)} por pessoa que assinar, até ${s.year_limit} por ano.` : null,
    referred: s.referred_value > 0 ? `Quem você indicar ganha ${describeDiscount(s.referred_kind, s.referred_value, s.referred_months, s.month_cap_cents)}.` : null,
  };
}

/** Parte da mensalidade que sobra depois da taxa do cartão e do imposto no pior caso (docs/19: cerca de 21%). Estimativa. */
const NET_SHARE = 0.79;

/**
 * Quanto as regras podem custar no pior caso, em centavos: por indicação (os dois lados) e por ano para cada pessoa que
 * indica. `floorCents` é o que o plano mais barato deixa até o fim da espera (2 mensalidades); passou dele, `risky`.
 */
export function referralCost(referrer: DiscountInput, referred: DiscountInput, capCents: number, yearLimit: number) {
  const worst = (d: DiscountInput) => (d.value <= 0 ? 0 : (d.kind === "fixo" ? Math.min(d.value, capCents) : capCents) * d.months);
  const perReferral = worst(referrer) + worst(referred);
  const cheapest = Math.min(...PLANS.filter((p) => p.publicado && (p.precoPorUsuarioCents ?? 0) > 0).map((p) => p.precoPorUsuarioCents!));
  const floorCents = Math.round(2 * cheapest * NET_SHARE);
  return { perReferral, perReferrerYear: worst(referrer) * yearLimit, floorCents, risky: perReferral > floorCents };
}

/** Lê o teto por mensalidade (reais) e o limite de indicações por ano. */
export function parseLimits(capRaw: unknown, limitRaw: unknown): { capCents: number; yearLimit: number } | { error: string } {
  const capCents = parseMoneyToCents(String(capRaw ?? "").trim());
  if (typeof capCents !== "number" || capCents < 100 || capCents > 100000) return { error: "O teto por mensalidade vai de R$ 1,00 a R$ 1.000,00." };
  const yearLimit = Number(limitRaw);
  if (!Number.isInteger(yearLimit) || yearLimit < 1 || yearLimit > 100) return { error: "O limite vai de 1 a 100 indicações por ano." };
  return { capCents, yearLimit };
}

export const REFERRAL_STATUS_LABEL: Record<ReferralStatus, string> = {
  cadastrado: "Criou a conta",
  pagou: "Assinou",
  recusada: "Não vale",
};

/** Mensagem pronta para o WhatsApp com o link. */
export function whatsappShareUrl(link: string): string {
  const text = `Estou usando a Sartelia para modelar e provar as peças no 3D. Cria a sua conta por aqui: ${link}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export type DiscountInput = { kind: DiscountKind; value: number; months: number };

/**
 * Lê um desconto do formulário do superadmin: percentual (inteiro de 0 a 100) ou valor fixo em reais
 * ("30,00", até R$ 1.000,00, guardado em centavos), por 1 a 12 mensalidades. Inválido: a mensagem para a tela.
 */
export function parseDiscount(kindRaw: unknown, valueRaw: unknown, monthsRaw: unknown): DiscountInput | { error: string } {
  const kind = kindRaw === "fixo" ? "fixo" : kindRaw === "percentual" ? "percentual" : null;
  if (!kind) return { error: "Escolha percentual ou valor fixo." };
  const months = Number(monthsRaw);
  if (!Number.isInteger(months) || months < 1 || months > 12) return { error: "O desconto vale de 1 a 12 mensalidades." };
  const text = String(valueRaw ?? "").trim();
  if (kind === "percentual") {
    const value = Number(text.replace("%", "").replace(",", "."));
    if (!Number.isInteger(value) || value < 0 || value > 100) return { error: "Percentual inteiro de 0 a 100." };
    return { kind, value, months };
  }
  const cents = parseMoneyToCents(text === "" ? "0" : text);
  if (cents === null || cents === undefined || cents < 0 || cents > 100000) return { error: "Valor fixo de R$ 0,00 a R$ 1.000,00." };
  return { kind, value: cents, months };
}
