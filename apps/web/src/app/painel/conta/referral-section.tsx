import { ui } from "@/components/ui";
import { getOrigin } from "@/lib/origin";
import { REFERRAL_DAYS, REFERRAL_STATUS_LABEL, REFERRAL_WAIT_DAYS, creditView, referralRules, whatsappShareUrl } from "@/lib/referral";
import { createClient } from "@/lib/supabase/server";
import type { ReferralCreditRow } from "@/lib/supabase/database.types";
import { CopyLink } from "../[orgId]/copy-link";

const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "short", year: "numeric" });

const ORIGIN = { quem_indicou: "Por uma indicação sua", indicado: "Por ter vindo indicado" } as const;

/** Os descontos que a pessoa ganhou e em que pé está cada um. */
export function CreditList({ credits }: { credits: ReferralCreditRow[] }) {
  return (
    <div className="space-y-1" data-referral-credits>
      <h3 className="text-sm font-medium">Seus descontos</h3>
      <ul className="divide-y divide-tinta/10">
        {credits.map((c) => {
          const v = creditView(c);
          return (
            <li key={c.id} className="space-y-1 py-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{v.title}</span>
                <span className="flex items-center gap-2">
                  {!c.livemode && <span className={ui.tag}>Teste</span>}
                  <span className={ui.tag}>{v.label}</span>
                </span>
              </div>
              <p className="text-xs text-tinta-suave">
                {ORIGIN[c.side]}, em {dia.format(new Date(c.created_at))}.{v.detail && ` ${v.detail}`}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * "Indique e ganhe" em Minha conta: o link da pessoa, as regras do momento (configuradas pelo superadmin), os descontos
 * que ela ganhou e quem ela indicou, com o e-mail mascarado. Com o programa desligado, só aparecem os descontos já ganhos.
 */
export async function ReferralSection({ cardClass }: { cardClass: string }) {
  const supabase = await createClient();
  const [{ data: settings }, { data: credits, error: creditsError }] = await Promise.all([
    supabase.from("referral_settings").select("*").maybeSingle(),
    supabase.rpc("my_referral_credits"),
  ]);
  const rules = referralRules(settings);
  const mine = creditsError ? (
    <p className={ui.error}>Não conseguimos carregar os seus descontos agora. Atualize a página.</p>
  ) : (
    credits.length > 0 && <CreditList credits={credits} />
  );
  if (!rules) {
    // Desligado e sem nada ganho: não aparece. A falha de leitura também não, para não anunciar um programa fechado.
    if (!credits?.length) return null;
    return (
      <section className={cardClass} aria-labelledby="conta-indicacao" data-referral="desligado">
        <h2 id="conta-indicacao" className={ui.eyebrow}>
          Indicação
        </h2>
        {mine}
      </section>
    );
  }
  const [{ data: code }, { data: referrals }, origin] = await Promise.all([supabase.rpc("my_referral_code"), supabase.rpc("my_referrals"), getOrigin()]);
  if (!code) return null;
  const link = `${origin}/i/${code}`;

  return (
    <section className={cardClass} aria-labelledby="conta-indicacao" data-referral>
      <h2 id="conta-indicacao" className={ui.eyebrow}>
        Indique e ganhe
      </h2>
      <div className="space-y-1 text-sm">
        {rules.referrer && <p>{rules.referrer}</p>}
        {rules.referred && <p>{rules.referred}</p>}
        <p className="text-xs text-tinta-suave">
          Vale para conta nova, criada pelo seu link em até {REFERRAL_DAYS} dias. Não vale para quem já é ou já foi cliente, nem para a mesma
          pessoa ou empresa. O desconto é liberado {REFERRAL_WAIT_DAYS} dias depois do primeiro pagamento, se a pessoa indicada continuar
          assinando, e entra na renovação, um por mensalidade. No plano anual, cada mensalidade é 1/12 do valor do ano.
          Regras provisórias, sujeitas ao regulamento do programa.
        </p>
      </div>
      {mine}
      <CopyLink link={link} label="Seu link de indicação" />
      <a href={whatsappShareUrl(link)} target="_blank" rel="noreferrer" className={`${ui.buttonGhost} inline-flex`}>
        Mandar pelo WhatsApp
      </a>
      {referrals && referrals.length > 0 ? (
        <ul className="divide-y divide-tinta/10 border-t border-tinta/10 pt-2" data-referral-list>
          {referrals.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span className="min-w-0 truncate font-mono text-xs">{r.email_hint}</span>
              <span className="flex items-center gap-2 text-xs text-tinta-suave">
                {dia.format(new Date(r.created_at))}
                <span className={r.status === "recusada" ? ui.tagAlert : ui.tag}>
                  {r.reward_status === "pendente" ? "Desconto garantido" : r.reward_status === "aplicado" ? "Desconto usado" : REFERRAL_STATUS_LABEL[r.status]}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={ui.muted}>Ninguém criou conta pelo seu link ainda.</p>
      )}
    </section>
  );
}
