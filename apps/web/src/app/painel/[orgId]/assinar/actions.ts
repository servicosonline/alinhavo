"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { parseBillingDetails } from "@/lib/billing/details";
import { confirmChange, previewChange, type ChangePreview } from "@/lib/billing/manage";
import { openCheckout } from "@/lib/billing/open-checkout";
import { pixMark, seatGap, seatQuote, seatsOf, type PixPurchase, type PixSegment } from "@/lib/billing/pix";
import { isBilling, isPaidPlan, quoteFor, type Quote } from "@/lib/billing/quote";
import { billingOpen, pixEnabled } from "@/lib/billing/server";
import { stripeApi } from "@/lib/billing/stripe";
import { todayInBrazil } from "@/lib/collection";
import { dbErrorMessage } from "@/lib/db-error";
import { isUuid } from "@/lib/ids";
import { getOrigin } from "@/lib/origin";
import { createClient } from "@/lib/supabase/server";

const TEXTS = { noPermission: "Só o dono da organização assina o plano.", fallback: "Não conseguimos abrir o pagamento agora. Tente de novo em instantes." };

const CHANGED = "A equipe ou o preço mudou desde que você abriu esta página. Atualize a página e confira o total antes de pagar.";
const PIX_CLOSED = "O pagamento no Pix ainda não está aberto.";

type Client = Awaited<ReturnType<typeof createClient>>;
type Payment = { orgId: string; email: string; stripe: { key: string; live: boolean }; quote: Quote; pix?: { purchase: PixPurchase; paid: PixSegment[] } };

/** O que já está pago no Pix; null = a leitura falhou (nunca vira "nada pago"). */
async function readPix(supabase: Client, orgId: string, live: boolean): Promise<PixSegment[] | null> {
  const { data, error } = await supabase.rpc("billing_pix", { p_org_id: orgId, p_livemode: live });
  if (error) console.error("[assinar] o que está pago no Pix não foi lido:", error.code);
  return error ? null : data;
}

/** Leva à página de pagamento do Stripe (cartão ou Pix); só volta se não deu, com a mensagem. */
async function goToCheckout(supabase: Client, { orgId, email, stripe, quote, pix }: Payment): Promise<FormState> {
  let url: string;
  try {
    const opened = await openCheckout(
      { orgId, quote, email, origin: await getOrigin(), now: Date.now(), ...(pix && { pix: { ...pix.purchase, back: pixMark(pix.paid) } }) },
      {
        async begin() {
          const method = pix && (pix.purchase.kind === "anual" ? ("pix" as const) : ("pix-assentos" as const));
          const { data, error } = await supabase.rpc("begin_checkout", { p_org_id: orgId, p_livemode: stripe.live, ...(method && { p_method: method }) });
          if (error) return { ok: false, error: dbErrorMessage(error, TEXTS) };
          return { ok: true, customerId: data[0]?.customer_id ?? null, sessionId: data[0]?.session_id ?? null };
        },
        async swap(sessionId) {
          const { data, error } = await supabase.rpc("swap_checkout", { p_org_id: orgId, p_session_id: sessionId });
          if (error) throw new Error(`banco ${error.code}`);
          return data;
        },
      },
      stripeApi(stripe.key),
    );
    if (!opened.ok) return { error: opened.error };
    url = opened.url;
  } catch (e) {
    console.error("[assinar] pagamento não aberto:", e instanceof Error ? e.message : "erro");
    return { error: TEXTS.fallback };
  }
  redirect(url);
}

/**
 * Salva os dados da nota e leva à página de pagamento do Stripe. Do navegador vêm o plano, o ciclo e os dados
 * da nota; o valor sai de lib/plans.ts e da equipe lida aqui. `total` é só o que a pessoa viu na tela: se a
 * equipe mudou, ela confere de novo antes de pagar.
 */
