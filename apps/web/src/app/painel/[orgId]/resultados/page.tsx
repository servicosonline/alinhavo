import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { formatMoney } from "@/lib/money";
import { canSeeValues, HIDDEN_VALUE } from "@/lib/member-access";
import { getMember } from "@/lib/org-access";
import { readFabricPrices } from "@/lib/product-values";
import { planName } from "@/lib/account";
import { MARKER_ROLE_COLUMN } from "@/lib/encaixe/marker-role";
import { lastMonths, monthKey, monthLabel, pilotsOutlier, pilotsOutlierText, roiFee, roiMonth, roiYearProjection, type RoiBaseline, type RoiMonth } from "@/lib/roi";
import { cutSummary, orderSaving, roiForecast, roiOrders, type RoiForecast } from "@/lib/roi-cuts";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { BaselineForm, PilotsCutForm, type BaselineValues } from "./forms";

export const metadata: Metadata = { title: "Resultados" };

export default function ResultadosPage({ params }: PageProps<"/painel/[orgId]/resultados">) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Somando os resultados…" />}>
      <Resultados params={params} />
    </Suspense>
  );
}

const br = (n: number, digits = 1) => n.toLocaleString("pt-BR", { maximumFractionDigits: digits });
const money0 = (cents: number) => formatMoney(Math.round(cents / 100) * 100).replace(/,00$/, "");
const MONTHS = 6;

/**
 * Resultados da organização: como era antes (os números da equipe), os pilotos cortados por mês e o que o
 * app mediu (ajustes na Prova, aprovações, o tecido cortado nas OPs). A economia é sempre estimativa.
 */
