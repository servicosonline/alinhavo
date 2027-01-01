import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OrgCover } from "@/components/org-cover";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { SubmitButton } from "@/components/submit-button";
import { ROLE_LABEL, ui } from "@/components/ui";
import { STATUS_LABEL, planName, type SubscriptionStatus } from "@/lib/account";
import { ANNUAL_MONTHS, effectivePlan, planAllows, type PlanId } from "@/lib/plans";
import { PlanLock } from "@/components/plan-lock";
import { rolePriceCents, type TeamRole } from "@/lib/invite-price";
import { accessExceptions, accessKeysFor, accessSummary, readAccess } from "@/lib/member-access";
import { formatMoney } from "@/lib/money";
import { requireUser } from "@/lib/auth";
import { billingOpen } from "@/lib/billing/server";
import { connectorReady } from "@/lib/connector/config";
import { isUuid } from "@/lib/ids";
import { getOrigin } from "@/lib/origin";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { cancelInvite } from "../actions";
import { CopyLink } from "../copy-link";
import { InviteForm } from "../invite-form";
import { removeMember } from "./actions";
import { AiConnectorCard } from "./ai-connector-card";
import { MemberAccessForm } from "./member-access-form";
import { MinuteCostForm, OrgCoverCropper, RenameOrgForm } from "./settings-forms";
import { SettingsTabs, type SettingsTab } from "./settings-tabs";

export const metadata: Metadata = { title: "Configurações" };

type Props = PageProps<"/painel/[orgId]/configuracoes">;

export default function ConfiguracoesPage({ params, searchParams }: Props) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Carregando as configurações…" />}>
      <Configuracoes params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const dataCurta = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "short" });
const ROLES = ["owner", "admin", "modelista", "estilista", "leitura"] as const;