export async function subscribe(orgId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!isUuid(orgId)) return { error: TEXTS.noPermission };
  const user = await requireUser(`/painel/${orgId}/assinar`);
  const planId = formData.get("plano");
  const pix = formData.get("ciclo") === "pix";
  const billing = pix ? "anual" : formData.get("ciclo");
  if (pix && !pixEnabled()) return { error: PIX_CLOSED };
  if (!isPaidPlan(planId) || !isBilling(billing)) return { error: "Escolha o plano e a forma de cobrança." };
  const details = parseBillingDetails((name) => formData.get(name));
  if (!details.ok) return { error: details.error };

  const supabase = await createClient();
  const stripe = await billingOpen(supabase);
  if (!stripe) return { error: "O pagamento ainda não está aberto." };
  const { data: team, error: teamError } = await supabase.rpc("org_team", { p_org_id: orgId });
  if (teamError || !team?.some((m) => m.user_id === user.id && m.role === "owner")) return { error: TEXTS.noPermission };

  const { country, legal_name, document, postal_code, street, number, complement, district, city, state } = details.value;
  const { error: saveError } = await supabase.rpc("save_billing_details", {
    p_org_id: orgId,
    p_country: country,
    p_legal_name: legal_name,
    p_document: document,
    p_postal_code: postal_code,
    p_street: street,
    p_number: number,
    p_complement: complement,
    p_district: district,
    p_city: city,
    p_state: state,
  });
  if (saveError) {
    console.error("[assinar] dados da nota não salvos:", saveError.code);
    return { error: dbErrorMessage(saveError, { ...TEXTS, fallback: "Não conseguimos salvar os dados da nota. Tente de novo em instantes." }) };
  }

  const { data: founder, error: founderError } = await supabase.rpc("billing_founder", { p_org_id: orgId, p_livemode: stripe.live });
  if (founderError || !founder[0]) return { error: TEXTS.fallback };
  const quoted = quoteFor(planId, billing, team.map((m) => m.role), founder[0].founder_price);
  if (!quoted.ok) return { error: quoted.error };
  if (formData.get("total") !== String(quoted.quote.totalCents)) {
    return { error: CHANGED };
  }

  const payment: Payment = { orgId, email: user.email, stripe, quote: quoted.quote };
  if (!pix) return goToCheckout(supabase, payment);
  const paid = await readPix(supabase, orgId, stripe.live);
  if (!paid) return { error: TEXTS.fallback };
  // A renovação é no mesmo plano: trocar de plano com um ano pago passa pelo suporte.
  if (paid[0] && paid[0].plan_id !== planId) return { error: "A renovação no Pix é no mesmo plano. Para trocar de plano, fale com o suporte." };
  return goToCheckout(supabase, { ...payment, pix: { purchase: { kind: "anual", seats: seatsOf(quoted.quote) }, paid } });
}

/** Mais gente no meio do ano pago no Pix: a diferença até o vencimento. Do navegador vem só quantos assentos. */
export async function buySeats(orgId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!isUuid(orgId)) return { error: TEXTS.noPermission };
  const user = await requireUser(`/painel/${orgId}/assinar`);
  const supabase = await createClient();
  const stripe = await billingOpen(supabase);
  if (!stripe || !pixEnabled()) return { error: PIX_CLOSED };
  const [team, invites, founder, paid] = await Promise.all([
    supabase.rpc("org_team", { p_org_id: orgId }),
    supabase.from("invites").select("role").eq("org_id", orgId).is("accepted_at", null).gt("expires_at", new Date().toISOString()),
    supabase.rpc("billing_founder", { p_org_id: orgId, p_livemode: stripe.live }),
    readPix(supabase, orgId, stripe.live),
  ]);
  if (team.error || !team.data.some((m) => m.user_id === user.id && m.role === "owner")) return { error: TEXTS.noPermission };
  if (invites.error || founder.error || !founder.data[0] || !paid) return { error: TEXTS.fallback };
  const count = (name: string) => {
    const text = String(formData.get(name) ?? "0").trim() || "0";
    return /^\d{1,3}$/.test(text) ? Number(text) : NaN;
  };
  const extra = { full: count("cheios"), stylists: count("estilistas") };
  const gap = seatGap(paid, [...team.data.map((m) => m.role), ...invites.data.map((i) => i.role)]);
  const quoted = seatQuote(paid, extra, { gap, founder: founder.data[0].founder_price, today: todayInBrazil() });
  if (!quoted.ok) return { error: quoted.error };
  const { quote, from, until } = quoted.value;
  if (formData.get("total") !== String(quote.totalCents)) return { error: CHANGED };
  return goToCheckout(supabase, { orgId, email: user.email, stripe, quote, pix: { purchase: { kind: "assentos", seats: extra, from, until }, paid } });
}

