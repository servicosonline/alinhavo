import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { planName } from "@/lib/account";
import { requireUser } from "@/lib/auth";
import { isBilling, isPaidPlan } from "@/lib/billing/quote";
import { pixMark } from "@/lib/billing/pix";
import { billingOpen, pixEnabled } from "@/lib/billing/server";
import { formatDay, todayInBrazil } from "@/lib/collection";
import { isUuid } from "@/lib/ids";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { PortalButton } from "./manage-subscription";
import { FounderNote } from "./founder-note";
import { Manage } from "./manage-view";
import { PaymentWatch } from "./payment-watch";
import { PixPlan } from "./pix-view";
import { SubscribeForm } from "./subscribe-form";

export const metadata: Metadata = { title: "Assinar" };

type Props = PageProps<"/painel/[orgId]/assinar">;

export default function AssinarPage({ params, searchParams }: Props) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Carregando os planos…" />}>
      <Assinar params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });

async function Assinar({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { orgId } = await params;
  if (!isUuid(orgId)) notFound();
  const query = await searchParams;
  const user = await requireUser(`/painel/${orgId}/assinar`);
  const supabase = await createClient();
  const [orgRes, teamRes, subRes, planRes, detailsRes, open] = await Promise.all([
    supabase.from("orgs").select("id, name").eq("id", orgId).maybeSingle(),
    supabase.rpc("org_team", { p_org_id: orgId }),
    supabase.from("org_subscriptions").select("plan_id, status, billing, current_period_end, cancel_at_period_end").eq("org_id", orgId).maybeSingle(),
    supabase.rpc("org_plan_status", { p_org_id: orgId }),
    supabase
      .from("org_billing_details")
      .select("country, legal_name, document, postal_code, street, number, complement, district, city, state")
      .eq("org_id", orgId)
      .maybeSingle(),
    billingOpen(supabase),
  ]);
  if (!orgRes.data) notFound();
  const sub = subRes.data;
  const team = teamRes.data ?? [];
  const isOwner = team.some((m) => m.user_id === user.id && m.role === "owner");

  const plan = planRes.data?.[0];
  // Os ids e o estado no Stripe, só para o dono e no modo da chave de agora.
  const mine = { p_org_id: orgId, p_livemode: open?.live ?? false };
  const [accountRes, founderRes, pixRes] =
    isOwner && open ? await Promise.all([supabase.rpc("billing_account", mine), supabase.rpc("billing_founder", mine), supabase.rpc("billing_pix", mine)]) : [];
  // Sem esta leitura, um ano já pago pareceria não pago e a pessoa pagaria de novo.
  if (pixRes?.error) throw new Error("Assinar: a leitura do que está pago no Pix falhou.");
  const account = accountRes?.data?.[0];
  const founder = founderRes?.data?.[0];
  const founderNote = founder && <FounderNote number={founder.founder_number} until={founder.founder_until} active={founder.founder_price} />;

  const pix = pixRes?.data ?? [];
  // A volta do Pix traz como estava antes: enquanto não muda, o aviso do Stripe ainda não chegou.
  const pixReturn = query.pago === "1" && typeof query.de === "string" ? (query.de === pixMark(pix) ? "espera" : "pago") : null;

  let body: React.ReactNode;
  if (sub && account?.alive && sub.status !== "cortesia") {
    body = (
      <Manage
        orgId={orgId}
        subscriptionId={account.subscription_id}
        planId={sub.plan_id}
        billing={sub.billing}
        periodEnd={sub.current_period_end}
        ending={sub.cancel_at_period_end}
        overdue={account.provider_status === "past_due" || account.provider_status === "unpaid"}
        dueAt={plan?.payment_due_at ?? null}
        onFree={plan?.status !== "ativa"}
        roles={team.map((m) => m.role)}
        founderNote={founder?.founder_number != null && founderNote}
        changedTo={typeof query.mudou === "string" ? query.mudou : null}
      />
    );
  } else if (open && pix.length > 0 && sub?.status !== "cortesia") {
    body = (
      <PixPlan
        orgId={orgId}
        segments={pix}
        today={todayInBrazil()}
        roles={team.map((m) => m.role)}
        founder={founder?.founder_price ?? false}
        founderNote={founder?.founder_number != null && founderNote}
        details={detailsRes.data}
        open={pixEnabled()}
        back={pixReturn}
      />
    );
  } else if (plan?.paid_until && plan.status === "ativa") {
    // Quem não é o dono, ou o pagamento está fechado agora.
    body = (
      <section className={`${ui.card} max-w-xl space-y-2`} data-assinatura="pix">
        <h2 className={ui.h2}>Plano {planName(plan.plan_id)} ativo</h2>
        <p>Ano pago no Pix, até {formatDay(plan.paid_until)}. Não renova sozinho.</p>
        {!isOwner && <p className={ui.muted}>Só o dono da organização renova o plano ou compra assentos.</p>}
      </section>
    );
  } else if (sub?.status === "ativa") {
    body = (
      <section className={`${ui.card} max-w-xl space-y-2`} data-assinatura="ativa">
        <h2 className={ui.h2}>Plano {planName(sub.plan_id)} ativo</h2>
        {sub.current_period_end && (
          <p>
            Cobrança {sub.billing === "anual" ? "anual" : "mensal"}. {sub.cancel_at_period_end ? "Termina" : "Renova"} em {dia.format(new Date(sub.current_period_end))}.
          </p>
        )}
        <p className={ui.muted}>
          {isOwner ? (
            <>
              Para mudar algo na assinatura, <Link href="/painel/suporte" className={ui.link}>fale com o suporte</Link>.
            </>
          ) : (
            "Só o dono da organização troca o cartão, muda o plano ou cancela."
          )}
        </p>
      </section>
    );
  } else if (sub?.status === "cortesia") {
    body = (
      <div className="max-w-xl space-y-4">
        <p className={ui.success}>Esta organização tem o plano {planName(sub.plan_id)} de cortesia: não há o que pagar.</p>
        {account?.alive && (
          <>
            <p>A assinatura de antes continua aberta no Stripe. Cancele para não ser cobrado.</p>
            <PortalButton orgId={orgId} overdue={false} />
          </>
        )}
      </div>
    );
  } else if (!isOwner) {
    body = <p className={ui.success}>Só o dono da organização assina o plano.</p>;
  } else if (!open) {
    body = <p className={ui.success}>A assinatura chega em breve. O que você já fez continua guardado.</p>;
  } else if (query.pago === "1") {
    body = <PaymentWatch kind={pixReturn ? "pix" : "pagamento"} />;
  } else {
    body = (
      <>
        {!open.live && (
          <p className={ui.error} role="note">
            Modo de teste do Stripe: só a equipe da plataforma vê esta página, e nenhum dinheiro é cobrado.
          </p>
        )}
        {founderNote}
        {plan?.paid_until && (
          <p className={`${ui.error} max-w-xl`} role="note" data-pix-vencido>
            O ano pago no Pix venceu em {formatDay(plan.paid_until)}, e a organização está no plano Grátis. Nada foi apagado: pagando de novo, o plano volta.
          </p>
        )}
        <SubscribeForm
          orgId={orgId}
          founder={founder?.founder_price ?? false}
          roles={team.map((m) => m.role)}
          details={detailsRes.data}
          initialPlan={isPaidPlan(query.plano) ? query.plano : plan?.paid_until && isPaidPlan(plan.plan_id) ? plan.plan_id : "confeccao"}
          pixOpen={pixEnabled()}
          initialBilling={isBilling(query.ciclo) ? query.ciclo : query.ciclo === "pix" || plan?.paid_until ? "pix" : "mensal"}
        />
      </>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader trail={[{ label: orgRes.data.name, href: `/painel/${orgId}` }, { label: account?.alive || pix.length > 0 ? "Assinatura" : "Assinar" }]} title={account?.alive || pix.length > 0 ? "Assinatura" : "Assinar a Sartelia"} />
      {body}
    </div>
  );
}
