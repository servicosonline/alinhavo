import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { requirePlatform } from "@/lib/admin-server";
import { REFERRAL_STATUS_LABEL, creditLabel, describeDiscount } from "@/lib/referral";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { CancelCredit } from "./cancel-credit";
import { ReferralSettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Indicações · Superadmin" };

export default function AdminIndicacoesPage() {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Carregando as indicações…" />}>
      <Indicacoes />
    </Suspense>
  );
}

const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "short", year: "numeric" });

/** Regras do programa de indicação (o dono muda) e todas as indicações, com o status de cada uma. */
async function Indicacoes() {
  const { supabase, role } = await requirePlatform("/painel/admin/indicacoes");
  const [{ data: settings }, { data: referrals, error }, { data: credits, error: creditsError }] = await Promise.all([
    supabase.from("referral_settings").select("*").maybeSingle(),
    supabase.rpc("platform_referrals", { p_limit: 200 }),
    supabase.rpc("platform_referral_credits"),
  ]);
  const rows = referrals ?? [];
  const paid = rows.filter((r) => r.status === "pagou").length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Superadmin"
        title="Indicações"
        description="O desconto de quem indica e de quem é indicado. Depois da espera, ele entra sozinho na renovação de quem ganhou."
      />
      {settings && <ReferralSettingsForm settings={settings} canEdit={role === "dono"} />}
      <section className="space-y-3" aria-labelledby="lista-indicacoes">
        <h2 id="lista-indicacoes" className={ui.eyebrow}>
          {rows.length} {rows.length === 1 ? "indicação" : "indicações"} · {paid} {paid === 1 ? "assinou" : "assinaram"}
        </h2>
        {error ? (
          <p className={ui.error}>Não foi possível carregar as indicações.</p>
        ) : rows.length === 0 ? (
          <p className={ui.muted}>Ninguém criou conta por um link de indicação ainda.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-tinta/10 bg-white">
            <table className="w-full text-left text-sm" data-referrals>
              <thead className="text-xs text-tinta-suave">
                <tr>
                  <th className="px-4 py-2 font-normal">Quem indicou</th>
                  <th className="px-4 py-2 font-normal">Indicado</th>
                  <th className="px-4 py-2 font-normal">Status</th>
                  <th className="px-4 py-2 font-normal">Desde</th>
                  <th className="px-4 py-2 font-normal">Descontos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-tinta/10">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2">{r.referrer_email ?? "(conta apagada)"}</td>
                    <td className="px-4 py-2">{r.referred_email ?? "—"}</td>
                    <td className="px-4 py-2">
                      <span className={r.status === "recusada" ? ui.tagAlert : ui.tag}>{REFERRAL_STATUS_LABEL[r.status]}</span>
                      {r.reason && <p className="mt-1 text-xs text-tinta-suave">{r.reason}</p>}
                    </td>
                    <td className="px-4 py-2 text-tinta-suave">{dia.format(new Date(r.created_at))}</td>
                    <td className="px-4 py-2 text-tinta-suave">{r.rewards}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="space-y-3" aria-labelledby="lista-descontos">
        <h2 id="lista-descontos" className={ui.eyebrow}>
          Descontos ganhos
        </h2>
        {creditsError || !credits ? (
          <p className={ui.error}>Não foi possível carregar os descontos.</p>
        ) : credits.length === 0 ? (
          <p className={ui.muted}>Ninguém ganhou desconto ainda.</p>
        ) : (
          <ul className={ui.list} data-referral-credits>
            {credits.map((c) => (
              <li key={c.id} className="space-y-1 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words">{c.email ?? "(conta apagada)"}</span>
                  <span className="flex items-center gap-2">
                    {!c.livemode && <span className={ui.tag}>Teste</span>}
                    <span className={c.status === "cancelado" ? ui.tagAlert : ui.tag}>{creditLabel(c)}</span>
                  </span>
                </div>
                <p className="text-xs text-tinta-suave">
                  {describeDiscount(c.kind, c.value, c.months, c.cap_cents)}, {c.side === "indicado" ? "por ter vindo indicado" : "por indicar"}, em{" "}
                  {dia.format(new Date(c.created_at))}.
                  {c.waiting && c.release_at && ` Espera até ${dia.format(new Date(c.release_at))}.`}
                  {c.months_open > 0 && " Está numa cobrança em aberto."}
                </p>
                {role === "dono" && c.status === "pendente" && <CancelCredit id={c.id} who={c.email ?? "A pessoa"} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