async function Configuracoes({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { orgId } = await params;
  if (!isUuid(orgId)) notFound();
  const aba = (await searchParams).aba;
  const tab: SettingsTab = aba === "equipe" || aba === "convidar" ? aba : "geral";
  const user = await requireUser(`/painel/${orgId}/configuracoes`);
  const supabase = await createClient();
  const [orgRes, teamRes, planRes, creationRes] = await Promise.all([
    supabase.from("orgs").select("id, name, thumbnail_path, ai_connector_enabled").eq("id", orgId).maybeSingle(),
    supabase.rpc("org_team", { p_org_id: orgId }),
    supabase.rpc("org_plan_status", { p_org_id: orgId }),
    supabase.from("org_members").select("user_id, can_create_orgs, access").eq("org_id", orgId),
  ]);
  const memberOf = new Map((creationRes.data ?? []).map((m) => [m.user_id, m]));
  if (!orgRes.data) notFound();
  const org = orgRes.data;
  const team = teamRes.data ?? [];
  const myRole = team.find((m) => m.user_id === user.id)?.role;
  const canManage = myRole === "owner" || myRole === "admin";
  // O custo-minuto vem da função do banco, só onde o formulário aparece (dono e admin sempre veem valores).
  const valuesRes = canManage && tab === "geral" ? await supabase.rpc("org_values", { p_org_id: orgId }) : null;
  const orgValues = valuesRes?.data?.[0];
  if (valuesRes && (valuesRes.error || !orgValues)) throw new Error("Configurações: a leitura do custo-minuto falhou.");
  const plan = planRes.data?.[0];
  const planNow = effectivePlan(plan ?? null);
  // Só os acessos que o plano tem: os outros não fazem diferença agora.
  const accessKeys = accessKeysFor(planNow);
  const overdue = Boolean(plan?.payment_due_at);
  // Com a assinatura cobrada, mexer na equipe muda a fatura: o preço aparece antes.
  const charging = plan?.status === "ativa";
  const rolePrice = (r: TeamRole) => {
    const cents = charging ? rolePriceCents(plan.plan_id, r) : null;
    return cents === null ? "" : cents === 0 ? " · grátis" : plan?.billing === "anual" ? ` · ${formatMoney(cents * ANNUAL_MONTHS)}/ano` : ` · ${formatMoney(cents)}/mês`;
  };
  const canSubscribe = tab === "geral" && myRole === "owner" && !overdue && plan?.status !== "ativa" && plan?.status !== "cortesia" && (await billingOpen(supabase)) !== null;
  const aiCard = connectorReady() && (
    <AiConnectorCard orgId={orgId} enabled={org.ai_connector_enabled} isOwner={myRole === "owner"} inPlan={planAllows(planNow, "producao")} />
  );

  return (
    <div className="space-y-6">
      <PageHeader trail={[{ label: org.name, href: `/painel/${orgId}` }, { label: "Configurações" }]} title="Configurações" />
      <SettingsTabs orgId={orgId} current={tab} />

      {tab === "geral" &&
        (canManage ? (
          <div className="grid items-start gap-6 lg:grid-cols-[1fr_1fr]">
            <section className={`${ui.card} space-y-5`} aria-labelledby="capa">
              <h2 id="capa" className={ui.eyebrow}>
                Capa
              </h2>
              <div className="flex flex-wrap items-start gap-6">
                <div className="@container w-36 shrink-0 overflow-hidden rounded-2xl border border-tinta/10">
                  <OrgCover name={org.name} path={org.thumbnail_path} />
                </div>
                <div className="min-w-[280px] flex-1">
                  <OrgCoverCropper orgId={orgId} hasCover={Boolean(org.thumbnail_path)} />
                </div>
              </div>
            </section>
            <div className="space-y-6">
              <section className={`${ui.card} space-y-5`} aria-labelledby="nome">
                <h2 id="nome" className={ui.eyebrow}>
                  Nome
                </h2>
                <RenameOrgForm orgId={orgId} name={org.name} />
              </section>
              <section className={`${ui.card} space-y-4`} aria-labelledby="custo-minuto">
                <h2 id="custo-minuto" className={ui.eyebrow}>
                  Custo-minuto industrial
                </h2>
                <MinuteCostForm orgId={orgId} minuteCostCents={orgValues?.minute_cost_cents ?? null} />
              </section>
              {aiCard}
              {plan && (
                <section className={`${ui.card} space-y-2`} aria-labelledby="plano">
                  <h2 id="plano" className={ui.eyebrow}>
                    Plano
                  </h2>
                  <p>
                    {planName(plan.plan_id)} · {STATUS_LABEL[plan.status as SubscriptionStatus]}
                    {plan.status === "trial" && plan.days_left !== null && ` · faltam ${plan.days_left} dias`}
                  </p>
                  {canSubscribe ? (
                    <Link href={`/painel/${orgId}/assinar`} className={ui.buttonPrimary}>
                      Assinar
                    </Link>
                  ) : plan.status === "ativa" || overdue ? (
                    <Link href={`/painel/${orgId}/assinar`} className={ui.link}>
                      Ver a assinatura
                    </Link>
                  ) : (
                    plan.status !== "cortesia" && (
                      <p className={ui.muted}>{myRole === "owner" ? "A escolha do plano e o pagamento chegam em breve." : "Só o dono da organização assina o plano."}</p>
                    )
                  )}
                </section>
              )}
            </div>
          </div>
        ) : (
          <div className="max-w-2xl space-y-6">
            <p className={ui.muted}>Só dono e admin mudam o nome e a capa da organização.</p>
            {aiCard}
          </div>
        ))}

      {tab === "equipe" && (
        <section aria-label="Equipe" className="space-y-3">
          <p className={ui.muted}>
            {team.length} {team.length === 1 ? "pessoa" : "pessoas"} na organização. Dono e admin mudam o papel e os acessos; a organização nunca fica sem dono.
            {charging &&
              canManage &&
              (plan.paid_until
                ? " O ano foi pago no Pix: quem sai deixa o assento livre, e gente além dos assentos pagos entra depois da diferença paga na página da assinatura."
                : plan.billing === "anual"
                ? " Mudar um papel ou tirar alguém ajusta a assinatura, proporcional aos dias; a diferença sai no cartão na hora."
                : " Mudar um papel ou tirar alguém ajusta a assinatura, proporcional aos dias; a diferença entra na próxima fatura.")}
          </p>
          <ul className={ui.list}>
            {team.map((m) => {
              const me = m.user_id === user.id;
              const mine = memberOf.get(m.user_id);
              const access = readAccess(mine?.access);
              const exceptions = accessExceptions(m.role, access, accessKeys);
              const name = [m.first_name, m.last_name].filter(Boolean).join(" ") || m.email;
              // Admin não mexe em dono nem promove a dono (a RLS confere de novo).
              const editable = canManage && !me && (myRole === "owner" || m.role !== "owner");
              return (
                <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <span className="min-w-0">
                    <span className="break-words">{name}</span>
                    {me && <span className="text-tinta-suave"> (você)</span>}
                    <span className="block text-xs text-tinta-suave">
                      {m.first_name ? `${m.email} · ` : ""}desde {dataCurta.format(new Date(m.joined_at))}
                      {m.role !== "owner" && (mine?.can_create_orgs ? " · pode criar organizações" : " · não cria organizações")}
                    </span>
                    {(editable || exceptions) && (
                      <span className="block text-xs text-tinta-suave" data-member-summary>
                        {[ROLE_LABEL[m.role] ?? m.role, exceptions].filter(Boolean).join(" · ")}
                      </span>
                    )}
                    {me && (
                      <span className="block text-xs text-tinta-suave" data-my-access>
                        Você pode: {canManage ? "tudo" : accessSummary(m.role, access, accessKeys).toLowerCase()}
                      </span>
                    )}
                  </span>
                  {editable ? (
                    <>
                      <form action={removeMember}>
                        <input type="hidden" name="orgId" value={orgId} />
                        <input type="hidden" name="userId" value={m.user_id} />
                        <button type="submit" className="text-sm text-linha underline underline-offset-4">
                          Tirar da equipe
                        </button>
                      </form>
                      <MemberAccessForm
                        orgId={orgId}
                        userId={m.user_id}
                        name={name}
                        role={m.role}
                        access={access}
                        canCreate={mine?.can_create_orgs ?? false}
                        roles={ROLES.filter((r) => myRole === "owner" || r !== "owner").map((r) => ({ value: r, label: `${ROLE_LABEL[r]}${rolePrice(r)}` }))}
                        plan={planNow}
                        planId={plan?.plan_id ?? null}
                      />
                    </>
                  ) : (
                    <span className={`shrink-0 ${ui.tag}`}>{ROLE_LABEL[m.role] ?? m.role}</span>
                  )}
                </li>
              );
            })}
          </ul>
          {myRole !== "owner" && (
            <form action={removeMember} className="pt-2">
              <input type="hidden" name="orgId" value={orgId} />
              <input type="hidden" name="userId" value={user.id} />
              <button type="submit" className="text-sm text-tinta-suave underline underline-offset-4 hover:text-linha">
                Sair desta organização
              </button>
            </form>
          )}
        </section>
      )}

      {tab === "convidar" &&
        (canManage ? (
          <Convidar
            orgId={orgId}
            plan={planNow}
            planId={plan?.plan_id ?? null}
            status={plan?.status ?? null}
            billing={plan?.billing ?? null}
            pix={Boolean(plan?.paid_until)}
            members={team.map((m) => m.role)}
            teamAllowed={planAllows(planNow, "equipe")}
          />
        ) : (
          <p className={ui.muted}>Só dono e admin convidam pessoas.</p>
        ))}

      <p className="pt-4 text-sm text-tinta-suave">
        <Link href={`/painel/${orgId}`} className={ui.link}>
          Voltar para {org.name}
        </Link>
      </p>
    </div>
  );
}

async function Convidar({
  orgId,
  plan,
  planId,
  status,
  billing,
  pix,
  members,
  teamAllowed,
}: {
  orgId: string;
  plan: PlanId;
  planId: string | null;
  status: SubscriptionStatus | null;
  billing: "mensal" | "anual" | null;
  /** O ano foi pago no Pix: assento novo é pago antes de a pessoa entrar. */
  pix: boolean;
  members: TeamRole[];
  /** O plano deixa chamar mais gente (o Grátis é para 1 pessoa). */
  teamAllowed: boolean;
}) {
  const supabase = await createClient();
  const [{ data: invites }, origin] = await Promise.all([
    supabase.from("invites").select("id, email, role, access, token, expires_at").eq("org_id", orgId).is("accepted_at", null).order("created_at"),
    getOrigin(),
  ]);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_1fr]">
      <section className={`${ui.card} space-y-4`} aria-labelledby="novo-convite">
        <h2 id="novo-convite" className={ui.eyebrow}>
          Convidar pessoa
        </h2>
        <p className={ui.muted}>Modelagem e gestão pagam assento cheio; estilista tem preço menor; só leitura não paga.</p>
        {teamAllowed ? (
          <InviteForm orgId={orgId} plan={plan} planId={planId} status={status} billing={billing} pix={pix} members={members} pending={(invites ?? []).map((i) => i.role)} />
        ) : (
          <PlanLock feature="equipe" />
        )}
      </section>
      <section className="space-y-3" aria-labelledby="pendentes">
        <h2 id="pendentes" className={ui.eyebrow}>
          Convites pendentes
        </h2>
        {!invites?.length ? (
          <p className={ui.muted}>Nenhum convite esperando resposta.</p>
        ) : (
          <ul className="space-y-3">
            {invites.map((inv) => (
              <li key={inv.id} className={`${ui.card} space-y-3 p-4`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words">
                    {[inv.email, ROLE_LABEL[inv.role] ?? inv.role, accessExceptions(inv.role, readAccess(inv.access), accessKeysFor(plan))].filter(Boolean).join(" · ")}
                  </span>
                  <span className="text-xs text-tinta-suave">vence em {dataCurta.format(new Date(inv.expires_at))}</span>
                </div>
                <CopyLink link={`${origin}/convite/${inv.token}`} />
                <form action={cancelInvite}>
                  <input type="hidden" name="orgId" value={orgId} />
                  <input type="hidden" name="inviteId" value={inv.id} />
                  <SubmitButton variant="ghost" pendingText="Cancelando…">
                    Cancelar convite
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
