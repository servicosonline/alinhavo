import Link from "next/link";
import { Character } from "@/components/character";
import { ui } from "@/components/ui";
import { planName } from "@/lib/account";
import type { BillingDetails } from "@/lib/billing/details";
import { RENEW_DAYS, canRenew, daysBetween, paidUntil, pixMark, seatGap, type PixSegment } from "@/lib/billing/pix";
import { isPaidPlan } from "@/lib/billing/quote";
import { formatDay } from "@/lib/collection";
import { teamSeats, type TeamRole } from "@/lib/invite-price";
import { planById } from "@/lib/plans";
import { createClient } from "@/lib/supabase/server";
import { PaymentWatch } from "./payment-watch";
import { SeatsForm } from "./seats-form";
import { SubscribeForm } from "./subscribe-form";

const people = (full: number, stylists: number, hasStylist: boolean) =>
  `${full} ${hasStylist ? (full === 1 ? "assento cheio" : "assentos cheios") : full === 1 ? "usuário" : "usuários"}${stylists > 0 ? ` e ${stylists} de Estilista` : ""}`;

/** O dia `days` antes de uma data AAAA-MM-DD. */
const before = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

/** O ano pago no Pix, para o dono: até quando vale, a renovação e os assentos. */
export async function PixPlan({
  orgId,
  segments,
  today,
  roles,
  founder,
  founderNote,
  details,
  open,
  back,
}: {
  orgId: string;
  segments: PixSegment[];
  today: string;
  roles: TeamRole[];
  founder: boolean;
  founderNote: React.ReactNode;
  details: BillingDetails | null;
  /** O Pix está ligado agora: sem ele, a página só mostra. */
  open: boolean;
  /** Voltou do pagamento: o aviso do Stripe ainda não chegou ("espera") ou já entrou ("pago"). */
  back: "espera" | "pago" | null;
}) {
  const now = segments[0]!;
  const until = paidUntil(segments)!;
  const plan = planById(isPaidPlan(now.plan_id) ? now.plan_id : "confeccao");
  const hasStylist = plan.precoEstilistaCents !== undefined;
  const renew = canRenew(segments, today);
  const supabase = await createClient();
  const { data: invites, error } = await supabase.from("invites").select("role").eq("org_id", orgId).is("accepted_at", null).gt("expires_at", new Date().toISOString());
  if (error) throw new Error("Assinatura: a leitura dos convites falhou.");
  const team = teamSeats(plan, roles);
  const gap = seatGap(segments, [...roles, ...invites.map((i) => i.role)]);
  const left = daysBetween(today, until);
  const next = new Date(Date.parse(`${until}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return (
    <div className="space-y-6">
      {back === "espera" && <PaymentWatch kind="pix" />}
      {back === "pago" && (
        <div className="space-y-4">
          <Character name="alfaiate" />
          <p className={ui.success} role="status">
            Pix confirmado. O plano está pago até {formatDay(until)}.
          </p>
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className={`${ui.card} space-y-3`} aria-labelledby="situacao" data-assinatura="pix">
          <h2 id="situacao" className={ui.h2}>
            Plano {planName(now.plan_id)}
          </h2>
          <p>
            Pago no Pix até <b>{formatDay(until)}</b>
            {left === 0 ? ", que é hoje" : left === 1 ? ", que é amanhã" : ` (faltam ${left} dias)`}. Não renova sozinho: avisamos 30, 7 e 1 dia antes. Sem renovar, a
            organização passa para o Grátis, sem apagar nada.
          </p>
          <p className="text-sm">
            Assentos pagos: {people(now.seats, now.stylist_seats, hasStylist)}. Equipe de hoje: {people(team.full, team.stylists, hasStylist)}.
          </p>
          {segments.slice(1).map((s) => (
            <p key={s.starts_on} className="text-sm">
              De {formatDay(s.starts_on)} a {formatDay(s.ends_on)}, já pago: {people(s.seats, s.stylist_seats, hasStylist)}.
            </p>
          ))}
          {!renew && <p className={ui.muted}>A renovação abre em {formatDay(before(until, RENEW_DAYS))}. Renovar antes do vencimento não perde dias: os 12 meses novos somam ao que falta.</p>}
          <p className={ui.muted}>
            Para trocar de plano antes do vencimento ou pedir devolução,{" "}
            <Link href="/painel/suporte" className={ui.link}>
              fale com o suporte
            </Link>
            . O cartão pode ser usado depois que este ano vencer.
          </p>
          {founderNote}
        </section>
        <section className={`${ui.card} space-y-4`} aria-labelledby="assentos" id="assentos-a-mais">
          <h2 id="assentos" className={ui.eyebrow}>
            Mais gente na equipe
          </h2>
          {back === "espera" ? (
            <p className={ui.muted}>Espere a confirmação do Pix antes de comprar mais assentos.</p>
          ) : open ? (
            // A chave recomeça os campos quando o pago ou a equipe muda: com a quantidade velha, a pessoa pagaria de novo.
            <SeatsForm
              key={`${pixMark(segments)}:${gap.full}:${gap.stylists}`}
              orgId={orgId}
              segments={segments}
              gap={gap}
              founder={founder}
              today={today}
              pending={invites.length}
            />
          ) : (
            <p className={ui.muted}>O pagamento no Pix está fechado agora. Para acrescentar assentos, fale com o suporte.</p>
          )}
        </section>
      </div>
      {renew && !open && (
        <p className={`${ui.muted} max-w-xl`}>
          O pagamento no Pix está fechado agora. Para renovar,{" "}
          <Link href="/painel/suporte" className={ui.link}>
            fale com o suporte
          </Link>
          .
        </p>
      )}
      {renew && open && back !== "espera" && isPaidPlan(now.plan_id) && (
        <section className="space-y-4" aria-labelledby="renovar">
          <h2 id="renovar" className={ui.h2}>
            Renovar por mais 12 meses
          </h2>
          <SubscribeForm
            orgId={orgId}
            founder={founder}
            roles={roles}
            details={details}
            initialPlan={now.plan_id}
            initialBilling="pix"
            pixOpen
            renewal={{ text: `Os 12 meses novos começam em ${formatDay(next)}, sem perder nenhum dia.` }}
          />
        </section>
      )}
    </div>
  );
}
