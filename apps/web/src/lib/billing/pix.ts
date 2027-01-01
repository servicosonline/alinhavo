/**
 * O ano pago no Pix (Fase 16.4): o valor da diferença quando a equipe cresce e o que a tela diz do vencimento.
 * Puro. O ano em si custa o mesmo do anual no cartão (`quoteFor`); aqui ficam os assentos a mais. O que está pago
 * vem do banco (billing_pix), em trechos seguidos: o primeiro cobre hoje, os outros são renovações já pagas.
 */
import { formatDay } from "../collection";
import { teamSeats, type TeamRole } from "../invite-price";
import { ANNUAL_MONTHS, SEAT_LIMIT, founderPlan, hasPrice, planById } from "../plans";
import { PLAN_PRODUCT, STYLIST_PRODUCT, isPaidPlan, type PaidPlanId, type Quote, type QuoteItem } from "./quote";

/** Quantos dias antes do vencimento a renovação abre (`private.pix_renew_days` no banco). */
export const RENEW_DAYS = 60;

/** Quanto a página do Pix fica aberta; o código gerado nela também vale este tempo (o mínimo do Stripe é 30). */
export const PIX_MINUTES = 31;

export type PixSegment = { starts_on: string; ends_on: string; plan_id: string; seats: number; stylist_seats: number };
export type Seats = { full: number; stylists: number };

const DAY_MS = 86_400_000;
/** Dias entre duas datas AAAA-MM-DD. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** O último dia pago, contando as renovações. */
export const paidUntil = (segments: readonly PixSegment[]): string | null => segments.at(-1)?.ends_on ?? null;

export const canRenew = (segments: readonly PixSegment[], today: string) => segments.length > 0 && daysBetween(today, paidUntil(segments)!) <= RENEW_DAYS;

/** Como está o que foi pago, numa palavra: a volta do pagamento espera até isto mudar. */
export const pixMark = (segments: readonly PixSegment[]) => segments.map((s) => `${s.ends_on}.${s.seats}.${s.stylist_seats}`).join("_") || "nada";

/**
 * Os assentos que faltam para esta equipe caber em tudo o que está pago, e desde quando faltam. A Estilista pode
 * usar um assento cheio vago (a mesma regra de `private.tg_member_fits_pix`).
 */
export function seatGap(segments: readonly PixSegment[], roles: readonly TeamRole[]): Seats & { from: string | null } {
  let full = 0;
  let stylists = 0;
  let from: string | null = null;
  for (const s of segments) {
    if (!isPaidPlan(s.plan_id)) continue;
    const need = teamSeats(planById(s.plan_id), roles);
    const missingFull = Math.max(0, need.full - s.seats);
    const spare = Math.max(0, s.seats - need.full);
    const missingStylists = Math.max(0, need.stylists - s.stylist_seats - spare);
    if (missingFull + missingStylists > 0) from ??= s.starts_on;
    full = Math.max(full, missingFull);
    stylists = Math.max(stylists, missingStylists);
  }
  return { full, stylists, from };
}

export type SeatQuote = { quote: Quote; from: string; until: string; days: number };

/** A diferença: o preço do ano por assento, proporcional aos dias até o vencimento (os dois dias contam). */
export function seatQuote(
  segments: readonly PixSegment[],
  extra: Seats,
  { gap, founder, today }: { gap: Seats & { from: string | null }; founder: boolean; today: string },
): { ok: true; value: SeatQuote } | { ok: false; error: string } {
  const now = segments[0];
  const until = paidUntil(segments);
  if (!now || !until || !isPaidPlan(now.plan_id)) return { ok: false, error: "Esta organização não tem um ano pago no Pix. Atualize a página." };
  const planId: PaidPlanId = now.plan_id;
  const plan = founder ? founderPlan(planById(planId)) : planById(planId);
  const stylistCents = plan.precoEstilistaCents;
  if (!hasPrice(plan) || ![extra.full, extra.stylists].every((n) => Number.isInteger(n) && n >= 0) || (extra.stylists > 0 && stylistCents === undefined)) {
    return { ok: false, error: "Confira a quantidade de assentos." };
  }
  if (extra.full + extra.stylists === 0) return { ok: false, error: "Escolha quantos assentos quer acrescentar." };
  if (segments.some((s) => s.seats + extra.full > SEAT_LIMIT || s.stylist_seats + extra.stylists > SEAT_LIMIT)) {
    return { ok: false, error: `Para equipes com mais de ${SEAT_LIMIT} pessoas, fale com a gente pelo suporte.` };
  }
  // Só falta no ano já renovado? Então a diferença começa nele. Quem pede além do que falta paga desde hoje.
  const from = gap.from && extra.full <= gap.full && extra.stylists <= gap.stylists ? gap.from : today;
  const days = daysBetween(from, until) + 1;
  const part = (monthCents: number) => Math.max(1, Math.round((monthCents * ANNUAL_MONTHS * days) / 365));
  const items: QuoteItem[] = [];
  if (extra.full > 0) {
    items.push({ product: PLAN_PRODUCT[planId].id, label: stylistCents === undefined ? "Usuário" : "Assento cheio", quantity: extra.full, unitCents: part(plan.precoPorUsuarioCents) });
  }
  if (extra.stylists > 0) items.push({ product: STYLIST_PRODUCT.id, label: "Assento Estilista", quantity: extra.stylists, unitCents: part(stylistCents!) });
  const totalCents = items.reduce((s, i) => s + i.quantity * i.unitCents, 0);
  return { ok: true, value: { quote: { planId, billing: "anual", items, totalCents }, from, until, days } };
}

/** O que vai nos dados da página de pagamento, e a função stripe-webhook lê de volta (toPixPayment). */
export type PixPurchase = { kind: "anual"; seats: Seats } | { kind: "assentos"; seats: Seats; from: string; until: string };

export function pixMetadata(orgId: string, planId: PaidPlanId, p: PixPurchase): Record<string, string> {
  return {
    org_id: orgId,
    compra: p.kind,
    plano: planId,
    cheios: String(p.seats.full),
    estilistas: String(p.seats.stylists),
    ...(p.kind === "assentos" ? { de: p.from, ate: p.until } : {}),
  };
}

/** Os assentos de uma conta, pelos itens dela. */
export function seatsOf(quote: Quote): Seats {
  const of = (stylist: boolean) => quote.items.filter((i) => (i.product === STYLIST_PRODUCT.id) === stylist).reduce((n, i) => n + i.quantity, 0);
  return { full: of(false), stylists: of(true) };
}

/** A frase perto do botão de pagar, na página do Stripe. */
export const pixMessage = (p: PixPurchase) =>
  p.kind === "anual" ? "Vale por 12 meses. Não renova sozinho: avisamos antes de vencer." : `Vale até ${formatDay(p.until)}, o vencimento do ano já pago.`;