async function Resultados({ params }: { params: PageProps<"/painel/[orgId]/resultados">["params"] }) {
  const { orgId } = await params;
  if (!isUuid(orgId)) notFound();
  const user = await requireUser(`/painel/${orgId}/resultados`);
  const supabase = await createClient();
  const months = lastMonths(MONTHS, monthKey());
  const since = `${months[months.length - 1]}T00:00:00-03:00`;

  const [orgRes, member, setRes, monthRes, verRes, apRes, mkRes, opRes, planRes, teamRes] = await Promise.all([
    supabase.from("orgs").select("name").eq("id", orgId).maybeSingle(),
    getMember(supabase, orgId, user.id),
    // Sem as colunas em reais: elas vêm da função do banco, só para quem tem "Ver valores".
    supabase.from("roi_settings").select("pilots_per_month, fabric_per_pilot_mm, hours_per_pilot, monthly_fabric_mm, efficiency_pct").eq("org_id", orgId).maybeSingle(),
    supabase.from("roi_months").select("month, pilots_cut").eq("org_id", orgId).gte("month", months[months.length - 1]!),
    supabase.from("pattern_versions").select("created_at").eq("org_id", orgId).eq("origin", "prova").gte("created_at", since),
    supabase.from("approvals").select("decided_at, status").eq("org_id", orgId).eq("status", "aprovado").gte("decided_at", since),
    // Riscos salvos neste mês: só para a economia prevista de quem ainda não usa OP.
    supabase
      .from("markers")
      .select(`product_id, number, efficiency, ${MARKER_ROLE_COLUMN}`)
      .eq("org_id", orgId)
      .gte("created_at", `${months[0]}T00:00:00-03:00`),
    // OPs que podem ter sido cortadas no período (trocar de etapa mexe em updated_at) e todas as que estão no corte.
    supabase
      .from("production_orders")
      .select(
        `id, number, stage, quantities, products(name, reference, fabric_id), markers(number, length_mm, efficiency, demand, ${MARKER_ROLE_COLUMN}, layout_length:layout->lengthMm, layout_efficiency:layout->efficiency, fabric_id), production_order_events(stage, entered_at), fabric_roll_reservations(used_m, confirmed_at)`,
      )
      .eq("org_id", orgId)
      .neq("stage", "cancelada")
      .or(`updated_at.gte.${since},stage.eq.corte`),
    supabase.rpc("org_plan_status", { p_org_id: orgId }),
    supabase.from("org_members").select("role").eq("org_id", orgId),
  ]);
  // Mensalidade de hoje (plano que vale e equipe atual): descontada de todos os meses só quando é cobrada; estimativa.
  const fee = roiFee(planRes.data?.[0] ?? null, (teamRes.data ?? []).map((m) => m.role));
  if (!orgRes.data) notFound();
  const canEdit = member?.role === "owner" || member?.role === "admin";
  const seeValues = canSeeValues(member);
  if (setRes.error) throw new Error("Resultados: a leitura de Como era antes falhou.");
  const s = setRes.data;
  // Os valores em reais; sem o acesso, nem são lidos.
  const moneyRes = seeValues ? await supabase.rpc("roi_values", { p_org_id: orgId }) : null;
  const money = moneyRes?.data?.[0] ?? null;
  if (moneyRes && (moneyRes.error || (s && !money))) throw new Error("Resultados: a leitura dos valores falhou.");
  const fabricIds = (opRes.data ?? []).flatMap((o) => [o.products?.fabric_id, o.markers?.fabric_id]).filter((id): id is string => !!id);
  const prices = seeValues ? await readFabricPrices(supabase, orgId, [...new Set(fabricIds)]) : new Map<string, { price_cents: number | null }>();
  if (prices === "falhou") throw new Error("Resultados: a leitura dos preços falhou.");
  const priceOf = (id: string | null | undefined) => (id ? (prices.get(id)?.price_cents ?? null) : null);
  const baseline: RoiBaseline | null = s
    ? {
        pilotsPerMonth: s.pilots_per_month,
        fabricPerPilotMm: s.fabric_per_pilot_mm,
        // Sem o acesso os três ficam zerados: a tela só usa metros, horas e pilotos, nunca os reais da conta.
        pricePerMeterCents: money?.price_per_meter_cents ?? 0,
        hoursPerPilot: Number(s.hours_per_pilot),
        hourRateCents: money?.hour_rate_cents ?? 0,
        monthlyFabricMm: Number(s.monthly_fabric_mm),
        efficiencyPct: s.efficiency_pct === null ? null : Number(s.efficiency_pct),
        goalMonthlyCents: money?.goal_monthly_cents ?? null,
      }
    : null;

  // Sem a leitura das OPs, a tela diz que falhou: um R$ 0 calado pareceria que nada foi cortado.
  if (opRes.error) console.error("[resultados] leitura das OPs:", opRes.error.code, opRes.error.message);
  // O que o app mediu, por mês (no fuso de São Paulo).
  const inMonth = (iso: string | null, m: string) => !!iso && monthKey(new Date(iso)) === m;
  const orders = roiOrders(
    (opRes.data ?? []).map((o) => ({
      id: o.id,
      number: o.number,
      label: o.products?.reference ? `${o.products.reference} · ${o.products.name}` : (o.products?.name ?? "Produto"),
      stage: o.stage,
      quantities: o.quantities,
      // Comprimento e aproveitamento do layout, como o encaixe os usa: as colunas guardam arredondado (0,1 mm e
      // 5 casas), e 1 mm por folha a mais mudaria os centavos de uma OP grande.
      marker: o.markers && {
        ...o.markers,
        fabrics: o.markers.fabric_id ? { price_cents: priceOf(o.markers.fabric_id) } : null,
        length_mm: Number(o.markers.layout_length) || o.markers.length_mm,
        efficiency: Number(o.markers.layout_efficiency) || o.markers.efficiency,
      },
      productFabricPriceCents: priceOf(o.products?.fabric_id),
      events: o.production_order_events,
      rolls: o.fabric_roll_reservations,
    })),
  );
  const rows = months.map((m) => {
    const cutOrders = orders.filter((o) => inMonth(o.cutAt, m));
    // Cada OP pelo preço do seu tecido (Fase 14.5); sem "Como era antes", só os metros.
    const cut = baseline ? cutSummary(cutOrders, baseline) : { ...cutSummary(cutOrders), savedMm: 0, savedCents: 0, oldPriceFabricMm: 0 };
    const { fabricMm: cutFabricMm, avgEfficiency } = cut;
    const pilotsCut = (monthRes.data ?? []).find((x) => x.month === m)?.pilots_cut ?? null;
    return {
      month: m,
      pilotsCut,
      provaAdjustments: (verRes.data ?? []).filter((x) => inMonth(x.created_at, m)).length,
      approvals: (apRes.data ?? []).filter((x) => inMonth(x.decided_at, m)).length,
      cutOrders,
      oldPriceFabricMm: cut.oldPriceFabricMm,
      cutFabricMm,
      avgEfficiency,
      roi: baseline
        ? roiMonth(baseline, {
            pilotsCut,
            cutFabricMm,
            avgEfficiency,
            nesting: { savedMm: cut.savedMm, savedCents: cut.savedCents },
            feeCents: fee.cents,
            feeCharged: fee.charging,
          })
        : null,
    };
  });
  const now = rows[0]!;
  const forecast = baseline && !opRes.error ? roiForecast(baseline, orders, mkRes.data ?? []) : null;
  const yearProjection = roiYearProjection(rows.map((r) => r.roi).filter((r): r is RoiMonth => r !== null));
  const lastWithData = rows.slice(1).find((r) => r.roi && !r.roi.empty) ?? null;
  const feeNote =
    fee.cents === null
      ? `O plano ${planName(fee.plan)} ainda não tem preço: a conta mostra só a economia bruta.`
      : fee.charging
        ? `Mensalidade do plano ${planName(fee.plan)} com a equipe de hoje.`
        : `Plano ${planName(fee.plan)} com a equipe de hoje, pelo valor de quando assinar. Ainda não é cobrado, então não sai da economia.`;
  const feeShown = (roi: RoiMonth) =>
    roi.feeCents === null ? "—" : roi.feeDeducted ? `− ${money0(roi.feeCents)}` : `${money0(roi.feeCents)} ao assinar`;

  const fmt = (n: number | null | undefined, digits = 2) => (n ? br(n, digits) : "");
  // Pilotos do mês fora do normal (mais de 3 vezes os de antes): marcados, sem bloquear (Fase 14.5).
  const outlierOf = (r: { month: string; pilotsCut: number | null }) =>
    baseline && pilotsOutlier(r.pilotsCut, baseline.pilotsPerMonth) ? pilotsOutlierText(r.pilotsCut!, baseline.pilotsPerMonth, r.month) : null;
  const values: BaselineValues = {
    pilots: s ? String(s.pilots_per_month) : "",
    fabric: fmt(s && s.fabric_per_pilot_mm / 1000),
    price: money ? fmt(money.price_per_meter_cents / 100) : "",
    hours: fmt(s && Number(s.hours_per_pilot)),
    rate: money ? fmt(money.hour_rate_cents / 100) : "",
    monthly: fmt(s && Number(s.monthly_fabric_mm) / 1000, 0),
    efficiency: fmt(s && s.efficiency_pct === null ? null : s && Number(s.efficiency_pct), 1),
    goal: money && money.goal_monthly_cents !== null ? fmt(money.goal_monthly_cents / 100, 0) : "",
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Resultados"
        description="Quanto a Sartelia está deixando no caixa, comparado com como era antes. A conta usa os números que vocês informam: é uma estimativa, não uma medição."
      />

      <div className="grid items-start gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        {/* min-w-0: sem ele a tabela larga estica a coluna inteira no celular, em vez de rolar para o lado. */}
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="este-mes" className="rounded-2xl bg-tinta p-6 text-papel sm:p-8">
            <h2 id="este-mes" className="font-mono text-[11px] tracking-[0.14em] text-papel/60 uppercase">
              {baseline && (now.roi?.empty || !seeValues) ? "Economia estimada" : "Economia líquida estimada"} em {monthLabel(now.month)}
            </h2>
            {!baseline ? (
              <p className="mt-4 font-display text-2xl leading-snug font-semibold">
                Preencha &ldquo;Como era antes&rdquo; para a Sartelia calcular a economia de cada mês.
              </p>
            ) : now.roi!.empty ? (
              <div data-mes-vazio>
                <p className="mt-4 font-display text-2xl leading-snug font-semibold">
                  Quantos pilotos vocês cortaram em {monthLabel(now.month).split(" ")[0]}?
                </p>
                <p className="mt-2 text-sm text-papel/70">
                  {canEdit ? (
                    <>
                      Informe em <a href="#pilotos-mes" className="underline underline-offset-2 hover:text-papel">Este mês</a>. Com os pilotos, ou com uma OP
                      cortada com o risco do encaixe, a Sartelia calcula a economia do mês.
                    </>
                  ) : (
                    "O dono ou um admin informa os pilotos do mês. Com eles, ou com uma OP cortada com o risco do encaixe, a Sartelia calcula a economia."
                  )}
                </p>
                <Forecast forecast={forecast} oldPrice={baseline.pricePerMeterCents} seeValues={seeValues} />
                {seeValues ? (
                  <>
                    <dl className="mt-5 grid grid-cols-2 gap-4 rounded-xl bg-papel/5 p-4 text-sm" data-mensalidade>
                      <div>
                        <dt className="text-xs text-papel/60">{lastWithData ? `Economia em ${monthLabel(lastWithData.month)}` : "Meses anteriores"}</dt>
                        <dd className="font-mono text-papel">{lastWithData ? money0(lastWithData.roi!.netCents) : "sem dados ainda"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-papel/60">Mensalidade</dt>
                        <dd className="font-mono text-papel">{feeShown(now.roi!)}</dd>
                      </div>
                    </dl>
                    <p className="mt-2 text-xs text-papel/60">{feeNote}</p>
                  </>
                ) : (
                  <p className="mt-5 text-sm text-papel/70" data-value-hidden>
                    Economia e mensalidade: {HIDDEN_VALUE.toLowerCase()}.
                  </p>
                )}
              </div>
            ) : (
              <>
                {seeValues ? (
                  <>
                    <p className="mt-3 font-display text-[clamp(2.4rem,7vw,4rem)] leading-none font-semibold tracking-tight text-fita tabular-nums" data-economia>
                      {money0(now.roi!.netCents)}
                    </p>
                    <p className="mt-2 text-sm text-papel/70">
                      {now.roi!.feeDeducted ? "no mês, já tirada a mensalidade" : "no mês"}
                      {yearProjection !== null && (
                        <>
                          {" "}
                          · projeção de <b className="font-mono text-papel">{money0(yearProjection)}</b> em 12 meses
                        </>
                      )}
                    </p>
                    <dl className="mt-5 grid grid-cols-3 gap-4 rounded-xl bg-papel/5 p-4 text-sm" data-mensalidade>
                      <div>
                        <dt className="text-xs text-papel/60">Economia bruta</dt>
                        <dd className="font-mono text-papel">{money0(now.roi!.totalCents)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-papel/60">Mensalidade</dt>
                        <dd className="font-mono text-papel">{feeShown(now.roi!)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-papel/60">Retorno</dt>
                        <dd className="font-mono text-papel">{now.roi!.paybackMultiple === null ? "—" : `${br(now.roi!.paybackMultiple)}× a mensalidade`}</dd>
                      </div>
                    </dl>
                    <p className="mt-2 text-xs text-papel/60">{feeNote}</p>
                    {now.roi!.goalProgress !== null && (
                      <div className="mt-6 space-y-1.5">
                        <div className="flex justify-between text-sm text-papel/80">
                          <span>Meta do mês: {money0(baseline.goalMonthlyCents!)}</span>
                          <span className="font-mono">{Math.round(now.roi!.goalProgress * 100)}%</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-papel/15" aria-hidden="true">
                          <div className="h-full rounded-full bg-fita" style={{ width: `${Math.min(100, now.roi!.goalProgress * 100)}%` }} />
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="mt-3 font-display text-2xl leading-snug font-semibold" data-value-hidden>
                    {HIDDEN_VALUE}.
                  </p>
                )}
                <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-papel/15 pt-5 sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-papel/60">Pilotos evitados</dt>
                    <dd className="font-display text-2xl font-semibold">{now.roi!.pilotsAvoided ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-papel/60">Tecido dos pilotos</dt>
                    <dd className="font-display text-2xl font-semibold">{br(now.roi!.fabricMm / 1000)} m</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-papel/60">Horas da equipe</dt>
                    <dd className="font-display text-2xl font-semibold">{br(now.roi!.hours)} h</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-papel/60">Tecido no encaixe</dt>
                    <dd className="font-display text-2xl font-semibold">{br(now.roi!.nestingFabricMm / 1000)} m</dd>
                  </div>
                </dl>
                <Forecast forecast={forecast} oldPrice={baseline.pricePerMeterCents} seeValues={seeValues} />
                {now.pilotsCut === null && <p className="mt-4 text-sm text-papel/70">Informe os pilotos cortados neste mês para contar a economia dos pilotos.</p>}
              </>
            )}
          </section>

          <section aria-labelledby="cortado" className={`${ui.card} space-y-4`} data-tecido-cortado>
            <h2 id="cortado" className={ui.eyebrow}>
              Tecido cortado em {monthLabel(now.month)}
            </h2>
            {opRes.error ? (
              <p className={ui.error} role="alert">
                Não foi possível ler as OPs agora. A economia do encaixe ficou fora da conta: recarregue a página.
              </p>
            ) : now.cutOrders.length === 0 ? (
              <p className={ui.muted}>
                Nenhuma OP cortada neste mês. A economia do encaixe conta quando a OP sai do corte, ou quando os metros dos rolos são confirmados.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] text-sm">
                  <thead className="text-left font-mono text-[11px] tracking-wide text-tinta-suave uppercase">
                    <tr>
                      <th className="py-2 pr-3 font-normal">OP</th>
                      <th className="py-2 pr-3 font-normal">Cortado</th>
                      <th className="py-2 pr-3 font-normal">Aproveitamento</th>
                      <th className="py-2 font-normal">Tecido poupado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-tinta/10">
                    {now.cutOrders.map((o) => (
                      <tr key={o.id} data-op={o.number}>
                        <td className="py-2.5 pr-3">
                          <Link href={`/painel/${orgId}/producao/${o.id}`} className={ui.link}>
                            OP nº {o.number}
                          </Link>{" "}
                          <span className="text-tinta-suave">{o.label}</span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="font-mono">{o.fabricMm === null ? "—" : `${br(o.fabricMm / 1000)} m`}</span>
                          {o.source && <span className="block text-xs text-tinta-suave">{o.source === "rolos" ? "confirmados nos rolos" : "pelo enfesto"}</span>}
                        </td>
                        {o.efficiency === null || o.fabricMm === null ? (
                          <td colSpan={2} className="py-2.5 text-tinta-suave">
                            Fora da conta: {o.skipped}.
                          </td>
                        ) : (
                          <>
                            <td className="py-2.5 pr-3">
                              <span className="font-mono">{br(o.efficiency * 100)}%</span>
                              <span className="block text-xs text-tinta-suave">risco nº {o.markerNumber}</span>
                            </td>
                            <SavingCell saving={baseline ? orderSaving(o, baseline) : null} seeValues={seeValues} />
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-tinta-suave">
              {baseline?.efficiencyPct
                ? `Comparado com os ${br(baseline.efficiencyPct)}% de antes. Cada OP vale pelo preço do tecido do risco, o mesmo do encaixe; tecido sem preço vai pelo preço de antes${seeValues ? ` (${formatMoney(baseline.pricePerMeterCents)})` : ""}.${seeValues && now.oldPriceFabricMm > 0 ? ` Neste mês, ${br(now.oldPriceFabricMm / 1000)} m de ${br(now.cutFabricMm / 1000)} m foram pelo preço de antes.` : ""} Número negativo é OP que gastou mais que antes: ela desconta das outras do mês, e o mês nunca fica abaixo de zero. Risco salvo sem OP e OP cancelada não entram.`
                : "Informe o aproveitamento do risco em “Como era antes” para calcular o tecido poupado."}
            </p>
          </section>

          <section aria-labelledby="medido" className={`${ui.card} space-y-4`}>
            <h2 id="medido" className={ui.eyebrow}>
              O que a Sartelia mediu
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <thead className="text-left font-mono text-[11px] tracking-wide text-tinta-suave uppercase">
                  <tr>
                    <th className="py-2 pr-3 font-normal">Mês</th>
                    <th className="py-2 pr-3 font-normal">Pilotos cortados</th>
                    <th className="py-2 pr-3 font-normal">Ajustes na Prova</th>
                    <th className="py-2 pr-3 font-normal">Aprovações</th>
                    <th className="py-2 pr-3 font-normal">Tecido cortado</th>
                    <th className="py-2 pr-3 font-normal">Aproveitamento</th>
                    <th className="py-2 font-normal">Economia líquida</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-tinta/10">
                  {rows.map((r) => (
                    <tr key={r.month}>
                      <td className="py-2.5 pr-3 capitalize">{monthLabel(r.month)}</td>
                      <td className="py-2.5 pr-3 font-mono">
                        {r.pilotsCut ?? "—"}
                        {outlierOf(r) && (
                          <span className="ml-1.5 font-sans text-xs text-linha" title={outlierOf(r)!} data-pilotos-fora>
                            fora do normal
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{r.provaAdjustments}</td>
                      <td className="py-2.5 pr-3 font-mono">{r.approvals}</td>
                      <td className="py-2.5 pr-3 font-mono">{r.cutFabricMm > 0 ? `${br(r.cutFabricMm / 1000)} m` : "—"}</td>
                      <td className="py-2.5 pr-3 font-mono">{r.avgEfficiency ? `${br(r.avgEfficiency * 100)}%` : "—"}</td>
                      <td className="py-2.5 font-mono">
                        {!r.roi ? (
                          "—"
                        ) : r.roi.empty ? (
                          <span className="text-tinta-suave">sem dados</span>
                        ) : seeValues ? (
                          money0(r.roi.netCents)
                        ) : (
                          <span className="text-tinta-suave" title={HIDDEN_VALUE}>
                            oculto
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-tinta-suave">
              Ajustes na Prova: versões do molde salvas pela Prova. Aprovações: links aprovados pela cliente. Tecido cortado: o das OPs que saíram
              do corte no mês, com o risco do encaixe. Aproveitamento: o desses riscos, pesado pelos metros. Economia líquida: a bruta menos a mensalidade de
              hoje, quando ela é cobrada. Mês sem pilotos informados e sem OP cortada com risco fica sem economia.
            </p>
          </section>
        </div>

        <div className="space-y-6">
          {canEdit && (
            <section className={`${ui.card} space-y-4`} aria-labelledby="pilotos-mes">
              <h2 id="pilotos-mes" className={ui.eyebrow}>
                Este mês
              </h2>
              <PilotsCutForm orgId={orgId} month={now.month} label={monthLabel(now.month)} value={now.pilotsCut} outlier={outlierOf(now)} />
              {rows[1] && rows[1].pilotsCut === null && (
                <PilotsCutForm orgId={orgId} month={rows[1].month} label={monthLabel(rows[1].month)} value={null} />
              )}
            </section>
          )}
          <section className={`${ui.card} space-y-4`} aria-labelledby="antes">
            <h2 id="antes" className={ui.eyebrow}>
              Como era antes da Sartelia
            </h2>
            <p className="text-sm text-tinta-suave">Os números de um mês normal antes de usar a Sartelia. Servem de base para a comparação. O tecido da produção por mês só entra na economia prevista de quem ainda não usa a Ordem de Produção.</p>
            <BaselineForm orgId={orgId} v={values} readOnly={!canEdit} canSeeValues={seeValues} />
            {!canEdit && <p className={ui.muted}>Só dono e admin mudam estes números.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}

/** Tecido poupado de uma OP: metros, reais e o preço que valeu ("× R$ 42,00/m, preço do tecido"). */
function SavingCell({ saving, seeValues }: { saving: ReturnType<typeof orderSaving>; seeValues: boolean }) {
  if (!saving) return <td className="py-2.5 font-mono">—</td>;
  if (!seeValues)
    return (
      <td className="py-2.5">
        <span className="font-mono">{br(saving.savedMm / 1000, 2)} m</span>
        <span className="block text-xs text-tinta-suave">{HIDDEN_VALUE}</span>
      </td>
    );
  return (
    <td className="py-2.5" data-preco={saving.priceSource}>
      <span className="font-mono">
        {br(saving.savedMm / 1000, 2)} m · {formatMoney(saving.cents)}
      </span>
      <span className="block text-xs text-tinta-suave">
        × {formatMoney(saving.priceCents)}/m, {saving.priceSource === "tecido" ? "preço do tecido" : "preço de antes (tecido sem preço)"}
      </span>
    </td>
  );
}

/** O que ainda não foi cortado: à parte, fora do total, da meta e da projeção (Fase 13.11). */
function Forecast({ forecast, oldPrice, seeValues }: { forecast: RoiForecast | null; oldPrice: number; seeValues: boolean }) {
  if (!forecast) return null;
  const n = forecast.count;
  return (
    <div className="mt-5 rounded-xl border border-dashed border-papel/25 p-4 text-sm" data-economia-prevista>
      <p className="text-xs text-papel/60">Economia prevista, ainda não cortada</p>
      <p className="font-mono text-papel">
        {seeValues && `${money0(forecast.cents)} · `}
        {br(forecast.fabricMm / 1000)} m de tecido
      </p>
      <p className="mt-1 text-xs text-papel/60">
        {forecast.basis === "ops"
          ? `Se ${n === 1 ? "a OP que está" : `as ${n} OPs que estão`} no corte ${n === 1 ? "sair" : "saírem"} com o risco escolhido, cada uma pelo preço do seu tecido. `
          : `Se todo o tecido de um mês sair com o aproveitamento ${n === 1 ? "do risco salvo" : `dos riscos salvos de ${n} produtos`} neste mês, pelo preço de antes${seeValues ? ` (${formatMoney(oldPrice)}/m)` : ""}. `}
        Não entra no total.
      </p>
    </div>
  );
}
