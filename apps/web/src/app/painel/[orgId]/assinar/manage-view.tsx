import { Suspense } from "react";
import { Character } from "@/components/character";
import { ui } from "@/components/ui";
import { planName } from "@/lib/account";
import { isPaidPlan, paidPlans, type PaidPlanId } from "@/lib/billing/quote";
import { teamSeats, type TeamRole } from "@/lib/invite-price";
import { planById } from "@/lib/plans";
import { LastCharge } from "./last-charge";
import { ChangePlan, PortalButton } from "./manage-subscription";
import { PaymentWatch } from "./payment-watch";

const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });

/** A assinatura do dono: como está, o portal do Stripe e a troca de plano. */
export function Manage({
  orgId,
  subscriptionId,
  planId,
  billing,
  periodEnd,
  ending,
  overdue,
  dueAt,
  onFree,
  roles,
  founderNote,
  changedTo,
}: {
  orgId: string;
  subscriptionId: string;
  planId: string;
  billing: "mensal" | "anual" | null;
  periodEnd: string | null;
  ending: boolean;
  overdue: boolean;
  /** Pagamento atrasado: até quando o plano vale. */
  dueAt: string | null;
  /** Passou da tolerância (ou o Stripe desistiu de cobrar): vale o Grátis. */
  onFree: boolean;
  roles: TeamRole[];
  founderNote: React.ReactNode;
  changedTo: string | null;
}) {
  const others = paidPlans().filter((id) => id !== planId);
  const stylists = roles.filter((r) => r === "estilista").length;
  const { full, stylists: stylistSeats } = teamSeats(planById(planId as PaidPlanId), roles);
  const loses: Record<PaidPlanId, string | null> = {
    modelista:
      "Coleções, produtos, fichas, encaixe, produção e IA ficam só para ler; nada é apagado." +
      (stylists > 0 ? " No Modelista, a estilista paga o mesmo que os outros usuários." : ""),
    confeccao: null,
  };
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      {changedTo && isPaidPlan(changedTo) && (
        <div className="lg:col-span-2">
          {changedTo === planId ? (
            <div className="space-y-4">
              <Character name="alfaiate" />
              <p className={ui.success}>Pronto: a organização está no plano {planName(planId)}.</p>
            </div>
          ) : (
            <PaymentWatch kind="troca" />
          )}
        </div>
      )}
      <section className={`${ui.card} space-y-4`} aria-labelledby="situacao" data-assinatura={overdue ? "atrasada" : ending ? "terminando" : "ativa"}>
        <h2 id="situacao" className={ui.h2}>
          Plano {planName(planId)}
        </h2>
        {overdue ? (
          <p className={ui.error} role="alert">
            {onFree
              ? "O pagamento não entrou, e a organização está no plano Grátis. Nada foi apagado: assim que o pagamento entrar, o plano volta."
              : `O pagamento não passou. O plano vale até ${dueAt ? dia.format(new Date(dueAt)) : "o fim da tolerância"}; depois a organização vai para o Grátis, sem apagar nada.`}{" "}
            Troque o cartão ou pague a fatura em aberto no portal do Stripe.
          </p>
        ) : (
          periodEnd && (
            <p>
              Cobrança {billing === "anual" ? "anual" : "mensal"}. {ending ? "Termina" : "Renova"} em {dia.format(new Date(periodEnd))}.
            </p>
          )
        )}
        {ending && !overdue && billing === "mensal" && periodEnd && (
          <Suspense fallback={<p className={ui.muted}>Conferindo se falta alguma cobrança…</p>}>
            <LastCharge subscriptionId={subscriptionId} endsOn={dia.format(new Date(periodEnd))} />
          </Suspense>
        )}
        <p className={ui.muted}>
          Equipe de hoje: {full} {full === 1 ? "assento cheio" : "assentos cheios"}
          {stylistSeats > 0 && ` e ${stylistSeats} Estilista`}. A cobrança acompanha a equipe, proporcional aos dias
          {billing === "anual"
            ? ", e a diferença sai no cartão na hora."
            : ending
              ? ", e a diferença entra na última cobrança."
              : ", e a diferença entra na próxima fatura, também se você cancelar antes dela."}
        </p>
        {founderNote}
        <PortalButton orgId={orgId} overdue={overdue} />
      </section>
      {!overdue && !ending && others.map((id) => <ChangePlan key={id} orgId={orgId} to={id} loses={loses[id]} />)}
    </div>
  );
}
