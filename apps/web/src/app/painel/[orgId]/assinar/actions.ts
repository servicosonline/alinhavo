"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { parseBillingDetails } from "@/lib/billing/details";
import { openCheckout } from "@/lib/billing/open-checkout";
import { isBilling, isPaidPlan, quoteFor } from "@/lib/billing/quote";
import { billingOpen } from "@/lib/billing/server";
import { stripeApi } from "@/lib/billing/stripe";
import { dbErrorMessage } from "@/lib/db-error";
import { isUuid } from "@/lib/ids";
import { getOrigin } from "@/lib/origin";
import { createClient } from "@/lib/supabase/server";

const TEXTS = { noPermission: "Só o dono da organização assina o plano.", fallback: "Não conseguimos abrir o pagamento agora. Tente de novo em instantes." };

/**
 * Salva os dados da nota e leva à página de pagamento do Stripe. Do navegador vêm o plano, o ciclo e os dados
 * da nota; o valor sai de lib/plans.ts e da equipe lida aqui. `total` é só o que a pessoa viu na tela: se a
 * equipe mudou, ela confere de novo antes de pagar.
 */
export async function subscribe(orgId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!isUuid(orgId)) return { error: TEXTS.noPermission };
  const user = await requireUser(`/painel/${orgId}/assinar`);
  const planId = formData.get("plano");
  const billing = formData.get("ciclo");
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

  const quoted = quoteFor(planId, billing, team.map((m) => m.role));
  if (!quoted.ok) return { error: quoted.error };
  if (formData.get("total") !== String(quoted.quote.totalCents)) {
    return { error: "A equipe ou o preço mudou desde que você abriu esta página. Atualize a página e confira o total antes de pagar." };
  }

  let url: string;
  try {
    const opened = await openCheckout(
      { orgId, quote: quoted.quote, email: user.email, origin: await getOrigin(), now: Date.now() },
      {
        async begin() {
          const { data, error } = await supabase.rpc("begin_checkout", { p_org_id: orgId, p_livemode: stripe.live });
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