const MANAGE_TEXTS = { noPermission: "Só o dono da organização cuida da assinatura.", fallback: "Não conseguimos falar com o Stripe agora. Tente de novo em instantes." };

/** Quem pede é o dono, com o pagamento aberto, e a organização já assinou neste modo (teste ou real)? */
async function ready(orgId: string) {
  if (!isUuid(orgId)) return { error: MANAGE_TEXTS.noPermission };
  await requireUser(`/painel/${orgId}/assinar`);
  const supabase = await createClient();
  const stripe = await billingOpen(supabase);
  if (!stripe) return { error: "O pagamento ainda não está aberto." };
  // A função do banco só responde ao dono.
  const { data, error } = await supabase.rpc("billing_account", { p_org_id: orgId, p_livemode: stripe.live });
  if (error) return { error: dbErrorMessage(error, MANAGE_TEXTS) };
  if (!data[0]) return { error: "Esta organização ainda não tem assinatura." };
  return { supabase, account: data[0], api: stripeApi(stripe.key), live: stripe.live };
}

/** Leva ao portal do Stripe: trocar o cartão, pagar o que está em aberto, baixar recibos e cancelar. */
export async function openPortal(orgId: string): Promise<FormState> {
  const r = await ready(orgId);
  if ("error" in r) return { error: r.error };
  let url: string;
  try {
    ({ url } = await r.api.openPortal(r.account.customer_id, `${await getOrigin()}/painel/${orgId}/assinar`));
  } catch (e) {
    console.error("[assinatura] portal não aberto:", e instanceof Error ? e.message : "erro");
    return { error: MANAGE_TEXTS.fallback };
  }
  redirect(url);
}

export type ChangeState = { error?: string; preview?: ChangePreview } | undefined;

/**
 * Troca de plano em dois passos: primeiro mostra o valor (nada muda), depois confirma. Do navegador vêm só o
 * plano e o que a pessoa viu; os preços saem de lib/plans.ts e da equipe lida aqui.
 */
export async function changePlan(orgId: string, _prev: ChangeState, formData: FormData): Promise<ChangeState> {
  const planId = formData.get("plano");
  if (!isPaidPlan(planId)) return { error: "Escolha o plano." };
  const r = await ready(orgId);
  if ("error" in r) return { error: r.error };
  if (!r.account.alive) return { error: "A assinatura já terminou. Atualize a página." };
  const { data: team, error: teamError } = await r.supabase.rpc("org_team", { p_org_id: orgId });
  if (teamError || !team?.length) return { error: MANAGE_TEXTS.fallback };
  const { data: founder, error: founderError } = await r.supabase.rpc("billing_founder", { p_org_id: orgId, p_livemode: r.live });
  if (founderError || !founder[0]) return { error: MANAGE_TEXTS.fallback };
  const input = { orgId, subscriptionId: r.account.subscription_id, planId, roles: team.map((m) => m.role), founder: founder[0].founder_price, now: Date.now() };
  try {
    if (formData.get("passo") !== "confirmar") {
      const p = await previewChange(input, r.api);
      return p.ok ? { preview: p.preview } : { error: p.error };
    }
    const done = await confirmChange(input, { totalCents: Number(formData.get("total")), prorationDate: Number(formData.get("desde")) }, r.api);
    if (!done.ok) return { error: done.error };
  } catch (e) {
    console.error("[assinatura] plano não trocado:", e instanceof Error ? e.message : "erro");
    return { error: MANAGE_TEXTS.fallback };
  }
  // O plano entra pelo aviso do Stripe: a página espera por ele.
  redirect(`/painel/${orgId}/assinar?mudou=${planId}`);
}
